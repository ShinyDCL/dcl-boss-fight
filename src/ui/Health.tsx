/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { DEVICE } from './device'
import { ACCENT, DANGER, EDGE, FONT, OUTLINE, PANEL, PINK, ROUND, TEXT, TRACK } from './palette'

// The local player's health during the fight: a bar just over the skill slots, its pink emptying to the left with what
// is left on it ("75 / 100"; sliding up with the slots: src/ui/SkillBar.tsx); what a hit took ("-25") popping up over
// it; and, knocked out, a panel in the middle of the screen counting down until they are back in. Filled in by
// src/client/player/health.ts (the slide: src/ui/drivers/fightHud.ts).

export const state = {
  hidden: true,
  bottom: 146,
  fill: '100%' as `${number}%`,
  hpText: '',
  outHidden: true,
  outText: '',
  lostBottom: 190,
  lostColor: { ...DANGER, a: 0 },
  lostText: ''
}

export function Health() {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      {state.outHidden ? null : (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: DEVICE().fight.outTop }, width: '100%', height: 130, justifyContent: 'center' }}>
          <UiEntity
            uiTransform={{ width: 460, height: 130, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE }}
            uiBackground={{ color: PANEL }}
          >
            <Label
              uiTransform={{ width: 440, height: 56 }}
              value="<b>KNOCKED OUT</b>"
              fontSize={FONT.big}
              textAlign="middle-center"
              textWrap="nowrap"
              color={ACCENT}
            />
            <Label
              uiTransform={{ width: 440, height: 40 }}
              value={state.outText}
              fontSize={FONT.title}
              textAlign="middle-center"
              textWrap="nowrap"
              color={TEXT}
            />
          </UiEntity>
        </UiEntity>
      )}
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: state.lostBottom }, width: '100%', height: 60, justifyContent: 'center' }}
      >
        <Label
          uiTransform={{ width: 160, height: 60 }}
          value={`<b>${state.lostText}</b>`}
          fontSize={FONT.hit}
          textAlign="middle-center"
          textWrap="nowrap"
          color={state.lostColor}
        />
      </UiEntity>
      {state.hidden ? null : (
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { bottom: state.bottom }, width: '100%', height: 34, justifyContent: 'center' }}
        >
          <UiEntity uiTransform={{ width: 260, height: 34, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, overflow: 'hidden' }} uiBackground={{ color: TRACK }}>
            <UiEntity
              uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: state.fill, height: '100%' }}
              uiBackground={{ color: PINK }}
            />
            <Label
              uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}
              value={`<b>${state.hpText}</b>`}
              fontSize={FONT.body}
              textAlign="middle-center"
              textWrap="nowrap"
              color={TEXT}
            />
          </UiEntity>
        </UiEntity>
      )}
    </UiEntity>
  )
}
