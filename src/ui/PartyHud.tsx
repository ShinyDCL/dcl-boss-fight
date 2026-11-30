/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The party's countdown, shown at the top of the screen while the local player waits on the launch pad: one white
// panel in thick navy ink (like the boss's panel in the fight), "GAME STARTS IN" across its top, right under it the
// seconds big in a pink slot (each new second pops in large and settles), and right under that how many joined. It
// slides down into place when it opens. With every raid busy (`busy`) the same panel, wider and shorter, says so
// instead, no slot. Filled in by src/client/partyHud.ts (the driver: the slide, the pop, the text, the size).

export interface State {
  hidden: boolean
  top: number
  seconds: string
  size: number
  players: string
  title: string
  busy: boolean
  width: number
  height: number
  lineWidth: number
}

export const state: State = {
  hidden: true,
  top: 30,
  seconds: '10',
  size: 64,
  players: '1 player joined',
  title: 'GAME STARTS IN',
  busy: false,
  width: 480,
  height: 180,
  lineWidth: 460
}

export function PartyHud() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: state.width,
          height: state.height,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start',
          padding: { top: 10 },
          borderRadius: 24,
          borderWidth: 4,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }
        },
        uiBackground: { color: { r: 1, g: 0.94, b: 0.97, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  const slot = useInteraction(
    {
      base: {
        uiTransform: {
          width: 84,
          height: 84,
          margin: { top: 4 },
          borderRadius: 16,
          borderWidth: 3,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
          justifyContent: 'center',
          alignItems: 'center'
        },
        uiBackground: { color: { r: 1, g: 0.9, b: 0.96, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.busy === true
  )
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: 206, justifyContent: 'center' }}
    >
      <UiEntity {...panel}>
        <Label
          uiTransform={{ width: state.lineWidth, height: 32 }}
          value={`<b>${state.title}</b>`}
          fontSize={24}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
        />
        <UiEntity {...slot}>
          <Label
            uiTransform={{ width: 78, height: 78 }}
            value={`<b>${state.seconds}</b>`}
            fontSize={state.size}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ r: 1, g: 0.3, b: 0.66, a: 1 }}
          />
        </UiEntity>
        <Label
          uiTransform={{ width: state.lineWidth, height: 30, margin: { top: 4 } }}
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
