/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The local player's hearts during the fight, a row of three just over the skill slots (a full pink heart, or a dark
// empty one; sliding up with them: src/ui/SkillBar.tsx), and, out of hearts, a white panel in the middle of the
// screen counting down until they are back in; a "-1" popping up over the hearts as one is lost. Filled in by src/client/hearts.ts (the slide: src/client/fightHud.ts).

export interface State {
  hidden: boolean
  bottom: number
  full1: boolean
  full2: boolean
  full3: boolean
  outHidden: boolean
  outText: string
  lostBottom: number
  lostColor: { r: number; g: number; b: number; a: number }
}

export const state: State = {
  hidden: true,
  bottom: 146,
  full1: true,
  full2: true,
  full3: true,
  outHidden: true,
  outText: 'Back in 8',
  lostBottom: 200,
  lostColor: { r: 1, g: 0.23, b: 0.42, a: 0 }
}

export function Hearts() {
  const row = useInteraction(
    {
      base: {
        uiTransform: {
          width: 168,
          height: 50,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center'
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  const full1 = useInteraction(
    {
      base: {
        uiTransform: { positionType: 'absolute', position: { top: 0, left: 0 }, width: 50, height: 50 },
        uiBackground: {
          textureMode: 'stretch',
          texture: { src: 'assets/scene/models/textures/ui_hud.png' },
          uvs: [0, 0, 0, 1, 0.5, 1, 0.5, 0]
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.full1 !== true
  )
  const full2 = useInteraction(
    {
      base: {
        uiTransform: { positionType: 'absolute', position: { top: 0, left: 0 }, width: 50, height: 50 },
        uiBackground: {
          textureMode: 'stretch',
          texture: { src: 'assets/scene/models/textures/ui_hud.png' },
          uvs: [0, 0, 0, 1, 0.5, 1, 0.5, 0]
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.full2 !== true
  )
  const full3 = useInteraction(
    {
      base: {
        uiTransform: { positionType: 'absolute', position: { top: 0, left: 0 }, width: 50, height: 50 },
        uiBackground: {
          textureMode: 'stretch',
          texture: { src: 'assets/scene/models/textures/ui_hud.png' },
          uvs: [0, 0, 0, 1, 0.5, 1, 0.5, 0]
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.full3 !== true
  )
  const out = useInteraction(
    {
      base: {
        uiTransform: {
          width: 460,
          height: 130,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 22,
          borderWidth: 4,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }
        },
        uiBackground: { color: { r: 1, g: 1, b: 1, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.outHidden === true
  )
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { top: 420 }, width: '100%', height: 130, justifyContent: 'center' }}
      >
        <UiEntity {...out}>
        <Label
          uiTransform={{ width: 440, height: 56 }}
          value="<b>KNOCKED OUT</b>"
          fontSize={38}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 1, g: 0.42, b: 0.74, a: 1 }}
        />
        <Label
          uiTransform={{ width: 440, height: 40 }}
          value={`${state.outText}`}
          fontSize={24}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
        />
        </UiEntity>
      </UiEntity>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: state.lostBottom }, width: '100%', height: 60, justifyContent: 'center', pointerFilter: 'none' }}
      >
        <Label
          uiTransform={{ width: 160, height: 60 }}
          value="<b>-1</b>"
          fontSize={52}
          textAlign="middle-center"
          textWrap="nowrap"
          color={state.lostColor}
        />
      </UiEntity>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: state.bottom }, width: '100%', height: 50, justifyContent: 'center' }}
      >
      <UiEntity {...row}>
        <UiEntity
          uiTransform={{ width: 50, height: 50 }}
          uiBackground={{
            textureMode: 'stretch',
            texture: { src: 'assets/scene/models/textures/ui_hud.png' },
            uvs: [0.5, 0, 0.5, 1, 1, 1, 1, 0]
          }}
        >
          <UiEntity {...full1} />
        </UiEntity>
        <UiEntity
          uiTransform={{ width: 50, height: 50 }}
          uiBackground={{
            textureMode: 'stretch',
            texture: { src: 'assets/scene/models/textures/ui_hud.png' },
            uvs: [0.5, 0, 0.5, 1, 1, 1, 1, 0]
          }}
        >
          <UiEntity {...full2} />
        </UiEntity>
        <UiEntity
          uiTransform={{ width: 50, height: 50 }}
          uiBackground={{
            textureMode: 'stretch',
            texture: { src: 'assets/scene/models/textures/ui_hud.png' },
            uvs: [0.5, 0, 0.5, 1, 1, 1, 1, 0]
          }}
        >
          <UiEntity {...full3} />
        </UiEntity>
      </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
