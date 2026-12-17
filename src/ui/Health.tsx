/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { DEVICE } from './device'
import { ACCENT, DANGER, EDGE, FONT, OUTLINE, PANEL, PINK, ROUND, TEXT, TEXT_SHADOW, TRACK } from './palette'

// The local player's health during the fight: a bar just over the skill slots, its pink emptying to the left with what
// is left on it ("75 / 100"; sliding up with the slots: src/ui/SkillBar.tsx); what a hit took ("-25") popping up over
// it, over a solid shadow like what the player's own hits did (src/ui/DamageHud.tsx); and, knocked out, a panel in the middle of the screen counting down until they are back in (fading in rising
// the last few px into place, and out sinking back: src/ui/motion.ts). Filled in by src/client/player/health.ts (the
// slide: src/ui/drivers/fightHud.ts).

export const state = {
  hidden: true,
  bottom: 146,
  fill: '100%' as `${number}%`,
  hpText: '',
  /** KNOCKED OUT: hidden, how far faded in, how far under its place (UI px) */
  outHidden: true,
  outOpacity: 0,
  outShift: 0,
  outText: '',
  lostBottom: 190,
  lostColor: { ...DANGER, a: 0 },
  lostText: ''
}

export function Health() {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      {state.outHidden ? null : (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: DEVICE().fight.outTop + state.outShift }, width: '100%', height: 130, justifyContent: 'center' }}>
          <UiEntity
            uiTransform={{
              width: 460, height: 130, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: state.outOpacity,
              borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE
            }}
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
        <UiEntity uiTransform={{ width: 160, height: 60 }}>
          <Label
            uiTransform={{ positionType: 'absolute', position: TEXT_SHADOW, width: 160, height: 60 }}
            value={`<b>${state.lostText}</b>`}
            fontSize={FONT.big}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ ...OUTLINE, a: state.lostColor.a * state.lostColor.a * state.lostColor.a }}
          />
          <Label
            uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: 160, height: 60 }}
            value={`<b>${state.lostText}</b>`}
            fontSize={FONT.big}
            textAlign="middle-center"
            textWrap="nowrap"
            color={state.lostColor}
          />
        </UiEntity>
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
