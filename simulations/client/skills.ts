// The skills simulation: the scene's real src/client/player/skills.ts run headless, frame by frame on a fake clock,
// its keys, clicks and cursor lock faked, what it reads of the rest of the client faked (fakes/skills.ts). Checks
// aiming, casting, cooldowns, the Shield, the slots' clicks (a slot's click never casts), the cursor freed while
// aiming, knocked out while aiming, the aim's range, the marker, the slots' look, and what a hit did on the HUD.
// Run with SIM_PLATFORM=mobile instead: the phone's quick casts (a tap casts at once on what needs hitting now:
// src/client/player/quickTarget.ts), checked against the server's own rules for a hit.
import '../mocks/clock'
import { advance } from '../mocks/clock'
import {
  engine, GltfContainer, InputAction, inputSystem, PointerEventType, PointerLock, PrimaryPointerInfo, Transform,
  UiCanvasInformation, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { deliver, sent } from '../mocks/network'
import { game } from '../fakes/skills'
import { aimingSkill, castCount, setupSkills } from '@src/client/player/skills'
import { state as bar } from '@src/ui/SkillBar'
import { SLOT_AIM, SLOT_FRAME, SLOT_IDLE } from '@src/ui/palette'
import { HORDE, SHIELD, SKILLS, skillHitsBoss } from '@src/shared/fight'
import { MOTION } from '@src/ui/motion'
import { SAID, tell } from '../mocks/platform'
import { PHONE_RANGE } from '@src/client/player/quickTarget'
import { ARENA } from '@src/shared/layout'

let fails = 0
function ok(cond: unknown, ...msg: unknown[]) {
  if (!cond) {
    fails++
    console.log('  FAIL', ...msg)
  }
}
const FRAME = 1000 / 30
// what is pressed this frame (taken by the next frame only)
let down = new Set<InputAction>()
;(inputSystem as any).isTriggered = (a: InputAction, t: PointerEventType) => t === PointerEventType.PET_DOWN && down.has(a)
async function frame(press: InputAction[] = [], slot = -1) {
  down = new Set(press)
  if (slot >= 0) bar.pressed = slot
  advance(FRAME)
  await engine.update(FRAME / 1000)
  down = new Set()
}
async function step(ms: number) {
  for (let t = 0; t < ms; t += FRAME) await frame()
}
const KEY = [InputAction.IA_ACTION_3, InputAction.IA_ACTION_4, InputAction.IA_ACTION_5, InputAction.IA_ACTION_6]
const CLICK = InputAction.IA_POINTER
const casts = () => sent.filter((m) => m.name === 'skill')
type Rgb = { r: number; g: number; b: number }
const same = (a: Rgb, b: Rgb) => a.r === b.r && a.g === b.g && a.b === b.b
function lock(on: boolean) {
  PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: on })
}
/** whether the aiming marker shows: the one model (the circle in its wall: Arena_WallAim), made once */
function marker() {
  const all = [...engine.getEntitiesWith(GltfContainer, VisibilityComponent)].filter(([, g]) => g.src.endsWith('Arena_WallAim.glb'))
  ok(all.length === 1, 'one aiming marker, not', all.length)
  return all.length > 0 && VisibilityComponent.get(all[0][0]).visible
}
/** how high the marker's circle lies: 5 cm over the model's foot at the wall's usual 0.9 m, going up with its height
 * (asset_pipeline/models/arena.py MARKS) */
const circleY = (t: { position: { y: number }; scale: { y: number } }) => t.position.y + (0.05 * t.scale.y) / 0.9

/** the marker's place and size */
function markerAt() {
  const [[e]] = [...engine.getEntitiesWith(GltfContainer)].filter(([, g]) => g.src.endsWith('Arena_WallAim.glb'))
  return Transform.get(e)
}

