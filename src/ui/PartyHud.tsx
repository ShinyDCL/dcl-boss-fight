/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The party's countdown, shown at the top of the screen while the local player waits on the launch pad: one white
// panel in thick navy ink (like the boss's panel in the fight), "GAME STARTS IN" across its top, right under it the
// seconds big in a pink slot (each new second pops in large and settles), and right under that how many joined. It
// slides down into place when it opens. Filled in by src/client/partyHud.ts (the driver: the slide, the pop, the
// text).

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
          width: 280,
          height: 206,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start',
          padding: { top: 10 },
          borderRadius: 24,
          borderWidth: 6,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }
        },
        uiBackground: { color: { r: 1, g: 1, b: 1, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: 206, justifyContent: 'center' }}
    >
      <UiEntity {...panel}>
        <Label
          uiTransform={{ width: 260, height: 32 }}
          value="<b>GAME STARTS IN</b>"
          fontSize={24}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
        />
        <UiEntity
          uiTransform={{
            width: 108,
            height: 108,
            margin: { top: 4 },
            borderRadius: 20,
            borderWidth: 5,
            borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
            justifyContent: 'center',
            alignItems: 'center'
          }}
          uiBackground={{ color: { r: 1, g: 0.9, b: 0.96, a: 1 } }}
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
        <Label
          uiTransform={{ width: 260, height: 30, margin: { top: 4 } }}
          value={`${state.players}`}
          fontSize={18}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
        />
      </UiEntity>
    </UiEntity>
  )
}
