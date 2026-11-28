/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The horde's count while the boss's evil keycaps are out: a white sticker in thick navy ink that slides down out from
// under the boss's panel (src/ui/FightHud.tsx: drawn after this, so on top of it), "HORDE" and how many are down of
// how many, over a bar of the ones still up in the danger red, shrinking as they go down. Slid and filled in by
// src/client/fightHud.ts.

export interface State {
  hidden: boolean
  top: number
  count: string
  leftPx: number
}

export const state: State = {
  hidden: true,
  top: 136,
  count: '0 / 16 DOWN',
  leftPx: 412
}

export function HordeHud() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 460,
          height: 76,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 20,
          borderWidth: 5,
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
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: 76, justifyContent: 'center' }}
    >
      <UiEntity {...panel}>
        <UiEntity uiTransform={{ width: 420, height: 28, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label
            uiTransform={{ width: 200, height: 28 }}
            value="<b>THE HORDE</b>"
            fontSize={22}
            textAlign="middle-left"
            textWrap="nowrap"
            color={{ r: 1, g: 0.23, b: 0.42, a: 1 }}
          />
          <Label
            uiTransform={{ width: 220, height: 28 }}
            value={`<b>${state.count}</b>`}
            fontSize={20}
            textAlign="middle-right"
            textWrap="nowrap"
            color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
          />
        </UiEntity>
        <UiEntity
          uiTransform={{
            width: 420,
            height: 22,
            margin: { top: 6 },
            borderRadius: 11,
            borderWidth: 4,
            borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
            overflow: 'hidden'
          }}
          uiBackground={{ color: { r: 0.93, g: 0.9, b: 1, a: 1 } }}
        >
          <UiEntity uiTransform={{ width: state.leftPx, height: '100%' }} uiBackground={{ color: { r: 1, g: 0.23, b: 0.42, a: 1 } }} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
