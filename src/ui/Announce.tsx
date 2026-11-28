/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// A line when something happens in the fight (a new phase, the shield, the end), on a candy sticker in thick navy ink
// that slides down out from under the boss's panel (src/ui/FightHud.tsx: drawn after this, so on top of it), stays a
// few seconds and slides back in; a smaller line under it when there is one. Shown, slid and coloured by the moment's
// tone by src/client/fightHud.ts.

export interface State {
  hidden: boolean
  top: number
  height: number
  text: string
  sub: string
  bg: { r: number; g: number; b: number; a: number }
  color: { r: number; g: number; b: number; a: number }
}

export const state: State = {
  hidden: true,
  top: 140,
  height: 96,
  text: 'DEFEAT MEGAPAW!',
  sub: '',
  bg: { r: 1, g: 0.42, b: 0.74, a: 1 },
  color: { r: 1, g: 1, b: 1, a: 1 }
}

export function Announce() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 620,
          height: state.height,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 22,
          borderWidth: 5,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }
        },
        uiBackground: { color: state.bg }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { top: state.top },
        width: '100%',
        height: state.height,
        justifyContent: 'center'
      }}
    >
      <UiEntity {...panel}>
        <Label
          uiTransform={{ width: 600, height: 54 }}
          value={`<b>${state.text}</b>`}
          fontSize={44}
          textAlign="middle-center"
          textWrap="nowrap"
          color={state.color}
        />
        <Label
          uiTransform={{ width: 600, height: 30 }}
          value={`${state.sub}`}
          fontSize={22}
          textAlign="middle-center"
          textWrap="nowrap"
          color={state.color}
        />
      </UiEntity>
    </UiEntity>
  )
}
