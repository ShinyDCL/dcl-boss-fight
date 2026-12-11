/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { useInteraction } from './interaction'
import { Keycap } from './parts/Keycap'
import { ATLAS, EDGE, FONT, HOVER, LINE, OUTLINE, PANEL, PRESS, ROUND, TEXT, iconUvs, skillUvs } from './palette'
import { DEVICE } from './device'

// A "?" button in the screen's top right corner, in the lobby and the arena: clicking it opens a card in the middle of
// the screen with the skills' controls (their number keys as keycaps, the aiming circle and a
// mouse: the HUD's atlas, asset_pipeline/lib/paint.py ui_keycap, ui_marker, ui_mouse) and how to beat the boss; the "?"
// again or the card's x closes it. The card also opens by itself as the local player joins a party's countdown and
// closes as they go (src/ui/drivers/partyHud.ts: stepping off the launch pad, or the drop's cinematic starting); both
// are hidden during the drop (src/ui/drivers/fightHud.ts). It fades in and out (src/ui/drivers/helpHud.ts: cardOpacity, cardShift, cardHidden).
// On a phone the card says what a phone does instead: the skills' icons, tap one to cast it, and it lands on what needs
// hitting (src/client/player/quickTarget.ts); no mouse row. Its look on a phone and on the desktop: src/ui/device.ts help.

export const state = {
  hidden: false,
  open: false,
  cardHidden: true,
  cardOpacity: 0,
  cardShift: -24
}

const KEYS = ['1', '2', '3', '4']
const ROW = { width: '100%' as const, height: 52, flexDirection: 'row' as const, alignItems: 'center' as const }
const ICON = { width: 204, height: 52, flexDirection: 'row' as const, alignItems: 'center' as const }

export function Help() {
  const look = DEVICE().help
  const button = useInteraction({
    base: {
      uiTransform: { width: look.button, height: look.button, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, justifyContent: 'center', alignItems: 'center' },
      uiBackground: { color: PANEL }
    },
    hover: { uiBackground: { color: HOVER } },
    press: { uiBackground: { color: PRESS } }
  })
  const close = useInteraction({
    base: {
      uiTransform: {
        positionType: 'absolute',
        position: { top: 8, right: 8 },
        width: 36,
        height: 36,
        borderRadius: ROUND,
        justifyContent: 'center',
        alignItems: 'center'
      },
      uiBackground: { color: { ...PANEL, a: 0 } }
    },
    hover: { uiBackground: { color: HOVER } }
  })
  if (state.hidden) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: look.corner, right: look.corner }, width: look.button, height: look.button }}>
        <UiEntity {...button} onMouseDown={() => (state.open = !state.open)}>
          <Label uiTransform={{ width: look.button - 6, height: look.button - 6 }} value="<b>?</b>" fontSize={look.mark} textAlign="middle-center" color={TEXT} />
        </UiEntity>
      </UiEntity>
      {state.cardHidden ? null : (
        <UiEntity
          uiTransform={{
            width: 558,
            height: look.card,
            flexDirection: 'column',
            padding: { top: look.pad, left: 57, right: 57, bottom: look.pad },
            position: { top: state.cardShift },
            opacity: state.cardOpacity,
            borderRadius: ROUND,
            borderWidth: EDGE,
            borderColor: OUTLINE
          }}
          uiBackground={{ color: PANEL }}
        >
          <UiEntity {...close} onMouseDown={() => (state.open = false)}>
            {/* (a lowercase x sits low in its line: raised to the button's middle) */}
            <Label
              uiTransform={{ positionType: 'absolute', position: { top: -4, left: 1 }, width: 36, height: 36 }}
              value="<b>x</b>"
              fontSize={FONT.title}
              textAlign="middle-center"
              color={TEXT}
            />
          </UiEntity>
          <Label uiTransform={{ width: '100%', height: 30 }} value="<b>HOW TO PLAY</b>" fontSize={FONT.heading} textAlign="middle-left" color={TEXT} />
          <UiEntity uiTransform={{ ...ROW, margin: { top: 12 } }}>
            <UiEntity uiTransform={ICON}>
              {KEYS.map((k, i) => (
                <UiEntity key={'k' + k} uiTransform={{ width: 40, height: 40, margin: { right: i < KEYS.length - 1 ? 6 : 0 } }}>
                  {look.keycaps ? (
                    <Keycap label={k} size={40} />
                  ) : (
                    <UiEntity
                      uiTransform={{ width: 40, height: 40, borderRadius: ROUND }}
                      uiBackground={{ textureMode: 'stretch', texture: { src: ATLAS }, uvs: skillUvs(i) }}
                    />
                  )}
                </UiEntity>
              ))}
            </UiEntity>
            <Label
              uiTransform={{ width: 240, height: 48 }}
              value={look.keysLine}
              fontSize={FONT.body}
              textAlign="middle-left"
              textWrap="wrap"
              color={TEXT}
            />
          </UiEntity>
          <UiEntity uiTransform={{ ...ROW, margin: { top: 8 } }}>
            <UiEntity uiTransform={ICON}>
              <UiEntity uiTransform={{ width: 60, height: 60 }} uiBackground={{ textureMode: 'stretch', texture: { src: ATLAS }, uvs: iconUvs('marker') }} />
            </UiEntity>
            <Label
              uiTransform={{ width: 240, height: 48 }}
              value={look.aimLine}
              fontSize={FONT.body}
              textAlign="middle-left"
              textWrap="wrap"
              color={TEXT}
            />
          </UiEntity>
          {look.mouseRow ? (
            <UiEntity uiTransform={{ ...ROW, margin: { top: 8 } }}>
              <UiEntity uiTransform={ICON}>
                <UiEntity uiTransform={{ width: 44, height: 44 }} uiBackground={{ textureMode: 'stretch', texture: { src: ATLAS }, uvs: iconUvs('mouse') }} />
              </UiEntity>
              <Label uiTransform={{ width: 240, height: 34 }} value="Click to cast" fontSize={FONT.body} textAlign="middle-left" color={TEXT} />
            </UiEntity>
          ) : null}
          <UiEntity uiTransform={{ width: '100%', height: 3, margin: { top: 12, bottom: 10 } }} uiBackground={{ color: LINE }} />
          <Label
            uiTransform={{ width: '100%', height: 50 }}
            value={'<b>Take down Megapaw!</b>\nHit it with your skills, avoid attacks.'}
            fontSize={FONT.small}
            textAlign="top-left"
            textWrap="wrap"
            color={TEXT}
          />
        </UiEntity>
      )}
    </UiEntity>
  )
}
