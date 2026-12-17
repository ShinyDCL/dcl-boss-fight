/** @jsx ReactEcs.createElement */
import { engine } from '@dcl/sdk/ecs'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'

import { FIGHT_TIMING } from '../../shared/fight'
import { Phase } from '../../shared/schemas'
import { currentPlace, leaveArena } from '../../client/world/places'
import { local, party, partyMembers, serverNow } from '../../client/sync'
import { MOTION, Shown, alpha, lerpPx } from '../motion'
import { ACCENT, DIM, EDGE, FONT, LINE, OUTLINE, PANEL as BG, PINK, ROUND, TEXT, WHITE } from '../palette'

/**
 * The round's end, a panel in the look of the rest of the HUD (../palette.ts) over the middle of the screen. Once the
 * boss is down (the victory: shared/fight.ts FIGHT_TIMING.victoryMs): VICTORY!, how long the fight took, every player's damage (the most
 * first; you in pink). Once the fight's time is up (FIGHT_TIMING.timeUpMs): TIME'S UP! alone. Then a BACK TO LOBBY
 * button and a close button, and under them how soon everyone is taken back. Closed, a little pill at the top says it
 * instead (with its own button). Each fades in rising the last few px into place, and the panel out as the pill comes
 * (the HUD's one motion: src/ui/motion.ts). Each player is taken back to the lobby a moment before the server ends the round
 * (LEAVE_EARLY_MS), so nobody sees the arena put back together.
 *
 * Its rows are the players, as many as there are (as src/ui/panels/PartyPanel.tsx): mounted on its own
 * (ReactEcsRenderer.addUiRenderer), drawing from the synced state, each player kept from the round's end on (one who
 * leaves meanwhile still listed).
 */

/** the panel: how wide, how far down the screen (UI px), how long after the victory it shows (ms, once the panda has
 * fallen), the most rows, each row's height */
const PANEL = { w: 440, top: 170, afterMs: 2500, rows: 8, rowH: 30 }
/** each player is taken back this long before the server ends the round (ms) */
const LEAVE_EARLY_MS = 1500

/** the round (Party.runId) whose panel was closed, and the one whose player has been taken back */
let closedRun = -1
let leftRun = -1
/** the round (Party.runId) whose players are kept, and each one's name and damage (by address), as they were last seen
 * since it ended */
let keptRun = -1
const kept = new Map<string, { name: string; damage: number }>()
/** the panel's and the pill's coming and going */
const panelIn = new Shown()
const pillIn = new Shown()

/** Whether the round has ended (won, or its time up). */
const isEnd = (ph: number) => ph === Phase.VICTORY || ph === Phase.TIMEUP

/** When the local player is taken back to the lobby (server time), the round having ended at `endAt`. */
const backAt = (ph: number, endAt: number) =>
  endAt + (ph === Phase.VICTORY ? FIGHT_TIMING.victoryMs : FIGHT_TIMING.timeUpMs) - LEAVE_EARLY_MS

function Button(props: { text: string; w: number; onClick: () => void }) {
  return (
    <UiEntity
      uiTransform={{ width: props.w, height: 44, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: PINK }}
      onMouseDown={props.onClick}
    >
      <Label value={'<b>' + props.text + '</b>'} fontSize={FONT.body} textAlign="middle-center" color={WHITE} uiTransform={{ width: props.w - 10, height: 40 }} />
    </UiEntity>
  )
}

/** What shows now: the panel, the pill (the panel closed), or nothing. */
function wanted() {
  const p = party()
  if (!p || !isEnd(p.phase) || currentPlace() !== 'arena') return null
  if (p.phase === Phase.VICTORY && serverNow() - p.phaseStartedAt < PANEL.afterMs) return null
  return closedRun === p.runId ? 'pill' : 'panel'
}

function EndPanel() {
  const p = party()
  // (the round over, or out of the arena: gone at once, there being nothing left to show)
  if (!p || !isEnd(p.phase) || currentPlace() !== 'arena' || (panelIn.gone && pillIn.gone)) return null
  const won = p.phase === Phase.VICTORY
  const now = serverNow()
  const secs = Math.max(0, Math.ceil((backAt(p.phase, p.phaseStartedAt) - now) / 1000))
  const back = 'Back to the lobby in ' + secs
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      {pillIn.gone ? null : <Pill back={back} />}
      {panelIn.gone ? null : <Panel won={won} back={back} />}
    </UiEntity>
  )
}

function Pill(props: { back: string }) {
  const k = pillIn.k
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: PANEL.top + lerpPx(MOTION.drift, 0, k) }, width: '100%', height: 52, justifyContent: 'center' }}>
      <UiEntity
        uiTransform={{
          width: 400, height: 52, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, flexDirection: 'row',
          justifyContent: 'space-between', alignItems: 'center', padding: { left: 18, right: 4 }, opacity: alpha(k)
        }}
        uiBackground={{ color: BG }}
      >
        <Label value={props.back} fontSize={FONT.body} color={TEXT} textAlign="middle-left" uiTransform={{ width: 230, height: 40 }} />
        <Button text="GO NOW" w={130} onClick={leaveArena} />
      </UiEntity>
    </UiEntity>
  )
}

