/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'

// A round "?" button in the screen's top right corner, in the lobby and the arena: clicking it opens a small card in the
// middle of the screen with the skills' controls (drawn keycaps and a mouse, like the game's keyboard) and how to beat
// the boss; the "?" again or the card's x closes it. Both hidden during the drop's cinematic (src/client/fightHud.ts).
// (On a plain full-screen layer: only the button and the card catch the pointer.)

export interface State {
  hidden: boolean
  open: boolean
}

export const state: State = {
  hidden: false,
  open: false
}

type UiAction = { state: State; props: Parameters<typeof Help>[0]; value?: unknown }

/** @ui-action */
function toggleHelp({ state }: UiAction) {
  state.open = !state.open
}

/** @ui-action */
function closeHelp({ state }: UiAction) {
  state.open = false
}

export function Help(props: {}) {
  const corner = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 24, right: 24 },
          width: 48,
          height: 48
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hidden === true
  )
  const button = useInteraction({
    base: {
      uiTransform: {
        width: 48,
        height: 48,
        borderRadius: 24,
        borderWidth: 3,
        borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 },
        justifyContent: 'center',
        alignItems: 'center'
      },
      uiBackground: { color: { r: 1, g: 0.94, b: 0.97, a: 1 } }
    },
    hover: { uiBackground: { color: { r: 1, g: 0.88, b: 0.3, a: 1 } } },
    press: { uiBackground: { color: { r: 1, g: 0.78, b: 0.2, a: 1 } } }
  })
  const card = useInteraction(
    {
      base: {
        uiTransform: {
          width: 380,
          height: 290,
          flexDirection: 'column',
          padding: { top: 22, left: 34, right: 34, bottom: 22 },
          borderRadius: 16,
          borderWidth: 3,
          borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }
        },
        uiBackground: { color: { r: 1, g: 0.94, b: 0.97, a: 1 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.open !== true || state.hidden === true
  )
  const close = useInteraction({
    base: {
      uiTransform: {
        positionType: 'absolute',
        position: { top: 8, right: 8 },
        width: 30,
        height: 30,
        borderRadius: 15,
        justifyContent: 'center',
        alignItems: 'center'
      },
      uiBackground: { color: { r: 1, g: 0.94, b: 0.97, a: 0 } }
    },
    hover: { uiBackground: { color: { r: 1, g: 0.88, b: 0.3, a: 1 } } }
  })
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}>
      <UiEntity {...corner}>
        <UiEntity {...button} onMouseDown={() => toggleHelp({ state, props })}>
          <Label uiTransform={{ width: 42, height: 42 }} value="<b>?</b>" fontSize={28} textAlign="middle-center" color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
        </UiEntity>
      </UiEntity>
      <UiEntity {...card}>
        <UiEntity {...close} onMouseDown={() => closeHelp({ state, props })}>
          <Label uiTransform={{ width: 30, height: 30 }} value="<b>x</b>" fontSize={20} textAlign="middle-center" color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
        </UiEntity>
        <Label uiTransform={{ width: '100%', height: 30 }} value="<b>HOW TO PLAY</b>" fontSize={20} textAlign="middle-left" color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
        <UiEntity uiTransform={{ width: '100%', height: 40, margin: { top: 8 }, flexDirection: 'row', alignItems: 'center' }}>
          <UiEntity uiTransform={{ width: 146, height: 34, flexDirection: 'row', alignItems: 'center' }}>
            <UiEntity uiTransform={{ width: 32, height: 32, margin: { right: 4 }, borderRadius: 8, justifyContent: 'center', alignItems: 'center' }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}>
              <Label uiTransform={{ width: 32, height: 32 }} value="<b>1</b>" fontSize={18} textAlign="middle-center" color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
            </UiEntity>
            <UiEntity uiTransform={{ width: 32, height: 32, margin: { right: 4 }, borderRadius: 8, justifyContent: 'center', alignItems: 'center' }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}>
              <Label uiTransform={{ width: 32, height: 32 }} value="<b>2</b>" fontSize={18} textAlign="middle-center" color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
            </UiEntity>
            <UiEntity uiTransform={{ width: 32, height: 32, margin: { right: 4 }, borderRadius: 8, justifyContent: 'center', alignItems: 'center' }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}>
              <Label uiTransform={{ width: 32, height: 32 }} value="<b>3</b>" fontSize={18} textAlign="middle-center" color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
            </UiEntity>
            <UiEntity uiTransform={{ width: 32, height: 32, borderRadius: 8, justifyContent: 'center', alignItems: 'center' }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }}>
              <Label uiTransform={{ width: 32, height: 32 }} value="<b>4</b>" fontSize={18} textAlign="middle-center" color={{ r: 1, g: 0.84, b: 0.3, a: 1 }} />
            </UiEntity>
          </UiEntity>
          <Label uiTransform={{ width: 130, height: 34 }} value="Aim a skill" fontSize={18} textAlign="middle-left" color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
        </UiEntity>
        <UiEntity uiTransform={{ width: '100%', height: 40, margin: { top: 6 }, flexDirection: 'row', alignItems: 'center' }}>
          <UiEntity uiTransform={{ width: 146, height: 38, flexDirection: 'row', alignItems: 'center' }}>
            <UiEntity uiTransform={{ width: 26, height: 36, borderRadius: 12, borderWidth: 3, borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }, overflow: 'hidden' }} uiBackground={{ color: { r: 1, g: 1, b: 1, a: 1 } }}>
              <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: 10, height: 14 }} uiBackground={{ color: { r: 1, g: 0.84, b: 0.3, a: 1 } }} />
              <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 9 }, width: 2, height: 14 }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }} />
              <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 13, left: 0 }, width: 20, height: 2 }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }} />
            </UiEntity>
          </UiEntity>
          <Label uiTransform={{ width: 130, height: 34 }} value="Cast" fontSize={18} textAlign="middle-left" color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
        </UiEntity>
        <UiEntity uiTransform={{ width: '100%', height: 40, margin: { top: 6 }, flexDirection: 'row', alignItems: 'center' }}>
          <UiEntity uiTransform={{ width: 146, height: 34, flexDirection: 'row', alignItems: 'center' }}>
            <UiEntity uiTransform={{ width: 26, height: 36, borderRadius: 12, borderWidth: 3, borderColor: { r: 0.14, g: 0.08, b: 0.32, a: 1 }, overflow: 'hidden' }} uiBackground={{ color: { r: 1, g: 1, b: 1, a: 1 } }}>
              <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 10 }, width: 10, height: 14 }} uiBackground={{ color: { r: 1, g: 0.84, b: 0.3, a: 1 } }} />
              <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 9 }, width: 2, height: 14 }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }} />
              <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 13, left: 0 }, width: 20, height: 2 }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 1 } }} />
            </UiEntity>
          </UiEntity>
          <Label uiTransform={{ width: 130, height: 34 }} value="Cancel" fontSize={18} textAlign="middle-left" color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }} />
        </UiEntity>
        <UiEntity uiTransform={{ width: '100%', height: 3, margin: { top: 12, bottom: 10 } }} uiBackground={{ color: { r: 0.14, g: 0.08, b: 0.32, a: 0.25 } }} />
        <Label
          uiTransform={{ width: '100%', height: 50 }}
          value={'<b>Take down Megapaw!</b>\nHit it with your skills, avoid attacks.'}
          fontSize={16}
          textAlign="top-left"
          textWrap="wrap"
          color={{ r: 0.14, g: 0.08, b: 0.32, a: 1 }}
        />
      </UiEntity>
    </UiEntity>
  )
}
