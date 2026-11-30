/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

// Washes over the whole screen: while the local player is knocked out, a grey veil with a darker grey frame (they
// wait on the respawn cloud, unable to move); and a frame round the screen's edge in the danger red each time they are
// hurt, fading out (a frame, so the middle stays clear). Coloured and faded by src/client/player/health.ts. Nothing here
// catches the pointer.

export interface State {
  grey: { r: number; g: number; b: number; a: number }
  greyFrame: { r: number; g: number; b: number; a: number }
  hurt: { r: number; g: number; b: number; a: number }
}

export const state: State = {
  grey: { r: 0.32, g: 0.3, b: 0.36, a: 0 },
  greyFrame: { r: 0.2, g: 0.18, b: 0.24, a: 0 },
  hurt: { r: 1, g: 0.23, b: 0.42, a: 0 }
}

export function Screen() {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}
        uiBackground={{ color: state.grey }}
      />
      <UiEntity
        uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}
        uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/scene/models/textures/ui_vignette.png' }, color: state.greyFrame }}
      />
      <UiEntity
        uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}
        uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/scene/models/textures/ui_vignette.png' }, color: state.hurt }}
      />
    </UiEntity>
  )
}
