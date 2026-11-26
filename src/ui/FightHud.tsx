/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The fight's HUD at the top of the screen: the boss's name, its health bar (pink, lilac while shielded), the phase
// and the time left; under it, a hint while the cursor is not locked to the view. Filled in by src/client/fightHud.ts.

export interface State {
  hidden: boolean
  fillPx: number
  fillColor: { r: number; g: number; b: number; a: number }
  phase: string
  timeLeft: string
  hintHidden: boolean
}

export const state: State = {
  hidden: true,
  fillPx: 600,
  fillColor: { r: 1, g: 0.42, b: 0.74, a: 1 },
  phase: 'PHASE 1',
  timeLeft: '4:00',
  hintHidden: true
}

export function FightHud() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 660,
          height: 116,
          margin: { top: 28 },
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 22,
          borderWidth: 3,
          borderColor: { r: 1, g: 0.45, b: 0.78, a: 1 }
        },
        uiBackground: { color: { r: 0.16, g: 0.08, b: 0.26, a: 0.85 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  const hint = useInteraction(
    {
      base: {
        uiTransform: {
          width: 520,
          height: 40,
          margin: { top: 10 },
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 14
        },
        uiBackground: { color: { r: 0.16, g: 0.08, b: 0.26, a: 0.75 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hintHidden === true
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
        <UiEntity uiTransform={{ width: 600, height: 34, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label
            uiTransform={{ width: 300, height: 34 }}
            value="<b>MEGAPAW</b>"
            fontSize={24}
            textAlign="middle-left"
            textWrap="nowrap"
            color={{ r: 1, g: 1, b: 1, a: 1 }}
          />
          <Label
            uiTransform={{ width: 300, height: 34 }}
            value={`${state.phase}`}
            fontSize={18}
            textAlign="middle-right"
            textWrap="nowrap"
            color={{ r: 1, g: 0.8, b: 0.93, a: 1 }}
          />
        </UiEntity>
        <UiEntity
          uiTransform={{ width: 600, height: 22, margin: { top: 6 }, borderRadius: 11, overflow: 'hidden' }}
          uiBackground={{ color: { r: 0.3, g: 0.2, b: 0.4, a: 1 } }}
        >
          <UiEntity uiTransform={{ width: state.fillPx, height: 22, borderRadius: 11 }} uiBackground={{ color: state.fillColor }} />
        </UiEntity>
        <Label
          uiTransform={{ width: 600, height: 30, margin: { top: 4 } }}
          value={`${state.timeLeft}`}
          fontSize={18}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 1, g: 0.92, b: 0.6, a: 1 }}
        />
      </UiEntity>
      <UiEntity {...hint}>
        <Label
          uiTransform={{ width: 500, height: 40 }}
          value="Click to lock your aim, then hold to shoot"
          fontSize={18}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 1, g: 1, b: 1, a: 1 }}
        />
      </UiEntity>
    </UiEntity>
  )
}
