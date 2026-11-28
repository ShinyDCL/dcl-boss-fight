/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// The fight's HUD at the top of the screen, a white sticker in thick navy ink like the skill slots: the boss's name,
// its three phases as numbered pips (done pink, now lemon, still to come white), and its health bar (pink, lilac while
// shielded or immune) split into the three phases' sections (it goes into phase 2 at the first line, phase 3 at the
// second). It slides down into place as the fight starts (with the skill slots coming up: src/ui/SkillBar.tsx) and
// back up after. Filled in by src/client/fightHud.ts (the driver: the slide, the fill, the pips).

export interface State {
  hidden: boolean
  top: number
  fillPx: number
  fillColor: { r: number; g: number; b: number; a: number }
  pip1: { r: number; g: number; b: number; a: number }
  pip2: { r: number; g: number; b: number; a: number }
  pip3: { r: number; g: number; b: number; a: number }
}

export const state: State = {
  hidden: true,
  top: 24,
  fillPx: 628,
  fillColor: { r: 1, g: 0.42, b: 0.74, a: 1 },
  pip1: { r: 1, g: 0.88, b: 0.3, a: 1 },
  pip2: { r: 1, g: 1, b: 1, a: 1 },
  pip3: { r: 1, g: 1, b: 1, a: 1 }
}

export function FightHud() {
  const panel = useInteraction(
    {
      base: {
        uiTransform: {
          width: 680,
          height: 104,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 24,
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
      uiTransform={{
        positionType: 'absolute',
        position: { top: state.top },
        width: '100%',
        height: 104,
        justifyContent: 'center'
      }}
    >
      <UiEntity {...panel}>
        <UiEntity uiTransform={{ width: 636, height: 36, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label
            uiTransform={{ width: 300, height: 36 }}
            value="<b>MEGAPAW</b>"
            fontSize={30}
            textAlign="middle-left"
            textWrap="nowrap"
            color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
          />
          <UiEntity uiTransform={{ width: 160, height: 32, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
            <UiEntity
              uiTransform={{
                width: 44,
                height: 30,
                margin: { left: 6 },
                borderRadius: 10,
                borderWidth: 3,
                borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
                justifyContent: 'center',
                alignItems: 'center'
              }}
              uiBackground={{ color: state.pip1 }}
            >
              <Label uiTransform={{ width: 38, height: 24 }} value="<b>1</b>" fontSize={18} color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
            </UiEntity>
            <UiEntity
              uiTransform={{
                width: 44,
                height: 30,
                margin: { left: 6 },
                borderRadius: 10,
                borderWidth: 3,
                borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
                justifyContent: 'center',
                alignItems: 'center'
              }}
              uiBackground={{ color: state.pip2 }}
            >
              <Label uiTransform={{ width: 38, height: 24 }} value="<b>2</b>" fontSize={18} color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
            </UiEntity>
            <UiEntity
              uiTransform={{
                width: 44,
                height: 30,
                margin: { left: 6 },
                borderRadius: 10,
                borderWidth: 3,
                borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
                justifyContent: 'center',
                alignItems: 'center'
              }}
              uiBackground={{ color: state.pip3 }}
            >
              <Label uiTransform={{ width: 38, height: 24 }} value="<b>3</b>" fontSize={18} color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
            </UiEntity>
          </UiEntity>
        </UiEntity>
        <UiEntity
          uiTransform={{
            width: 636,
            height: 34,
            margin: { top: 8 },
            borderRadius: 17,
            borderWidth: 4,
            borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
            overflow: 'hidden'
          }}
          uiBackground={{ color: { r: 0.93, g: 0.9, b: 1, a: 1 } }}
        >
          <UiEntity uiTransform={{ width: state.fillPx, height: '100%' }} uiBackground={{ color: state.fillColor }} />
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { left: 207, top: 0 }, width: 5, height: '100%' }}
            uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
          />
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { left: 416, top: 0 }, width: 5, height: '100%' }}
            uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}
          />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
