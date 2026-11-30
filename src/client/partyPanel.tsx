/** @jsx ReactEcs.createElement */
import { engine } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'

import { HP } from '../shared/attacks'
import { Member } from '../shared/schemas'
import { hudSlide } from './fightHud'
import { leaveArena } from './places'
import { local, serverNow, shownRaid } from './state'

/**
 * The party panel on the right of the screen during the fight, a very light pink sticker in navy ink like the rest of the
 * HUD: "PARTY" and how many, a line under it, then a row per player (the most damage first; you in pink): their name, their health (a
 * little bar; OUT while they sit one out) and the damage they have done; above it, in the top right corner left of the
 * help button (src/ui/Help.tsx), a LEAVE button (click it, then again to be sure) that takes you out of the party and
 * back to the lobby. Both slide in from the right with the boss's panel (src/client/fightHud.ts hudSlide).
 *
 * Coded UI, not the Creator Hub's editable kind (src/ui/): its rows are the players, as many as there are, so it is
 * mounted on its own (ReactEcsRenderer.addUiRenderer) rather than through src/ui/index.tsx.
 */

const INK = Color4.create(0.14, 0.08, 0.32, 1)
const PINK = Color4.create(1, 0.42, 0.74, 1)
const WHITE = Color4.White()
const DIM = Color4.create(0.42, 0.36, 0.6, 1)
/** the panel's very light pink */
const LIGHT = Color4.create(1, 0.94, 0.97, 1)
/** the line under the title */
const LINE = Color4.create(0.97, 0.8, 0.9, 1)
/** a row's health bar: its size, and its inside full (UI px) */
const BAR = { w: 64, h: 14, inside: 60 }
/** the panel's width, where it sits (UI px from the right, from the top), the most rows */
const W = 330
const RIGHT = 24
const TOP = 88
/** the LEAVE button: where it sits (UI px from the right and the top: left of the help button), its height */
const LEAVE = { right: 88, top: 24, h: 48 }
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

/** A player's health, a little bar in navy ink, its pink emptying to the left. */
function HpBar(props: { hp: number }) {
  return (
    <UiEntity
      uiTransform={{ width: BAR.w, height: BAR.h, borderRadius: BAR.h / 2, borderWidth: 2, borderColor: INK, overflow: 'hidden' }}
      uiBackground={{ color: LIGHT }}
    >
      <UiEntity
        uiTransform={{ width: Math.round((BAR.inside * props.hp) / HP.max), height: '100%' }}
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
        fontSize={17}
        color={props.me ? PINK : INK}
        textAlign="middle-left"
        textWrap="nowrap"
        uiTransform={{ width: 150, height: 30 }}
      />
      <UiEntity uiTransform={{ width: 74, height: 26, flexDirection: 'row', alignItems: 'center' }}>
        {props.out ? (
          <UiEntity uiTransform={{ width: 52, height: 22, borderRadius: 11, justifyContent: 'center' }} uiBackground={{ color: DIM }}>
            <Label value="<b>OUT</b>" fontSize={13} color={WHITE} uiTransform={{ width: 52, height: 22 }} />
          </UiEntity>
        ) : (
          <HpBar hp={props.hp} />
        )}
      </UiEntity>
      <Label
        value={String(props.damage)}
        fontSize={15}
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
  const list: { name: string; me: boolean; hp: number; out: boolean; damage: number }[] = []
  const r = shownRaid()
  for (const [, m] of engine.getEntitiesWith(Member)) {
    if (m.raid !== r) continue
    list.push({
      name: m.name,
      me: m.address === local.address,
      hp: Math.max(0, Math.min(HP.max, m.hp)),
      out: m.outUntil > now,
      damage: m.damage
    })
  }
  list.sort((a, b) => b.damage - a.damage)
  const rows = list.slice(0, ROWS)
  const sure = Date.now() < sureUntil
  // (off the screen to the right when put away)
  const away = (1 - k) * (W + LEAVE.right + 20)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      <UiEntity
        uiTransform={{
          positionType: 'absolute',
          position: { right: Math.round(LEAVE.right - away), top: LEAVE.top },
          width: sure ? 220 : 150,
          height: LEAVE.h,
          borderRadius: LEAVE.h / 2,
          borderWidth: 3,
          borderColor: INK,
          justifyContent: 'center',
          alignItems: 'center'
        }}
        uiBackground={{ color: sure ? PINK : LIGHT }}
        onMouseDown={onLeave}
      >
        <Label
          value={sure ? '<b>SURE? CLICK AGAIN</b>' : '<b>LEAVE</b>'}
          fontSize={sure ? 17 : 20}
          color={sure ? WHITE : INK}
          uiTransform={{ width: 210, height: 40 }}
        />
      </UiEntity>
      <UiEntity
        uiTransform={{
          positionType: 'absolute',
          position: { right: Math.round(RIGHT - away), top: TOP },
          width: W,
          height: 60 + rows.length * ROW_H,
          flexDirection: 'column',
          alignItems: 'center',
          padding: { top: 8 },
          borderRadius: 20,
          borderWidth: 3,
          borderColor: INK
        }}
        uiBackground={{ color: LIGHT }}
      >
        <UiEntity uiTransform={{ width: W - 32, height: 32, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label value="<b>PARTY</b>" fontSize={20} color={PINK} textAlign="middle-left" uiTransform={{ width: 150, height: 30 }} />
          <Label value={'<b>' + list.length + '</b>'} fontSize={18} color={INK} textAlign="middle-right" uiTransform={{ width: 60, height: 30 }} />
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
