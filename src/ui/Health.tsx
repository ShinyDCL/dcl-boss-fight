/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The local player's health during the fight: a bar just over the skill slots, a sticker in thick navy ink like the
// rest of the HUD, its pink emptying to the left with what is left on it ("75 / 100"; sliding up with the slots:
// src/ui/SkillBar.tsx); what a hit took ("-25") popping up over it; and, knocked out, a white panel in the middle of
// the screen counting down until they are back in. Filled in by src/client/player/health.ts (the slide:
// src/ui/hud/fightHud.ts).

export interface State {
  hidden: boolean
  bottom: number
  fillPx: number
  hpText: string
  outHidden: boolean
  outText: string
  lostBottom: number
  lostColor: { r: number; g: number; b: number; a: number }
  lostText: string
}

export const state: State = {
  hidden: true,
  bottom: 146,
  fillPx: 252,
  hpText: '100 / 100',
  outHidden: true,
  outText: 'Back in 8',
  lostBottom: 190,
  lostColor: { r: 1, g: 0.23, b: 0.42, a: 0 },
  lostText: '-25'
}

export function Health() {
  const bar = useInteraction(
    {
      base: {
        uiTransform: {
          width: 260,
          height: 34,
          borderRadius: 17,
          borderWidth: 3,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
          overflow: 'hidden'
        },
        uiBackground: { color: { r: 1, g: 0.94, b: 0.97, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  const out = useInteraction(
    {
      base: {
        uiTransform: {
          width: 460,
          height: 130,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 22,
          borderWidth: 3,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }
        },
        uiBackground: { color: { r: 1, g: 0.94, b: 0.97, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.outHidden === true
  )
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { top: 420 }, width: '100%', height: 130, justifyContent: 'center' }}
      >
        <UiEntity {...out}>
          <Label
            uiTransform={{ width: 440, height: 56 }}
            value="<b>KNOCKED OUT</b>"
            fontSize={38}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ r: 1, g: 0.42, b: 0.74, a: 1 }}
          />
          <Label
            uiTransform={{ width: 440, height: 40 }}
            value={`${state.outText}`}
            fontSize={24}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
          />
        </UiEntity>
      </UiEntity>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: state.lostBottom }, width: '100%', height: 60, justifyContent: 'center', pointerFilter: 'none' }}
      >
        <Label
          uiTransform={{ width: 160, height: 60 }}
          value={`<b>${state.lostText}</b>`}
          fontSize={52}
          textAlign="middle-center"
          textWrap="nowrap"
          color={state.lostColor}
        />
      </UiEntity>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: state.bottom }, width: '100%', height: 34, justifyContent: 'center' }}
      >
        <UiEntity {...bar}>
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: state.fillPx, height: '100%' }}
            uiBackground={{ color: { r: 1, g: 0.42, b: 0.74, a: 1 } }}
          />
          <Label
            uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}
            value={`<b>${state.hpText}</b>`}
            fontSize={18}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
          />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
