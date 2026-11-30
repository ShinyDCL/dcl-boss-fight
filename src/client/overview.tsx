/** @jsx ReactEcs.createElement */
import { engine } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'

import { FIGHT_TIMING } from '../shared/fight'
import { Member, Phase } from '../shared/schemas'
import { currentPlace, leaveArena } from './places'
import { local, party, serverNow, shownRaid } from './state'

/**
 * The round's overview, once the boss is down (the victory: shared/fight.ts FIGHT_TIMING.victoryMs): a very light pink
 * sticker in navy ink over the middle of the screen - VICTORY!, how long the fight took, every player's damage (the
 * most first; you in pink), a BACK TO LOBBY button and a close button; under them how soon everyone is taken back.
 * Closed, a little pill at the top says it instead (with its own button). Each player is taken back to the lobby a
 * moment before the server ends the round (LEAVE_EARLY_MS), so nobody sees the arena put back together.
 *
 * Coded UI, not the Creator Hub's editable kind (src/ui/): its rows are the players, as many as there are (as
 * src/client/partyPanel.tsx), mounted on its own (ReactEcsRenderer.addUiRenderer).
 */

const INK = Color4.create(0.14, 0.08, 0.32, 1)
const PINK = Color4.create(1, 0.42, 0.74, 1)
const LIGHT = Color4.create(1, 0.94, 0.97, 1)
const LINE = Color4.create(0.97, 0.8, 0.9, 1)
const DIM = Color4.create(0.42, 0.36, 0.6, 1)
const WHITE = Color4.White()
/** the panel: how wide, how far down the screen (UI px), how long after the victory it shows (ms, once the panda has
 * fallen), the most rows, each row's height */
const PANEL = { w: 440, top: 170, afterMs: 2500, rows: 8, rowH: 30 }
/** each player is taken back this long before the server ends the round (ms) */
const LEAVE_EARLY_MS = 1500

/** the round (Party.runId) whose overview was closed, and the one whose player has been taken back */
let closedRun = -1
let leftRun = -1

/** When the local player is taken back to the lobby (server time). */
const backAt = (victoryAt: number) => victoryAt + FIGHT_TIMING.victoryMs - LEAVE_EARLY_MS

function Button(props: { text: string; w: number; onClick: () => void }) {
  return (
    <UiEntity
      uiTransform={{ width: props.w, height: 44, borderRadius: 22, borderWidth: 3, borderColor: INK, justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: PINK }}
      onMouseDown={props.onClick}
    >
      <Label value={'<b>' + props.text + '</b>'} fontSize={18} color={WHITE} uiTransform={{ width: props.w - 10, height: 40 }} />
    </UiEntity>
  )
}

function Overview() {
  const p = party()
  if (!p || p.phase !== Phase.VICTORY || currentPlace() !== 'arena') return null
  const now = serverNow()
  if (now - p.phaseStartedAt < PANEL.afterMs) return null
  const secs = Math.max(0, Math.ceil((backAt(p.phaseStartedAt) - now) / 1000))
  const back = 'Back to the lobby in ' + secs
  if (closedRun === p.runId) {
    return (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: PANEL.top }, width: '100%', height: 52, justifyContent: 'center' }}>
        <UiEntity
          uiTransform={{
            width: 400, height: 52, borderRadius: 26, borderWidth: 3, borderColor: INK, flexDirection: 'row',
            justifyContent: 'space-between', alignItems: 'center', padding: { left: 18, right: 4 }
          }}
          uiBackground={{ color: LIGHT }}
        >
          <Label value={back} fontSize={17} color={INK} textAlign="middle-left" uiTransform={{ width: 230, height: 40 }} />
          <Button text="GO NOW" w={130} onClick={leaveArena} />
        </UiEntity>
      </UiEntity>
    )
  }
  const list: { name: string; me: boolean; damage: number }[] = []
  const r = shownRaid()
  for (const [, m] of engine.getEntitiesWith(Member)) {
    if (m.raid === r) list.push({ name: m.name, me: m.address === local.address, damage: m.damage })
  }
  list.sort((a, b) => b.damage - a.damage)
  const rows = list.slice(0, PANEL.rows)
  const took = Math.max(0, Math.round((p.phaseStartedAt - p.fightStartedAt) / 1000))
  const time = Math.floor(took / 60) + ':' + String(took % 60).padStart(2, '0')
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: PANEL.top }, width: '100%', justifyContent: 'center' }}>
      <UiEntity
        uiTransform={{
          width: PANEL.w, height: 216 + rows.length * PANEL.rowH, flexDirection: 'column', alignItems: 'center',
          padding: { top: 12 }, borderRadius: 22, borderWidth: 3, borderColor: INK
        }}
        uiBackground={{ color: LIGHT }}
      >
        <UiEntity uiTransform={{ width: PANEL.w - 36, height: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label value="<b>VICTORY!</b>" fontSize={30} color={PINK} textAlign="middle-left" uiTransform={{ width: 300, height: 40 }} />
          <UiEntity
            uiTransform={{ width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' }}
            uiBackground={{ color: INK }}
            onMouseDown={() => (closedRun = p.runId)}
          >
            <Label value="<b>X</b>" fontSize={18} color={WHITE} textAlign="middle-center" uiTransform={{ width: '100%', height: '100%' }} />
          </UiEntity>
        </UiEntity>
        <Label
          value={'Megapaw went down in ' + time}
          fontSize={17}
          color={INK}
          textAlign="middle-left"
          uiTransform={{ width: PANEL.w - 36, height: 26 }}
        />
        <UiEntity uiTransform={{ width: PANEL.w - 36, height: 2, margin: { top: 6, bottom: 4 } }} uiBackground={{ color: LINE }} />
        {rows.map((row, i) => (
          <UiEntity key={'o' + i} uiTransform={{ width: PANEL.w - 36, height: PANEL.rowH, flexDirection: 'row', alignItems: 'center' }}>
            <Label
              value={(i + 1) + '. ' + (row.me ? '<b>' + row.name + '</b>' : row.name)}
              fontSize={17}
              color={row.me ? PINK : INK}
              textAlign="middle-left"
              textWrap="nowrap"
              uiTransform={{ width: 260, height: PANEL.rowH }}
            />
            <Label
              value={String(row.damage)}
              fontSize={16}
              color={DIM}
              textAlign="middle-right"
              uiTransform={{ width: PANEL.w - 36 - 260, height: PANEL.rowH }}
            />
          </UiEntity>
        ))}
        <UiEntity uiTransform={{ width: PANEL.w - 36, height: 56, margin: { top: 14 }, justifyContent: 'center', alignItems: 'center' }}>
          <Button text="BACK TO LOBBY" w={220} onClick={leaveArena} />
        </UiEntity>
        <Label value={back} fontSize={15} color={DIM} textAlign="middle-center" uiTransform={{ width: PANEL.w - 36, height: 26 }} />
      </UiEntity>
    </UiEntity>
  )
}

export function setupOverview() {
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), () => <Overview />)
  // taken back to the lobby a moment before the server ends the round (not seeing the arena put back together)
  engine.addSystem(function overviewSystem() {
    const p = party()
    if (!p || p.phase !== Phase.VICTORY || currentPlace() !== 'arena' || leftRun === p.runId) return
    if (serverNow() < backAt(p.phaseStartedAt)) return
    leftRun = p.runId
    leaveArena()
  })
}
