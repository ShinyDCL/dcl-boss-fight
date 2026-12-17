/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { ACCENT, EDGE, FONT, OUTLINE, PANEL, PINK, ROUND, TEXT, WELL, WHITE } from './palette'
import { DEVICE } from './device'

// The party's countdown, shown at the top of the screen to everyone in the lobby while a party waits on the launch pad:
// one panel (like the boss's panel in the fight), "GAME STARTS IN" across its top, right under it the seconds big in a
// slot (each new second pops in large and settles), and right under that who is in (the local player or not). To those
// not on the launch pad, a sticker under it (like the fight's announcements: src/ui/Announce.tsx) asks them to join. It
// slides down into place when it opens and back up when it closes; the sticker fades in and out. With every raid busy
// (`busy`) the same panel, narrower and shorter, says so instead, no slot. Filled in by src/ui/drivers/partyHud.ts (the
// slide, the fade, the pop, the text, the size, the sticker). Its sizes on a phone and on the desktop: src/ui/device.ts
// countdown.

export const state = {
  hidden: true,
  top: 30,
  seconds: '10',
  size: 64,
  players: '',
  title: 'GAME STARTS IN',
  busy: false,
  width: 480,
  height: 180,
  lineWidth: 460,
  /** the sticker asking to join hidden, how far faded in, and how far over its place (UI px) */
  joinHidden: true,
  joinOpacity: 0,
  joinShift: 0
}

export function PartyHud() {
  if (state.hidden) return null
  const look = DEVICE().countdown
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { top: state.top },
        width: '100%',
        height: 260,
        flexDirection: 'column',
        alignItems: 'center'
      }}
    >
      <UiEntity
        uiTransform={{
          width: state.width,
          height: state.height,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start',
          padding: { top: look.pad },
          borderRadius: ROUND,
          borderWidth: EDGE,
          borderColor: OUTLINE
        }}
        uiBackground={{ color: PANEL }}
      >
        <Label
          uiTransform={{ width: state.lineWidth, height: look.titleLine }}
          value={`<b>${state.title}</b>`}
          fontSize={FONT.title}
          textAlign="middle-center"
          textWrap="nowrap"
          color={TEXT}
        />
        {state.busy ? null : (
          <UiEntity
            uiTransform={{ width: look.slotWidth, height: look.slotHeight, margin: { top: look.gap }, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, justifyContent: 'center', alignItems: 'center' }}
            uiBackground={{ color: WELL }}
          >
            <Label
              uiTransform={{ width: look.slotWidth - 6, height: look.numberBox }}
              value={`<b>${state.seconds}</b>`}
              fontSize={state.size}
              textAlign="middle-center"
              textWrap="nowrap"
              color={ACCENT}
            />
          </UiEntity>
        )}
        <Label
          uiTransform={{ width: state.lineWidth, height: look.line, margin: { top: look.gap } }}
          value={state.players}
          fontSize={FONT.body}
          textAlign="middle-center"
          textWrap="nowrap"
          color={TEXT}
        />
      </UiEntity>
      {state.joinHidden ? null : (
        <UiEntity
          uiTransform={{
            width: state.width, height: 56, margin: { top: 10 + state.joinShift }, opacity: state.joinOpacity,
            borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, justifyContent: 'center', alignItems: 'center'
          }}
          uiBackground={{ color: PINK }}
        >
          <Label
            uiTransform={{ width: state.lineWidth, height: 40 }}
            value="<b>Hop on the launch pad to join!</b>"
            fontSize={FONT.title}
            textAlign="middle-center"
            textWrap="nowrap"
            color={WHITE}
          />
        </UiEntity>
      )}
    </UiEntity>
  )
}
