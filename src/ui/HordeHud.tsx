/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// What the players must take out before the boss can be hurt, while there is any: the three hearts of its shield, or
// its horde of evil keycaps. A white sticker in thick navy ink that slides down out from under the boss's panel
// (src/ui/FightHud.tsx: drawn after this, so on top of it): what it is (in its colour) and how many are down of how
// many, over a bar of what is left (the hearts' health, the keycaps still up) in that colour, shrinking as they go
// down. Slid and filled in by src/ui/hud/fightHud.ts.

export interface State {
  hidden: boolean
  top: number
  title: string
  color: { r: number; g: number; b: number; a: number }
  count: string
  leftPx: number
}

export const state: State = {
  hidden: true,
  top: 136,
  title: 'THE HORDE',
  color: { r: 1, g: 0.23, b: 0.42, a: 1 },
  count: '0 / 16 DESTROYED',
  leftPx: 330
}

export function HordeHud() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 368,
          height: 61,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 16,
          borderWidth: 3,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }
        },
        uiBackground: { color: { r: 1, g: 0.94, b: 0.97, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: 61, justifyContent: 'center' }}
    >
      <UiEntity {...panel}>
        <UiEntity uiTransform={{ width: 336, height: 22, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label
            uiTransform={{ width: 150, height: 22 }}
            value={`<b>${state.title}</b>`}
            fontSize={18}
            textAlign="middle-left"
            textWrap="nowrap"
            color={state.color}
          />
          <Label
            uiTransform={{ width: 186, height: 22 }}
            value={`<b>${state.count}</b>`}
            fontSize={16}
            textAlign="middle-right"
            textWrap="nowrap"
            color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
          />
        </UiEntity>
        <UiEntity
          uiTransform={{
            width: 336,
            height: 18,
            margin: { top: 5 },
            borderRadius: 9,
            borderWidth: 3,
            borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
            overflow: 'hidden'
          }}
          uiBackground={{ color: { r: 1, g: 0.94, b: 0.97, a: 1 } }}
        >
          <UiEntity uiTransform={{ width: state.leftPx, height: '100%' }} uiBackground={{ color: state.color }} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