async function main() {
  // the player in the arena's middle, the camera behind and above them looking ahead and down
  const me = Vector3.create(ARENA.x, ARENA.y, ARENA.z)
  Transform.createOrReplace(engine.PlayerEntity, { position: me })
  Transform.createOrReplace(engine.CameraEntity, {
    position: Vector3.create(me.x, me.y + 4, me.z - 5), rotation: Quaternion.fromEulerDegrees(25, 0, 0)
  })
  lock(true)
  setupSkills()
  await frame()
  if (SAID === 'mobile') return phone(me)
  tell()

  console.log('1. out of the fight')
  await frame([KEY[0]])
  ok(aimingSkill() === -1, 'a key out of the fight aims nothing')
  ok(bar.hidden, 'the slots hidden out of the fight')
  await frame([], 1)
  ok(aimingSkill() === -1, 'a slot clicked out of the fight aims nothing')
  game.inFight = true
  await frame()
  ok(aimingSkill() === -1, '... nor later, once in the fight (the click was taken)')
  ok(!bar.hidden, 'the slots shown in the fight')

  console.log('2. aim and cast')
  await frame([KEY[0]])
  ok(aimingSkill() === 0, 'key 1 aims the Shockwave, aiming', aimingSkill())
  ok(marker(), 'the circle shows')
  await frame()
  ok(same(bar.slots[0].frame, SLOT_AIM) && same(bar.slots[1].frame, SLOT_IDLE), 'its slot framed deep pink (from the next frame), the others ink')
  // (aimed at the panda: its wall low while the panda is shielded, taller once it can be hurt, its circle staying put)
  game.boss = { shielded: true, immune: false }
  await step(200)
  const low = JSON.parse(JSON.stringify(markerAt()))
  game.boss = { shielded: false, immune: false }
  await step(200)
  const tall = JSON.parse(JSON.stringify(markerAt()))
  ok(tall.scale.y > low.scale.y * 2, 'the wall taller over what can be hurt', low.scale.y, tall.scale.y)
  ok(Math.abs(circleY(tall) - circleY(low)) < 1e-6, 'its circle where it was', circleY(low), circleY(tall))
  const before = casts().length
  await frame([CLICK])
  const c = casts().slice(before)
  ok(c.length === 1 && c[0].data.kind === 0, 'a click casts it', JSON.stringify(c))
  ok(aimingSkill() === -1 && castCount() === 1, 'aim over, one cast counted')
  ok(game.fx.length === 1, 'its effect plays at once (skillFx)')
  const d = Math.hypot(c[0].data.x - me.x, c[0].data.z - me.z)
  ok(d <= SKILLS[0].range + 1e-6, 'cast within range', d.toFixed(2))
  ok(marker(), 'the circle stays where it was cast till it lands')
  {
    const [[e]] = [...engine.getEntitiesWith(GltfContainer)].filter(([, g]) => g.src.endsWith('Arena_WallAim.glb'))
    const t = Transform.get(e)
    ok(Math.abs(t.scale.x - SKILLS[0].radius) < 1e-6 && Math.abs(t.scale.z - SKILLS[0].radius) < 1e-6,
      'the marker as wide as the skill reaches (the model is radius 1)', t.scale.x, SKILLS[0].radius)
    ok(Math.abs(t.position.x - c[0].data.x) < 1e-6 && Math.abs(t.position.z - c[0].data.z) < 1e-6 &&
      Math.abs(circleY(t) - (ARENA.y + 0.07)) < 1e-6, 'the marker where it was cast, its circle on the floor', JSON.stringify(t.position))
  }
  // another skill aimed and put away before the first lands: the marker back where that one was cast
  await frame([KEY[1]])
  ok(aimingSkill() === 1, 'another aimed while the first is landing')
  await frame([KEY[1]])
  {
    const t = markerAt()
    ok(marker() && Math.abs(t.position.x - c[0].data.x) < 1e-6 && Math.abs(t.position.z - c[0].data.z) < 1e-6 &&
      Math.abs(t.scale.x - SKILLS[0].radius) < 1e-6, 'put away before the first lands: its circle back where it was cast',
      JSON.stringify(t.position), t.scale.x)
  }
  await step(SKILLS[0].delayMs + 100)
  ok(!marker(), 'and goes as it lands')
  ok(bar.slots[0].cooldown !== '' && bar.slots[0].shade > 0, 'its slot cools down', bar.slots[0].cooldown, bar.slots[0].shade)
  ok(bar.slots[0].shade <= 96 - 2 * SLOT_FRAME, 'the mask never past the frame', bar.slots[0].shade)
  await frame([KEY[0]])
  ok(aimingSkill() === -1, 'cooling: its key does nothing')
  await step(SKILLS[0].cooldownMs)
  ok(bar.slots[0].cooldown === '' && bar.slots[0].shade === 0, 'ready again after its cooldown')

  console.log('3. put away, switched')
  await frame([KEY[1]])
  ok(aimingSkill() === 1, 'key 2 aims the Lightning')
  await frame([KEY[1]])
  ok(aimingSkill() === -1, 'key 2 again puts it away')
  await frame([KEY[1]])
  await frame([KEY[2]])
  ok(aimingSkill() === 2, 'another key aims that one instead')
  await frame([KEY[2]])
  await step(100)
  ok(!marker(), 'put away: the circle goes')

  console.log('4. the slots clicked')
  let n = casts().length
  await frame([CLICK], 1)
  ok(aimingSkill() === 1, 'a slot clicked aims its skill')
  ok(casts().length === n, 'the same click casts nothing')
  await step(100)
  await frame([CLICK])
  ok(casts().length === n && aimingSkill() === 1, 'a click right after (within 250 ms) casts nothing either')
  await step(250)
  await frame([CLICK])
  ok(casts().length === n + 1 && casts()[n].data.kind === 1, 'a later click casts it')
  await frame([], 2)
  ok(aimingSkill() === 2, 'slot 3 aims the Spikes')
  await frame([], 2)
  ok(aimingSkill() === -1, 'its slot again puts it away')
  n = casts().length
  await frame([], 3)
  ok(casts().length === n + 1 && casts()[n].data.kind === 3 && aimingSkill() === -1, 'the Shield slot puts it up at once')
  ok(Math.abs(casts()[n].data.x - me.x) < 1e-6 && Math.abs(casts()[n].data.z - me.z) < 1e-6, 'round the player')
  const counted = castCount()
  ok(counted === 2, 'the Shield is not counted as an aimed cast', counted)
  await frame([KEY[3]])
  ok(casts().length === n + 1, 'cooling: the Shield key does nothing')

  console.log('5. the cursor')
  await frame([KEY[2]])
  lock(false)
  await frame()
  ok(aimingSkill() === -1, 'the cursor freed (a right-click, Esc) puts the aim away')
  // a free cursor aims where it points: down and to the right
  PrimaryPointerInfo.createOrReplace(engine.RootEntity, { worldRayDirection: Vector3.normalize(Vector3.create(0.5, -0.6, 0.6)) })
  await frame([KEY[2]])
  ok(aimingSkill() === 2, 'a key with the cursor free aims')
  await step(100)
  ok(aimingSkill() === 2, 'and it stays aimed (nothing freed)')
  n = casts().length
  await frame([CLICK])
  ok(casts().length === n + 1, 'a click with the cursor free casts')
  const p = casts()[n].data
  // (the ray from the camera, 4 m up and 5 m back, meets the floor 20/3 m along it)
  ok(Math.abs(p.x - me.x - 10 / 3) < 1e-6 && Math.abs(p.z - me.z + 1) < 1e-6, 'where the cursor points', p.x - me.x, p.z - me.z)
  // pointing far off: held to the range
  await step(SKILLS[1].cooldownMs)
  PrimaryPointerInfo.createOrReplace(engine.RootEntity, { worldRayDirection: Vector3.normalize(Vector3.create(1, -0.02, 0)) })
  await frame([KEY[1]])
  await frame([CLICK])
  const far = casts()[casts().length - 1].data
  const fd = Math.hypot(far.x - me.x, far.z - me.z)
  ok(far.kind === 1 && Math.abs(fd - SKILLS[1].range) < 1e-6, 'far off: held to its range', fd.toFixed(2))
  // looking up: straight ahead, as far as it reaches
  await step(SKILLS[0].cooldownMs)
  PrimaryPointerInfo.createOrReplace(engine.RootEntity, { worldRayDirection: Vector3.normalize(Vector3.create(0, 0.5, 1)) })
  await frame([KEY[0]])
  await frame([CLICK])
  const up = casts()[casts().length - 1].data
  ok(up.kind === 0 && Math.abs(up.z - me.z - SKILLS[0].range) < 1e-6 && Math.abs(up.x - me.x) < 1e-6, 'looking up: straight ahead at its range', up.x - me.x, up.z - me.z)
  lock(true)
  await frame()

  console.log('6. knocked out')
  await step(SKILLS[0].cooldownMs)
  await frame([KEY[0]])
  ok(aimingSkill() === 0, 'aiming')
  game.out = true
  await frame()
  ok(aimingSkill() === -1 && !bar.hidden, 'knocked out: the aim dropped at once, the slots still fading out')
  await step(MOTION.outMs)
  ok(bar.hidden, 'the slots gone once faded (MOTION.outMs)')
  await frame([KEY[0]], 0)
  ok(aimingSkill() === -1, 'keys and slots do nothing while out')
  game.out = false
  await frame()
  ok(aimingSkill() === -1, 'back in: nothing aimed from before')

  console.log('7. what a hit did, on the HUD')
  const land = (kind: number, hit: number, dmg: number, kills = 0, x = me.x, z = me.z) =>
    deliver('skillLand', { kind, x, z, hit, dmg, kills }, 'authoritative-server')
  const f = game.floats
  // (each: its text, @ its row, # the skill's slot it shows over on a phone)
  const texts = () => f.map((x) => x.text + '@' + x.row + '#' + x.slot).join(' ')
  f.length = 0
  land(0, 1, 80, 0, 90, 104)
  ok(texts() === '80@0#0', 'the damage, the first row', texts())
  ok(f[0]?.at !== null && f[0].at.x === 90 && f[0].at.z === 104 && Math.abs(f[0].at.y - (ARENA.y + 1)) < 1e-9,
    'pinned 1 m over where it landed', f[0]?.at)
  f.length = 0
  land(1, 1, 130, 2)
  ok(texts() === '130@0#1 2 DOWN@1#1', 'damage and hearts knocked out: one over the other', texts())
  f.length = 0
  land(2, 0, 0, 3)
  ok(texts() === '3 DOWN@0#2', 'hearts knocked out alone: the first row', texts())
  f.length = 0
  land(0, 2, 0)
  ok(texts() === 'IMMUNE@0#0', 'the boss took none: IMMUNE', texts())
  f.length = 0
  land(0, 2, 40)
  ok(texts() === '40@0#0', 'the boss took none but a heart did: only the damage, no IMMUNE', texts())
  f.length = 0
  land(0, 2, 0, 1)
  ok(texts() === '1 DOWN@0#0', 'keycaps knocked out by a hit the boss shrugged off: only the DOWN, no IMMUNE', texts())
  f.length = 0
  land(7, 1, 5)
  ok(texts() === '5@0#7', 'an unknown kind: shown the same', texts())
  f.length = 0
  land(1, 0, 0)
  ok(f.length === 0, 'a miss shows nothing', texts())
  game.place = 'lobby'
  land(0, 1, 80)
  ok(f.length === 0, 'nothing shown out of the arena', texts())

  console.log(fails ? `\n${fails} skills check(s) FAILED` : '\nall skills checks passed')
  process.exitCode = fails ? 1 : 0
}
/** The phone: a tap on a slot casts at once (no aiming), on the boss, the nearest heart or the horde's thickest
 * spot, only on the screen and within reach (the skill's range, at most PHONE_RANGE); else nothing cast, why floated
 * up (TOO FAR, NOT IN VIEW), no cooldown. The camera where the phone's is (src/client/player/phoneCamera.ts: 11.7 m up,
 * 9 m back, looking north at a point 3 m ahead), on the phone's 1600 x 720 screen. */
