/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { DEVICE } from './device'
import { DARK, EDGE, FONT, NOW, OUTLINE, PANEL, PINK, PIP_TODO, ROUND, TEXT, TRACK } from './palette'

// The fight's HUD at the top of the screen: the boss's name, the time the fight has taken (in the middle), its three
// phases as numbered pips (done pink, now lemon, still to come white), and its health bar (pink, lilac while shielded
// or immune) split into the three phases' sections (it goes into phase 2 at the first line, phase 3 at the second). It slides down into place as the fight starts (with
// the skill slots coming up: src/ui/SkillBar.tsx) and back up after. Filled in by src/ui/drivers/fightHud.ts (the slide,
// the fill, the time, the pips).

/** the health bar's width, its phase lines' (as thick as the outline: UI px), and where they are: at a third and two
 * thirds of its inside (the boss goes into phase 2 at two thirds of its health, phase 3 at a third) */
const BAR_W = 510
const LINE_W = EDGE
const LINES = [1, 2].map((n) => Math.round(((BAR_W - 2 * EDGE) * n) / 3 - LINE_W / 2))
/** the time's width (in the middle of the top row, over the name's and the pips' room) */
const TIME_W = 110

export const state = {
  hidden: true,
  top: 24,
  /** the health bar's fill (src/ui/palette.ts fillOf) */
  fill: '100%' as `${number}%`,
  fillColor: PINK,
  /** the time the fight has taken (m:ss) */
  time: '0:00',
  pips: [NOW, PIP_TODO, PIP_TODO]
}

export function FightHud() {
  if (state.hidden) return null
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: 84, justifyContent: 'center' }}
    >
      <UiEntity
        uiTransform={{ width: 544, height: 84, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE }}
        uiBackground={{ color: PANEL }}
      >
        <UiEntity uiTransform={{ width: BAR_W, height: 29, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label
            uiTransform={{ width: 240, height: 29 }}
            value="<b>MEGAPAW</b>"
            fontSize={FONT.title}
            textAlign="middle-left"
            textWrap="nowrap"
            color={TEXT}
          />
          <Label
            uiTransform={{ positionType: 'absolute', position: { left: (BAR_W - TIME_W) / 2, top: 0 }, width: TIME_W, height: 29 }}
            value={`<b>${state.time}</b>`}
            fontSize={FONT.title}
            textAlign="middle-center"
            textWrap="nowrap"
            color={TEXT}
          />
          <UiEntity uiTransform={{ width: 128, height: 26, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
            {state.pips.map((color, i) => (
              <UiEntity
                key={'pip' + i}
                uiTransform={{ width: 36, height: 24, margin: { left: 5 }, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, justifyContent: 'center', alignItems: 'center' }}
                uiBackground={{ color }}
              >
                <Label uiTransform={{ width: '100%', height: DEVICE().fight.pipNumber }} textAlign="middle-center" value={`<b>${i + 1}</b>`} fontSize={FONT.small} color={DARK} />
              </UiEntity>
            ))}
          </UiEntity>
        </UiEntity>
        <UiEntity
          uiTransform={{ width: BAR_W, height: 27, margin: { top: 6 }, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, overflow: 'hidden' }}
          uiBackground={{ color: TRACK }}
        >
          <UiEntity uiTransform={{ width: state.fill, height: '100%' }} uiBackground={{ color: state.fillColor }} />
          {LINES.map((left) => (
            <UiEntity
              key={'line' + left}
              uiTransform={{ positionType: 'absolute', position: { left, top: 0 }, width: LINE_W, height: '100%' }}
              uiBackground={{ color: DARK }}
            />
          ))}
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
