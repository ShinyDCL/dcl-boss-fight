/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

// The flash when the party leaves the lobby: a starburst growing out of the middle of the screen, over a full-screen
// colour (white-hot, then pink, fading out through lilac). src/client/player/drop.ts drives it: the burst's size and tint,
// the colour (each change a new colour object: the UI redraws only on a new one). It takes no clicks (no listeners).

export interface State {
  color: { r: number; g: number; b: number; a: number }
  burstColor: { r: number; g: number; b: number; a: number }
  burstSize: number
}

export const state: State = {
  color: { r: 1, g: 0.56, b: 0.82, a: 0 },
  burstColor: { r: 1, g: 1, b: 1, a: 0 },
  burstSize: 0
}

export function Flash() {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}
        uiBackground={{ color: state.color }}
      />
      <UiEntity
        uiTransform={{
          positionType: 'absolute', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center'
        }}
      >
        <UiEntity
          uiTransform={{
            width: state.burstSize, height: state.burstSize, minWidth: state.burstSize, minHeight: state.burstSize
          }}
          uiBackground={{
            // (the flash's cell of the effects' atlas: src/client/player/skillFx.ts FX)
            texture: { src: 'assets/scene/models/textures/fx_atlas.png' }, textureMode: 'stretch',
            uvs: [0, 0.501, 0, 0.999, 0.499, 0.999, 0.499, 0.501],
            color: state.burstColor
          }}
        />
      </UiEntity>
    </UiEntity>
  )
}
