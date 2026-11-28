/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The party's countdown, shown at the top of the screen while the local player waits on the launch pad, built like the
// skill slots (src/ui/SkillBar.tsx): a navy badge "GAME STARTS IN" in lemon, under it a white slot in thick navy ink
// with the seconds big in its middle (each new second pops in large and settles), and a navy pill with how many
// joined. It slides down into place when it opens. Filled in by src/client/partyHud.ts (the driver: the slide, the
// pop, the text).

export interface State {
  hidden: boolean
  top: number
  seconds: string
  size: number
  players: string
}

export const state: State = {
  hidden: true,
  top: 30,
  seconds: '10',
  size: 64,
  players: '1 player joined'
}

export function PartyHud() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 320,
          height: 200,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start'
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: 200, justifyContent: 'center' }}
    >
      <UiEntity {...panel}>
        <UiEntity
          uiTransform={{ width: 260, height: 40, borderRadius: 14, justifyContent: 'center', alignItems: 'center' }}
          uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
        >
          <Label
            uiTransform={{ width: 250, height: 36 }}
            value="<b>GAME STARTS IN</b>"
            fontSize={22}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ r: 1, g: 0.84, b: 0.3, a: 1 }}
          />
        </UiEntity>
        <UiEntity
          uiTransform={{
            width: 112,
            height: 112,
            margin: { top: 8 },
            borderRadius: 20,
            borderWidth: 6,
            borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
            justifyContent: 'center',
            alignItems: 'center'
          }}
          uiBackground={{ color: { r: 1, g: 1, b: 1, a: 1 } }}
        >
          <Label
            uiTransform={{ width: 100, height: 100 }}
            value={`<b>${state.seconds}</b>`}
            fontSize={state.size}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ r: 1, g: 0.3, b: 0.66, a: 1 }}
          />
        </UiEntity>
        <UiEntity
          uiTransform={{ width: 220, height: 30, margin: { top: 8 }, borderRadius: 15, justifyContent: 'center', alignItems: 'center' }}
          uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
        >
          <Label
            uiTransform={{ width: 210, height: 28 }}
            value={`${state.players}`}
            fontSize={17}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ r: 1, g: 1, b: 1, a: 1 }}
          />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
