/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The party's countdown, shown at the top of the screen while the local player waits on the launch pad.
// Filled in by src/client/partyHud.ts (the driver): it formats the text and opens and closes the panel.

export interface State {
  hidden: boolean
  seconds: string
  players: string
}

export const state: State = {
  hidden: true,
  seconds: '12',
  players: '1 player joined'
}

export function PartyHud() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 420,
          height: 120,
          margin: { top: 40 },
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 24,
          borderWidth: 3,
          borderColor: { r: 1, g: 0.45, b: 0.78, a: 1 }
        },
        uiBackground: { color: { r: 0.16, g: 0.08, b: 0.26, a: 0.88 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'flex-start' }}
    >
      <UiEntity {...panel}>
        <Label
          uiTransform={{ width: 400, height: 54 }}
          value={`Game starts in <b>${state.seconds}</b>`}
          fontSize={36}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 1, g: 1, b: 1, a: 1 }}
        />
        <Label
          uiTransform={{ width: 400, height: 34 }}
          value={`${state.players}`}
          fontSize={22}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 1, g: 0.8, b: 0.93, a: 1 }}
        />
      </UiEntity>
    </UiEntity>
  )
}