async function phone(me: Vector3) {
  game.inFight = true
  const camAt = Vector3.create(me.x, me.y + 11.7, me.z - 9)
  Transform.createOrReplace(engine.CameraEntity, {
    position: camAt, rotation: Quaternion.fromLookAt(camAt, Vector3.create(me.x, me.y, me.z + 3))
  })
  UiCanvasInformation.createOrReplace(engine.RootEntity, { devicePixelRatio: 1, width: 1600, height: 720, interactableArea: undefined })
  const at = (dx: number, dz: number) => ({ x: me.x + dx, z: me.z + dz })
  const last = () => casts()[casts().length - 1]?.data
  const floats = () => game.floats.map((f) => f.text)
  const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-6

  console.log('P1. before the Explorer says it is a phone: as on the desktop')
  await frame([], 0)
  ok(aimingSkill() === 0 && casts().length === 0, 'a tap aims, casts nothing (desktop till told)')
  await frame([], 0)
  ok(aimingSkill() === -1, 'tapped again: put away')
  tell()
  await frame()

  console.log('P2. the boss in range: cast at once, on it')
  game.pose = at(0, 10)
  let n = casts().length
  await frame([], 0)
  ok(casts().length === n + 1 && last().kind === 0, 'one tap, one cast', casts().length - n)
  ok(near(last(), game.pose), 'right on the boss', last().x - me.x, last().z - me.z)
  ok(skillHitsBoss(SKILLS[0], last().x, last().z, { ...game.pose, face: 0 }), 'the server would count it a hit')
  ok(aimingSkill() === -1 && castCount() === 1, 'never left aiming; counted as a cast (the guide ends)')
  ok(!marker() && game.fx.length === 1, 'its effect shows at once, no circle (a quick cast)')
  await frame()
  ok(bar.slots[0].cooldown !== '', 'its slot cools down')
  await step(150)
  ok(!marker(), 'no circle while it lands either')
  n = casts().length
  await frame([], 0)
  ok(casts().length === n, 'tapped while cooling: nothing')
  await step(SKILLS[0].delayMs + 100)
  ok(!marker(), 'and none once it has landed')

  console.log('P3. reach: at most PHONE_RANGE, whatever the skill\'s own range')
  ok(PHONE_RANGE < SKILLS[1].range, 'the phone\'s reach shorter than the Lightning\'s range', PHONE_RANGE)
  game.pose = at(0, PHONE_RANGE + 0.5)
  game.floats.length = 0
  n = casts().length
  await frame([], 1)
  ok(casts().length === n, 'on the screen, just past the phone\'s reach: not cast (well inside the Lightning\'s 30 m)')
  ok(floats().join() === 'TOO FAR', 'TOO FAR floats up', floats())
  ok(game.floats[0]?.slot === 1, 'over the tapped skill\'s slot', game.floats[0]?.slot)
  await frame()
  ok(bar.slots[1].cooldown === '', 'and no cooldown spent')
  game.pose = at(0, PHONE_RANGE)
  await frame([], 1)
  ok(casts().length === n + 1 && near(last(), game.pose), 'right at the phone\'s reach: cast')
  await step(SKILLS[1].cooldownMs)

  console.log('P3b. only what is on the screen')
  const tryAt = async (dx: number, dz: number) => {
    game.pose = at(dx, dz)
    game.floats.length = 0
    const m = casts().length
    await frame([], 0)
    const cast = casts().length > m
    if (cast) await step(SKILLS[0].cooldownMs)
    return { cast, why: floats().join() }
  }
  let t = await tryAt(0, -10)
  ok(!t.cast && t.why === 'NOT IN VIEW', '10 m behind (south, under the camera): NOT IN VIEW', t)
  t = await tryAt(0, -6)
  ok(!t.cast && t.why === 'NOT IN VIEW', '6 m behind (past the view\'s bottom edge, about 4.6 m back with its margin): NOT IN VIEW', t)
  t = await tryAt(0, -3)
  ok(t.cast, '3 m behind: still on the screen\'s lower part, cast', t)
  t = await tryAt(-10, -8)
  ok(!t.cast && t.why === 'NOT IN VIEW', 'behind and to the side: NOT IN VIEW', t)
  t = await tryAt(-14.5, 1)
  ok(t.cast, '14.5 m to the side (the wide screen): cast', t)
  t = await tryAt(10, 6)
  ok(t.cast, '10 m to the side, ahead: on the screen, cast', t)
  t = await tryAt(0, 2)
  ok(t.cast, 'right in front: cast', t)
  t = await tryAt(0, -20)
  ok(!t.cast && t.why === 'TOO FAR', 'far behind: TOO FAR (not in reach anyway)', t)
  // the camera not known (no Transform): everything counts as seen
  const keep = Transform.get(engine.CameraEntity)
  Transform.deleteFrom(engine.CameraEntity)
  t = await tryAt(0, -10)
  ok(t.cast, 'no camera known: behind counts as seen, cast', t)
  Transform.createOrReplace(engine.CameraEntity, keep)

  console.log('P4. the shield up: the nearest heart standing, the boss left alone')
  game.boss = { shielded: true, immune: false }
  game.pose = at(0, 8)
  const H = [at(0, 3), at(12, 0), at(-14, 8)]
  game.hearts = { active: true, hp: [0, 50, 50], maxHp: 50, pts: H.flatMap((h) => [h.x, h.z]) }
  n = casts().length
  await frame([], 2)
  ok(casts().length === n + 1 && near(last(), H[1]), 'the nearest standing heart (the nearer one is down)', last() && [last().x - me.x, last().z - me.z])
  ok(Math.hypot(last().x - H[1].x, last().z - H[1].z) <= SKILLS[2].radius + SHIELD.heartRadius, 'the server would count it a hit')
  await step(SKILLS[2].cooldownMs)
  game.hearts.pts = [at(0, 3), at(40, 0), at(-40, 0)].flatMap((h) => [h.x, h.z])
  game.floats.length = 0
  n = casts().length
  await frame([], 0)
  ok(casts().length === n && floats().join() === 'TOO FAR', 'the standing hearts out of reach: nothing, though the shielded boss is near')
  game.hearts.pts = [at(0, 3), at(0, -8), at(40, 0)].flatMap((h) => [h.x, h.z])
  game.floats.length = 0
  await frame([], 0)
  ok(casts().length === n && floats().join() === 'NOT IN VIEW', 'a standing heart near but behind: NOT IN VIEW', floats())
  game.hearts = { ...game.hearts, active: false }
  game.boss = { shielded: false, immune: false }

  console.log('P5. the horde out: the spot catching the most')
  game.boss = { shielded: false, immune: true }
  const K = [at(4, 0), at(9, 4), at(10, 5), at(9, 2.5), at(10, 4.5), at(0, PHONE_RANGE + 1), at(0.5, PHONE_RANGE + 1.5), at(-0.5, PHONE_RANGE + 2)]
  game.horde = { active: true, xs: K.map((k) => k.x), zs: K.map((k) => k.z), alive: [true, true, true, true, false, true, true, true] }
  n = casts().length
  await frame([], 0)
  const c = last()
  const caught = (x: number, z: number) => K.filter((k, i) => game.horde!.alive[i] && Math.hypot(k.x - x, k.z - z) <= SKILLS[0].radius + HORDE.skillReach).length
  ok(casts().length === n + 1, 'cast')
  ok(caught(c.x, c.z) === 3, 'in the thick of it: three caught (the lone one nearer, the dead one and the three out of reach left)', caught(c.x, c.z))
  ok(Math.hypot(c.x - me.x, c.z - me.z) <= PHONE_RANGE, 'within reach')
  await step(SKILLS[0].cooldownMs)
  game.horde.alive = K.map((_, i) => i === 0 || i === 5)
  await frame([], 0)
  ok(near(last(), K[0]), 'one each: the nearest, the one past reach left', last().x - me.x, last().z - me.z)
  await step(SKILLS[0].cooldownMs)
  game.horde = null

  console.log('P6. the boss immune with nothing to take out')
  game.floats.length = 0
  n = casts().length
  await frame([], 0)
  ok(casts().length === n && floats().join() === 'TOO FAR', 'nothing worth hitting: nothing cast')
  game.boss = null
  await frame([], 0)
  ok(casts().length === n, 'no boss synced: nothing cast')
  game.boss = { shielded: false, immune: false }

  console.log('P7. the Shield, the keys, a click')
  n = casts().length
  await frame([], 3)
  ok(casts().length === n + 1 && last().kind === 3 && near(last(), me), 'the Shield slot: up at once round the player')
  game.pose = at(5, 5)
  await frame([KEY[0]])
  ok(casts().length === n + 2 && last().kind === 0, 'its key casts at once too')
  await step(SKILLS[1].cooldownMs)
  n = casts().length
  await frame([CLICK])
  ok(casts().length === n && aimingSkill() === -1, 'a click (or tap on the world) casts nothing')

  console.log('P8. knocked out')
  game.out = true
  await frame([], 1)
  ok(casts().length === n, 'a tap while out: nothing')
  game.out = false

  console.log(fails ? `\n${fails} phone skills check(s) FAILED` : '\nall phone skills checks passed')
  process.exitCode = fails ? 1 : 0
}

void main()
