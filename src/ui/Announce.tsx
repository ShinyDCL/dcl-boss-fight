/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// A line across the middle of the screen when something happens in the fight (a new phase, the shield, the end),
// with a smaller line under it. Shown and hidden by src/client/fightHud.ts (it colours it by the moment's tone).

export interface State {
  hidden: boolean
  text: string
  sub: string
  color: { r: number; g: number; b: number; a: number }
}

export const state: State = {
  hidden: true,
  text: 'MEGAPAW WAKES UP',
  sub: 'Take it down before time runs out',
  color: { r: 1, g: 0.55, b: 0.85, a: 1 }
}

export function Announce() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 900,
          height: 120,
          margin: { top: 240 },
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center'
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        width: '100%',
        height: '100%',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start'
      }}
    >
      <UiEntity {...panel}>
        <Label
          uiTransform={{ width: 900, height: 70 }}
          value={`<b>${state.text}</b>`}
          fontSize={52}
          textAlign="middle-center"
          textWrap="nowrap"
          color={state.color}
        />
        <Label
          uiTransform={{ width: 900, height: 40 }}
          value={`${state.sub}`}
          fontSize={24}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 1, g: 1, b: 1, a: 1 }}
        />
      </UiEntity>
    </UiEntity>
  )
}
