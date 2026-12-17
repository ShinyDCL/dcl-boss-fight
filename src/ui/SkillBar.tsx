/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

import { Keycap } from './parts/Keycap'
import { OutlinedNumber } from './parts/OutlinedNumber'
import { DEVICE } from './device'
import { ATLAS, CLEAR, ROUND, SHADE, SLOT_FRAME, skillUvs } from './palette'

// The players' skills at the bottom of the screen during the fight, a slot each (shared/fight.ts SKILLS order): its
// icon (from the HUD's atlas), its key on a keycap (src/ui/parts/Keycap.tsx) sticking out over its top left corner (not on
// a phone, no keys: src/ui/device.ts fight), and while
// it cools down a see-through dark mask over the icon whose top slides down as it gets ready, with the seconds left in
// the middle (src/ui/parts/OutlinedNumber.tsx: readable over the bright icon); its ink frame deep pink while it is aimed
// (the Shield, last, is never aimed). Clicking a slot does what its key does (`pressed`, which src/client/player/skills.ts
// takes). They slide up into place as the fight starts (with the boss's panel coming down: src/ui/FightHud.tsx) and
// back down after, fading in and out as they do, and fade out while the player is knocked out. Filled in by
// src/client/player/skills.ts (the fade; the slide: src/ui/drivers/fightHud.ts).

/** a slot's size (UI px; src/client/player/skills.ts sizes the cooldown mask by it) */
export const SLOT = 96
/** the room either side of a slot (UI px; src/ui/drivers/damageHud.ts puts a phone's hit texts over their slot) */
export const SLOT_MARGIN = 8
/** the keycap's size and how far it sticks out over the slot's top left corner */
const KEY = { size: 36, out: 11 }

export const state = {
  hidden: true,
  bottom: 36,
  /** how far faded in (knocked out, they fade out: src/client/player/skills.ts) */
  opacity: 1,
  /** each slot's mask height (UI px), seconds left ('' when ready), frame colour */
  slots: [0, 1, 2, 3].map(() => ({ shade: 0, cooldown: '', frame: CLEAR })),
  /** the slot clicked (0..3), till src/client/player/skills.ts takes it; -1 none */
  pressed: -1
}

function Slot(props: { k: number; key?: string }) {
  const s = state.slots[props.k]
  return (
    <UiEntity uiTransform={{ width: SLOT, height: SLOT, margin: { left: SLOT_MARGIN, right: SLOT_MARGIN } }} onMouseDown={() => (state.pressed = props.k)}>
      <UiEntity
        uiTransform={{ width: SLOT, height: SLOT, borderRadius: ROUND, borderWidth: SLOT_FRAME, borderColor: s.frame, overflow: 'hidden' }}
        uiBackground={{ textureMode: 'stretch', texture: { src: ATLAS }, uvs: skillUvs(props.k) }}
      >
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 }, width: '100%', height: s.shade, borderRadius: ROUND }}
          uiBackground={{ color: SHADE }}
        />
        {s.cooldown ? (
          // (in the middle of the room inside the frame)
          <UiEntity uiTransform={{ positionType: 'absolute', position: { top: (SLOT - 2 * SLOT_FRAME - 44) / 2, left: (SLOT - 2 * SLOT_FRAME - 44) / 2 } }}>
            <OutlinedNumber value={s.cooldown} />
          </UiEntity>
        ) : null}
      </UiEntity>
      {DEVICE().fight.keycaps ? (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: -KEY.out, left: -KEY.out }, width: KEY.size, height: KEY.size }}>
          <Keycap label={String(props.k + 1)} size={KEY.size} />
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}

export function SkillBar() {
  if (state.hidden) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: state.bottom }, width: '100%', height: 100, justifyContent: 'center' }}>
      <UiEntity uiTransform={{ width: 448, height: 100, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', opacity: state.opacity }}>
        {state.slots.map((_, k) => (
          <Slot key={'slot' + k} k={k} />
        ))}
      </UiEntity>
    </UiEntity>
  )
}