function Panel(props: { won: boolean; back: string }) {
  const p = party()
  if (!p) return null
  const { won, back } = props
  const k = panelIn.k
  const rows = won
    ? [...kept]
      .map(([address, m]) => ({ name: m.name, me: address === local.address, damage: m.damage }))
      .sort((a, b) => b.damage - a.damage)
      .slice(0, PANEL.rows)
    : []
  const took = Math.max(0, Math.round((p.phaseStartedAt - p.fightStartedAt) / 1000))
  const time = Math.floor(took / 60) + ':' + String(took % 60).padStart(2, '0')
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: PANEL.top + lerpPx(MOTION.drift, 0, k) }, width: '100%', justifyContent: 'center' }}>
      <UiEntity
        uiTransform={{
          width: PANEL.w, height: (won ? 216 : 166) + rows.length * PANEL.rowH, flexDirection: 'column', alignItems: 'center',
          padding: { top: 12 }, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, opacity: alpha(k)
        }}
        uiBackground={{ color: BG }}
      >
        <UiEntity uiTransform={{ width: PANEL.w - 36, height: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label
            value={won ? '<b>VICTORY!</b>' : "<b>TIME'S UP!</b>"}
            fontSize={FONT.banner}
            color={ACCENT}
            textAlign="middle-left"
            uiTransform={{ width: 300, height: 40 }}
          />
          <UiEntity
            uiTransform={{ width: 36, height: 36, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, justifyContent: 'center', alignItems: 'center' }}
            uiBackground={{ color: TEXT }}
            onMouseDown={() => (closedRun = p.runId)}
          >
            <Label value="<b>X</b>" fontSize={FONT.body} color={{ ...BG, a: 1 }} textAlign="middle-center" uiTransform={{ width: '100%', height: '100%' }} />
          </UiEntity>
        </UiEntity>
        {won && (
          <Label
            value={'Megapaw went down in ' + time}
            fontSize={FONT.body}
            color={TEXT}
            textAlign="middle-left"
            uiTransform={{ width: PANEL.w - 36, height: 26 }}
          />
        )}
        {won && <UiEntity uiTransform={{ width: PANEL.w - 36, height: 2, margin: { top: 6, bottom: 4 } }} uiBackground={{ color: LINE }} />}
        {rows.map((row, i) => (
          <UiEntity key={'o' + i} uiTransform={{ width: PANEL.w - 36, height: PANEL.rowH, flexDirection: 'row', alignItems: 'center' }}>
            <Label
              value={(i + 1) + '. ' + (row.me ? '<b>' + row.name + '</b>' : row.name)}
              fontSize={FONT.body}
              color={row.me ? ACCENT : TEXT}
              textAlign="middle-left"
              textWrap="nowrap"
              uiTransform={{ width: 260, height: PANEL.rowH }}
            />
            <Label
              value={String(row.damage)}
              fontSize={FONT.small}
              color={DIM}
              textAlign="middle-right"
              uiTransform={{ width: PANEL.w - 36 - 260, height: PANEL.rowH }}
            />
          </UiEntity>
        ))}
        <UiEntity uiTransform={{ width: PANEL.w - 36, height: 56, margin: { top: 14 }, justifyContent: 'center', alignItems: 'center' }}>
          <Button text="BACK TO LOBBY" w={220} onClick={leaveArena} />
        </UiEntity>
        <Label value={back} fontSize={FONT.small} color={DIM} textAlign="middle-center" uiTransform={{ width: PANEL.w - 36, height: 26 }} />
      </UiEntity>
    </UiEntity>
  )
}

export function setupEndPanel() {
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), () => <EndPanel />)
  engine.addSystem(function endPanelFadeSystem(dt: number) {
    // (the round's players kept from its end on: one leaving is taken out of the synced state)
    const p = party()
    if (p && isEnd(p.phase)) {
      if (keptRun !== p.runId) {
        keptRun = p.runId
        kept.clear()
      }
      for (const m of partyMembers()) kept.set(m.address, { name: m.name, damage: m.damage })
    }
    const want = wanted()
    panelIn.step(want === 'panel', dt)
    pillIn.step(want === 'pill', dt)
  })
  // taken back to the lobby a moment before the server ends the round (not seeing the arena put back together)
  engine.addSystem(function endPanelSystem() {
    const p = party()
    if (!p || !isEnd(p.phase) || currentPlace() !== 'arena' || leftRun === p.runId) return
    if (serverNow() < backAt(p.phase, p.phaseStartedAt)) return
    leftRun = p.runId
    leaveArena()
  })
}
