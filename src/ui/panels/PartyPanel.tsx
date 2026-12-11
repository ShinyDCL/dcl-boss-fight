/** @jsx ReactEcs.createElement */
import { engine } from '@dcl/sdk/ecs'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'

import { HP } from '../../shared/attacks'
import { hudSlide } from '../drivers/fightHud'
import { leaveArena } from '../../client/world/places'
import { local, partyMembers, serverNow } from '../../client/sync'
import { ACCENT, DIM, EDGE, FONT, LINE, OUTLINE, PANEL, PINK, ROUND, TEXT, TRACK, WHITE, fillOf } from '../palette'
import { DEVICE } from '../device'

/**
 * The party panel on the right of the screen during the fight, in the look of the rest of the HUD (../palette.ts):
 * "PARTY" and how many, a line under it, then a row per player (the most damage first; you in pink): their name, their
 * health (a little bar; OUT while they sit one out) and the damage they have done; above it, in the top right corner left of the
 * help button (src/ui/Help.tsx), a LEAVE button (click it, then again to be sure) that takes you out of the party and
 * back to the lobby. Both slide in from the right with the boss's panel (src/ui/drivers/fightHud.ts hudSlide).
 *
 * Its rows are the players, as many as there are: it is mounted on its own (ReactEcsRenderer.addUiRenderer), drawing
 * straight from the synced state, rather than through src/ui/index.tsx.
 */

/** a row's health bar's size (UI px) */
const BAR = { w: 64, h: 14 }
/** the panel's width, the most rows (where it and the LEAVE button sit, and LEAVE's height: src/ui/device.ts party) */
const W = 330
const ROWS = 8
/** each player's row's height */
const ROW_H = 34
/** a second click on LEAVE within this long leaves (ms) */
const SURE_MS = 3000

let sureUntil = 0

function onLeave() {
  const now = Date.now()
  if (now < sureUntil) {
    sureUntil = 0
    leaveArena()
  } else sureUntil = now + SURE_MS
}

/** A player's health, a little bar, its fill emptying to the left. */
function HpBar(props: { hp: number }) {
  return (
    <UiEntity
      uiTransform={{ width: BAR.w, height: BAR.h, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, overflow: 'hidden' }}
      uiBackground={{ color: TRACK }}
    >
      <UiEntity
        uiTransform={{ width: fillOf(props.hp / HP.max), height: '100%' }}
        uiBackground={{ color: PINK }}
      />
    </UiEntity>
  )
}

function Row(props: { name: string; me: boolean; hp: number; out: boolean; damage: number; key?: string }) {
  const name = props.name.length > 14 ? props.name.slice(0, 13) + '.' : props.name
  return (
    <UiEntity uiTransform={{ width: W - 32, height: ROW_H, flexDirection: 'row', alignItems: 'center' }}>
      <Label
        value={props.me ? '<b>' + name + '</b>' : name}
        fontSize={FONT.body}
        color={props.me ? ACCENT : TEXT}
        textAlign="middle-left"
        textWrap="nowrap"
        uiTransform={{ width: 150, height: 30 }}
      />
      <UiEntity uiTransform={{ width: 74, height: 26, flexDirection: 'row', alignItems: 'center' }}>
        {props.out ? (
          <UiEntity uiTransform={{ width: 52, height: 22, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE }} uiBackground={{ color: DIM }}>
            <Label value="<b>OUT</b>" fontSize={FONT.tag} textAlign="middle-center" color={{ ...PANEL, a: 1 }} uiTransform={{ width: '100%', height: '100%' }} />
          </UiEntity>
        ) : (
          <HpBar hp={props.hp} />
        )}
      </UiEntity>
      <Label
        value={String(props.damage)}
        fontSize={FONT.small}
        color={DIM}
        textAlign="middle-right"
        textWrap="nowrap"
        uiTransform={{ width: W - 32 - 150 - 74, height: 30 }}
      />
    </UiEntity>
  )
}

function PartyPanel() {
  const k = hudSlide()
  if (k <= 0) return null
  const now = serverNow()
  const list = partyMembers()
    .map((m) => ({
      name: m.name,
      me: m.address === local.address,
      hp: Math.max(0, Math.min(HP.max, m.hp)),
      out: m.outUntil > now,
      damage: m.damage
    }))
    .sort((a, b) => b.damage - a.damage)
  const rows = list.slice(0, ROWS)
  const sure = Date.now() < sureUntil
  const at = DEVICE().party
  // (off the screen to the right when put away)
  const away = (1 - k) * (W + at.leaveRight + 20)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      <UiEntity
        uiTransform={{
          positionType: 'absolute',
          position: { right: Math.round(at.leaveRight - away), top: at.leaveTop },
          width: sure ? 220 : 150,
          height: at.leaveHeight,
          borderRadius: ROUND,
          borderWidth: EDGE,
          borderColor: OUTLINE,
          justifyContent: 'center',
          alignItems: 'center'
        }}
        uiBackground={{ color: sure ? PINK : PANEL }}
        onMouseDown={onLeave}
      >
        <Label
          value={sure ? '<b>SURE? CLICK AGAIN</b>' : '<b>LEAVE</b>'}
          fontSize={sure ? FONT.body : FONT.heading}
          textAlign="middle-center"
          color={sure ? WHITE : TEXT}
          uiTransform={{ width: '100%', height: 40 }}
        />
      </UiEntity>
      <UiEntity
        uiTransform={{
          positionType: 'absolute',
          position: { right: Math.round(at.right - away), top: at.top },
          width: W,
          height: 60 + rows.length * ROW_H,
          flexDirection: 'column',
          alignItems: 'center',
          padding: { top: 8 },
          borderRadius: ROUND,
          borderWidth: EDGE,
          borderColor: OUTLINE
        }}
        uiBackground={{ color: PANEL }}
      >
        <UiEntity uiTransform={{ width: W - 32, height: 32, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label value="<b>PARTY</b>" fontSize={FONT.heading} color={ACCENT} textAlign="middle-left" uiTransform={{ width: 150, height: 30 }} />
          <Label value={'<b>' + list.length + '</b>'} fontSize={FONT.body} color={TEXT} textAlign="middle-right" uiTransform={{ width: 60, height: 30 }} />
        </UiEntity>
        <UiEntity uiTransform={{ width: W - 32, height: 2, margin: { top: 4, bottom: 2 } }} uiBackground={{ color: LINE }} />
        {rows.map((r, i) => (
          <Row key={'r' + i} {...r} />
        ))}
      </UiEntity>
    </UiEntity>
  )
}

export function setupPartyPanel() {
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), () => <PartyPanel />)
}
