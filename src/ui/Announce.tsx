/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { EDGE, FONT, OUTLINE, PINK, ROUND, WHITE } from './palette'

// A line when something happens in the fight (a new phase, the shield, the end), on a sticker under the boss's panel
// (src/ui/FightHud.tsx), fading in, staying a few seconds and fading out; a smaller line under it when there is one.
// Shown, placed, faded and coloured by the moment's tone by src/ui/drivers/fightHud.ts.

export const state = {
  hidden: true,
  top: 140,
  height: 77,
  text: '',
  sub: '',
  bg: PINK,
  color: WHITE,
  opacity: 1
}

export function Announce() {
  if (state.hidden) return null
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: state.height, justifyContent: 'center' }}
    >
      <UiEntity
        uiTransform={{
          width: 496,
          height: state.height,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: ROUND,
          borderWidth: EDGE,
          borderColor: OUTLINE,
          opacity: state.opacity
        }}
        uiBackground={{ color: state.bg }}
      >
        <Label
          uiTransform={{ width: 480, height: 43 }}
          value={`<b>${state.text}</b>`}
          fontSize={FONT.banner}
          textAlign="middle-center"
          textWrap="nowrap"
          color={state.color}
        />
        {state.sub ? (
          <Label
            uiTransform={{ width: 480, height: 24 }}
            value={state.sub}
            fontSize={FONT.body}
            textAlign="middle-center"
            textWrap="nowrap"
            color={state.color}
          />
        ) : null}
      </UiEntity>
    </UiEntity>
  )
}
