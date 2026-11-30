/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The players' skills at the bottom of the screen during the fight, a slot each: its icon (all four icons share one
// picture, each slot showing its quarter), its key in a badge in the corner, and while it cools down a see-through dark
// mask over the icon whose top slides down as it gets ready, with the seconds left big in the middle on a navy disc
// (readable over the bright icon). Like the icons (stickers in thick navy ink), each slot has a thick navy outline, warm
// white while aiming it (the Shield, last, is never aimed). They slide up into place as the fight starts (with the
// boss's panel coming down: src/ui/FightHud.tsx) and back down after. Filled in by src/client/player/skills.ts (the slide:
// src/ui/hud/fightHud.ts).

export interface State {
  hidden: boolean
  bottom: number
  frame1: { r: number; g: number; b: number; a: number }
  shade1: number
  cooldown1: string
  frame2: { r: number; g: number; b: number; a: number }
  shade2: number
  cooldown2: string
  frame3: { r: number; g: number; b: number; a: number }
  shade3: number
  cooldown3: string
  shade4: number
  cooldown4: string
}

export const state: State = {
  hidden: true,
  bottom: 36,
  frame1: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
  shade1: 0,
  cooldown1: '',
  frame2: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
  shade2: 0,
  cooldown2: '',
  frame3: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
  shade3: 0,
  cooldown3: '',
  shade4: 0,
  cooldown4: ''
}

