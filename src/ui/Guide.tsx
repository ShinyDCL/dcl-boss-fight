/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { ATLAS, EDGE, FONT, OUTLINE, PINK, PULSE_DIM, ROUND, TEXT, iconUvs } from './palette'
import { DEVICE } from './device'

// The first attack's guide during the fight, a hint at a time, its colour pulsing (src/ui/palette.ts PULSE_DIM
// to PULSE_BRIGHT):
// - the keys: just right of the skill slots (src/ui/SkillBar.tsx; the explorer's own UI is on the left), level with
//   them, "Press 1-4 to use a skill", with an arrow (the HUD's atlas, mirrored) pointing left at
//   the slots, bobbing towards them, its colour pulsing too (pink to white); on a phone "Tap a skill to cast it" (a
//   tap casts at once: src/client/player/skills.ts, so the click's hint never comes; src/ui/device.ts fight)
// - the click: just under the screen's middle (where the view aims), the mouse icon and "Click to cast"
// Each fades in sliding the last few px into place, and is gone at once when its step is done. Run by
// src/ui/drivers/guideHud.ts (when, which hint, the fade, the pulse, the bob).

export const state = {
  keyHidden: true,
  clickHidden: true,
  /** how far from the screen's middle the keys' hint's left end is (UI px: the skill slots' half and a little) */
  pad: 230,
  /** how far under the screen's middle the click's hint is (UI px) */
  clickTop: 50,
  opacity: 1,
  bg: PULSE_DIM,
  arrowColor: PINK,
  arrowLeft: 12,
  arrowRight: 8
}

function Keys() {
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { bottom: DEVICE().fight.slots, right: 0 },
        width: '50%',
        height: 100,
        flexDirection: 'row',
        alignItems: 'center',
        padding: { left: state.pad }
      }}
    >
      <UiEntity
        uiTransform={{ width: 44, height: 44, margin: { left: state.arrowLeft, right: state.arrowRight }, opacity: state.opacity }}
        uiBackground={{ color: state.arrowColor, textureMode: 'stretch', texture: { src: ATLAS }, uvs: iconUvs('arrow', true) }}
      />
      <UiEntity
        uiTransform={{
          width: 300,
          height: 50,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: ROUND,
          borderWidth: EDGE,
          borderColor: OUTLINE,
          opacity: state.opacity
        }}
        uiBackground={{ color: state.bg }}
      >
        <Label
          uiTransform={{ width: 280, height: 30 }}
          value={`<b>${DEVICE().fight.keysHint}</b>`}
          fontSize={FONT.heading}
          textAlign="middle-center"
          textWrap="nowrap"
          color={TEXT}
        />
      </UiEntity>
    </UiEntity>
  )
}

function Click() {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}>
      <UiEntity
        uiTransform={{
          width: 210,
          height: 50,
          position: { top: state.clickTop },
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: ROUND,
          borderWidth: EDGE,
          borderColor: OUTLINE,
          opacity: state.opacity
        }}
        uiBackground={{ color: state.bg }}
      >
        <UiEntity
          uiTransform={{ width: 32, height: 32, margin: { right: 8 } }}
          uiBackground={{ textureMode: 'stretch', texture: { src: ATLAS }, uvs: iconUvs('mouse') }}
        />
        <Label uiTransform={{ width: 140, height: 30 }} value="<b>Click to cast</b>" fontSize={FONT.heading} textAlign="middle-left" textWrap="nowrap" color={TEXT} />
      </UiEntity>
    </UiEntity>
  )
}

export function Guide() {
  if (state.keyHidden && state.clickHidden) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%' }}>
      {state.keyHidden ? null : <Keys />}
      {state.clickHidden ? null : <Click />}
    </UiEntity>
  )
}
