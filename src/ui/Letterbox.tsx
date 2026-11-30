/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

// Black cinema bars at the top and bottom of the screen while the drop's cinematic plays: src/client/player/drop.ts slides
// them in and out (their height). They take no clicks (no listeners).

export interface State {
  barHeight: number
}

export const state: State = {
  barHeight: 0
}

export function Letterbox() {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: state.barHeight }}
        uiBackground={{ color: { r: 0, g: 0, b: 0, a: 1 } }}
      />
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 }, width: '100%', height: state.barHeight }}
        uiBackground={{ color: { r: 0, g: 0, b: 0, a: 1 } }}
      />
    </UiEntity>
  )
}