export function SkillBar() {
  const bar = useInteraction(
    {
      base: {
        uiTransform: {
          width: 448,
          height: 100,
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'flex-end'
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  // the seconds left: a navy disc with a white rim in the slot's middle, only while it cools down
  const timer1 = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 21, left: 21 },
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 2,
          borderColor: { r: 1, g: 1, b: 1, a: 1 },
          justifyContent: 'center',
          alignItems: 'center'
        },
        uiBackground: { color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.cooldown1 === ''
  )
  const timer2 = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 21, left: 21 },
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 2,
          borderColor: { r: 1, g: 1, b: 1, a: 1 },
          justifyContent: 'center',
          alignItems: 'center'
        },
        uiBackground: { color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.cooldown2 === ''
  )
  const timer3 = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 21, left: 21 },
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 2,
          borderColor: { r: 1, g: 1, b: 1, a: 1 },
          justifyContent: 'center',
          alignItems: 'center'
        },
        uiBackground: { color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.cooldown3 === ''
  )
  const timer4 = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 21, left: 21 },
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 2,
          borderColor: { r: 1, g: 1, b: 1, a: 1 },
          justifyContent: 'center',
          alignItems: 'center'
        },
        uiBackground: { color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.cooldown4 === ''
  )
  // (the slots on a plain strip across the screen's bottom: only the slots themselves catch the pointer)
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { bottom: state.bottom },
        width: '100%',
        height: 100,
        justifyContent: 'center'
      }}
    >
      <UiEntity {...bar}>
        <UiEntity
          uiTransform={{
            width: 96,
            height: 96,
            margin: { left: 8, right: 8 },
            borderRadius: 16,
            borderWidth: 3,
            borderColor: state.frame1,
            overflow: 'hidden'
          }}
          uiBackground={{
            textureMode: 'stretch',
            texture: { src: 'assets/scene/models/textures/ui_skills.png' },
            uvs: [0, 0, 0, 1, 0.25, 1, 0.25, 0]
          }}
        >
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 }, width: '100%', borderRadius: 13, height: state.shade1 }}
            uiBackground={{ color: { r: 0.05, g: 0.02, b: 0.1, a: 0.75 } }}
          />
          <UiEntity {...timer1}>
            <Label uiTransform={{ width: 40, height: 40 }} value={state.cooldown1} fontSize={26} textAlign="middle-center" />
          </UiEntity>
          <UiEntity
            uiTransform={{
              positionType: 'absolute',
              position: { top: 2, left: 2 },
              width: 24,
              height: 24,
              borderRadius: 8,
              justifyContent: 'center',
              alignItems: 'center'
            }}
            uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
          >
            <Label uiTransform={{ width: '100%', height: '100%' }} textAlign="middle-center" value="<b>1</b>" fontSize={16} color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
          </UiEntity>
        </UiEntity>
        <UiEntity
          uiTransform={{
            width: 96,
            height: 96,
            margin: { left: 8, right: 8 },
            borderRadius: 16,
            borderWidth: 3,
            borderColor: state.frame2,
            overflow: 'hidden'
          }}
          uiBackground={{
            textureMode: 'stretch',
            texture: { src: 'assets/scene/models/textures/ui_skills.png' },
            uvs: [0.25, 0, 0.25, 1, 0.5, 1, 0.5, 0]
          }}
        >
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 }, width: '100%', borderRadius: 13, height: state.shade2 }}
            uiBackground={{ color: { r: 0.05, g: 0.02, b: 0.1, a: 0.75 } }}
          />
          <UiEntity {...timer2}>
            <Label uiTransform={{ width: 40, height: 40 }} value={state.cooldown2} fontSize={26} textAlign="middle-center" />
          </UiEntity>
          <UiEntity
            uiTransform={{
              positionType: 'absolute',
              position: { top: 2, left: 2 },
              width: 24,
              height: 24,
              borderRadius: 8,
              justifyContent: 'center',
              alignItems: 'center'
            }}
            uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
          >
            <Label uiTransform={{ width: '100%', height: '100%' }} textAlign="middle-center" value="<b>2</b>" fontSize={16} color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
          </UiEntity>
        </UiEntity>
        <UiEntity
          uiTransform={{
            width: 96,
            height: 96,
            margin: { left: 8, right: 8 },
            borderRadius: 16,
            borderWidth: 3,
            borderColor: state.frame3,
            overflow: 'hidden'
          }}
          uiBackground={{
            textureMode: 'stretch',
            texture: { src: 'assets/scene/models/textures/ui_skills.png' },
            uvs: [0.5, 0, 0.5, 1, 0.75, 1, 0.75, 0]
          }}
        >
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 }, width: '100%', borderRadius: 13, height: state.shade3 }}
            uiBackground={{ color: { r: 0.05, g: 0.02, b: 0.1, a: 0.75 } }}
          />
          <UiEntity {...timer3}>
            <Label uiTransform={{ width: 40, height: 40 }} value={state.cooldown3} fontSize={26} textAlign="middle-center" />
          </UiEntity>
          <UiEntity
            uiTransform={{
              positionType: 'absolute',
              position: { top: 2, left: 2 },
              width: 24,
              height: 24,
              borderRadius: 8,
              justifyContent: 'center',
              alignItems: 'center'
            }}
            uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
          >
            <Label uiTransform={{ width: '100%', height: '100%' }} textAlign="middle-center" value="<b>3</b>" fontSize={16} color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
          </UiEntity>
        </UiEntity>
        <UiEntity
          uiTransform={{
            width: 96,
            height: 96,
            margin: { left: 8, right: 8 },
            borderRadius: 16,
            borderWidth: 3,
            borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
            overflow: 'hidden'
          }}
          uiBackground={{
            textureMode: 'stretch',
            texture: { src: 'assets/scene/models/textures/ui_skills.png' },
            uvs: [0.75, 0, 0.75, 1, 1, 1, 1, 0]
          }}
        >
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 }, width: '100%', borderRadius: 13, height: state.shade4 }}
            uiBackground={{ color: { r: 0.05, g: 0.02, b: 0.1, a: 0.75 } }}
          />
          <UiEntity {...timer4}>
            <Label uiTransform={{ width: 40, height: 40 }} value={state.cooldown4} fontSize={26} textAlign="middle-center" />
          </UiEntity>
          <UiEntity
            uiTransform={{
              positionType: 'absolute',
              position: { top: 2, left: 2 },
              width: 24,
              height: 24,
              borderRadius: 8,
              justifyContent: 'center',
              alignItems: 'center'
            }}
            uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
          >
            <Label uiTransform={{ width: '100%', height: '100%' }} textAlign="middle-center" value="<b>4</b>" fontSize={16} color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
          </UiEntity>
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
