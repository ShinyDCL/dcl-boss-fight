// The server's write guard (src/server/writeGuard.ts) against the SDK's own server validator (@dcl/sdk/network/server):
// what a client's network writes do to the server's synced state before the guard and after it.
import { engine, Entity, GltfContainer, NetworkEntity, SyncComponents, Transform } from '@dcl/sdk/ecs'
import { createServerValidator } from '@dcl/sdk/network/server'
import { ReadWriteByteBuffer } from '@dcl/ecs/dist/serialization/ByteBuffer'
import { PutNetworkComponentOperation } from '@dcl/ecs/dist/serialization/crdt/network/putComponentNetwork'
import { DeleteEntityNetwork } from '@dcl/ecs/dist/serialization/crdt/network/deleteEntityNetwork'
import { componentNumberFromName } from '@dcl/ecs/dist/components/component-number'

import {
  Boss, BossAttack, BossHearts, BossPose, Heartbeat, Horde, Leaderboards, Member, Party, Phase, Tornadoes
} from '@src/shared/schemas'
import { installWriteGuard } from '@src/server/writeGuard'

let fails = 0
function check(ok: boolean, what: string) {
  console.log((ok ? '  ok   ' : '  FAIL ') + what)
  if (!ok) fails++
}

const CLIENT = '0xc11e47'
const emitted: { kind: number; to?: string[] }[] = []
const bus = { emit: (kind: number, _data: Uint8Array, to?: string[]) => void emitted.push({ kind, to }) }
const validator = createServerValidator({ engine, binaryMessageBus: bus } as any)

/** the server's synced entity, as syncEntity leaves it (the server's network id is 0) */
function synced(make: (e: Entity) => void, componentId: number) {
  const e = engine.addEntity()
  make(e)
  NetworkEntity.create(e, { networkId: 0, entityId: e })
  SyncComponents.create(e, { componentIds: [componentId] })
  return e
}

let ts = 1000
/** a client's write of `value` to component `c` on network entity (networkId, entityId) */
function put(c: any, entityId: number, networkId: number, value: unknown) {
  const data = new ReadWriteByteBuffer()
  c.schema.serialize(value, data)
  const buf = new ReadWriteByteBuffer()
  PutNetworkComponentOperation.write(entityId as Entity, ts++, c.componentId, networkId, data.toBinary(), buf)
  return buf.toBinary()
}
function del(entityId: number, networkId: number) {
  const buf = new ReadWriteByteBuffer()
  DeleteEntityNetwork.write(entityId as Entity, networkId, buf)
  return buf.toBinary()
}
/** the server taking a client's message: whether it is applied, broadcast, and corrected back to the sender */
function send(msg: Uint8Array) {
  emitted.length = 0
  const applied = validator.processServerMessages(msg, CLIENT).byteLength > 0
  return {
    applied,
    broadcast: emitted.some((m) => !m.to),
    corrected: emitted.some((m) => m.to?.includes(CLIENT))
  }
}

async function main() {
  const party = synced((e) => Party.create(e, {
    raid: 0, phase: Phase.IDLE, phaseStartedAt: 1, runId: 0, fightStartedAt: 0, goAt: 0, endsAt: 0, skies: []
  } as any), Party.componentId)
  await engine.update(1)
  const forged = { ...Party.get(party), phase: Phase.P3, runId: 99 }

  console.log('1. without a guard (as the scene ran: its validators never went in)')
  const r1 = send(put(Party, party, 0, forged))
  check(r1.applied && r1.broadcast, 'a client\'s change to the party is taken and passed on to everyone')

  console.log('2. the guard on every component')
  installWriteGuard()
  const all = [...engine.componentsIter()]
  const open = all.filter((c: any) => c.__run_validateBeforeChange(party, undefined, CLIENT, CLIENT) !== false)
  check(open.length === 0, `all ${all.length} components refuse a client's change (open: ${open.map((c) => c.componentName).join(', ') || 'none'})`)
  const ours = [Party, Heartbeat, Member, Boss, BossPose, BossHearts, BossAttack, Horde, Tornadoes, Leaderboards]
  check(ours.every((c) => all.includes(c as any)), 'the scene\'s ten synced components among them')
  check(['core::Transform', 'core::GltfContainer'].every((n) => all.some((c) => c.componentName === n)),
    'and the built-ins the code uses (Transform, GltfContainer)')
  // the SDK's own components are defined only where code uses them (the bundler drops the rest)
  const unused = ['core::AudioStream', 'core::TextShape', 'core::VideoPlayer']
  check(unused.every((n) => !engine.getComponentOrNull(n)), 'the ones it never uses are not on the server at all')

  console.log('3. a client\'s writes after it')
  const r3 = send(put(Party, party, 0, forged))
  check(!r3.applied && !r3.broadcast && r3.corrected, 'the party change: refused, not passed on, the sender corrected')
  check(Party.get(party).phase === Phase.IDLE && Party.get(party).runId === 0, 'the server\'s party unchanged')
  const r4 = send(put(Transform, party, 0, { position: { x: 1, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 }, parent: 0 }))
  check(!r4.applied && !r4.broadcast, 'a Transform put on a server entity: refused')
  const before = [...engine.getEntitiesWith(GltfContainer)].length
  const r5 = send(put(GltfContainer, 777, 42, { src: 'assets/evil.glb' }))
  check(!r5.applied && !r5.broadcast, 'a model on an entity the client made up: refused, not passed on')
  check([...engine.getEntitiesWith(GltfContainer)].length === before, 'no model on the server')
  for (const name of unused) {
    const fake = { componentId: componentNumberFromName(name), schema: Party.schema }
    const ra = send(put(fake, 778, 42, Party.get(party)))
    const rb = send(put(fake, party, 0, Party.get(party)))
    check(!ra.applied && !ra.broadcast && !rb.applied && !rb.broadcast, `${name}, which the server does not have: refused (on a made-up entity and on its own)`)
  }

  console.log('4. the server\'s own writes')
  Party.getMutable(party).phase = Phase.P1
  await engine.update(1)
  check(Party.get(party).phase === Phase.P1, 'the server still changes its party (validators are for peers only)')

  console.log('5. what no validator sees (the SDK\'s): a client deleting a synced entity')
  const r6 = send(del(party, 0))
  console.log(`  (a delete of the party from a client: ${r6.applied ? 'applied' : 'not applied'}, ${r6.broadcast ? 'passed on' : 'not passed on'})`)

  console.log(fails ? `\n${fails} FAILED` : '\nall checks passed')
  if (fails) process.exitCode = 1
}
void main()
