/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { FONT, OUTLINE, PANEL, TEXT_SHADOW } from './palette'

// What the local player's skills did to the boss: each hit's damage, the horde's keycaps it knocked out (N DOWN) and
// IMMUNE in the HUD panels' white (PANEL; src/client/player/skills.ts), one over another, each over a solid navy shadow
// (the text again, TEXT_SHADOW px down and right: the desktop draws no outline on UI text), on the screen where the hit
// was in the world, rising a little, then fading out (the shadow faster, so it never shows through the fading text); a
// few at once. On a phone (no aiming there: a tap casts at what needs hitting) they come up just over the health bar
// instead, each over the slot of the skill it is about; so does why a tap cast nothing (TOO FAR, NOT IN VIEW). There each sits in a box of its
// own size in a row across the screen, as what a hit took from the player does (src/ui/Health.tsx), rising with its
// row: the phone app drew nothing of the desktop's layout (a box of no size, its texts hung out of it), as if it cut
// what lies outside its box. Placed (from the camera), moved and faded by src/ui/drivers/damageHud.ts. Spans the
// whole screen (outside the HUD's safe area: the place is the world's).

/** each number's box (UI px) */
const BOX = { w: 200, h: 80 }

export type Hit = {
  text: string
  /** where the hit is on the screen (of its width, its height) */
  left: `${number}%`
  top: `${number}%`
  /** how far the number has risen over it (UI px), whether it is in view, how far faded in */
  rise: number
  shown: boolean
  alpha: number
  /** on a phone (or with no place in the world): its middle's height over the screen's bottom (UI px; the place
   * instead of `left` and `top`), and how far right of the screen's middle */
  bottom?: number
  dx: number
}

export const state = {
  hits: [] as Hit[]
}

/** On a phone: a row across the screen, its middle `bottom` + `rise` up, the text's box in it `dx` right of the middle
 * (centred, a margin of twice dx on its left), the text and its shadow inside it. */
function PhoneHit(props: { h: Hit; key?: string }) {
  const h = props.h
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute', position: { bottom: (h.bottom ?? 0) - BOX.h / 2 + h.rise }, width: '100%', height: BOX.h,
        flexDirection: 'row', justifyContent: 'center', display: h.shown ? 'flex' : 'none'
      }}
    >
      <UiEntity uiTransform={{ width: BOX.w, height: BOX.h, margin: { left: 2 * h.dx } }}>
        <Label
          uiTransform={{ positionType: 'absolute', position: TEXT_SHADOW, width: BOX.w, height: BOX.h }}
          value={`<b>${h.text}</b>`}
          fontSize={FONT.big}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ ...OUTLINE, a: h.alpha * h.alpha * h.alpha }}
        />
        <Label
          uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: BOX.w, height: BOX.h }}
          value={`<b>${h.text}</b>`}
          fontSize={FONT.big}
          textAlign="middle-center"
          textWrap="nowrap"
          color={{ ...PANEL, a: h.alpha }}
        />
      </UiEntity>
    </UiEntity>
  )
}

export function DamageHud() {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
      {state.hits.map((h, i) => h.bottom !== undefined ? <PhoneHit key={'hit' + i} h={h} /> : (
        <UiEntity
          key={'hit' + i}
          uiTransform={{
            positionType: 'absolute',
            position: h.bottom !== undefined ? { left: h.left, bottom: h.bottom } : { left: h.left, top: h.top },
            width: 0,
            height: 0,
            display: h.shown ? 'flex' : 'none'
          }}
        >
          <Label
            uiTransform={{
              positionType: 'absolute',
              position: { left: -BOX.w / 2 + h.dx + TEXT_SHADOW.left, top: -BOX.h / 2 - h.rise + TEXT_SHADOW.top },
              width: BOX.w,
              height: BOX.h
            }}
            value={`<b>${h.text}</b>`}
            fontSize={FONT.big}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ ...OUTLINE, a: h.alpha * h.alpha * h.alpha }}
          />
          <Label
            uiTransform={{ positionType: 'absolute', position: { left: -BOX.w / 2 + h.dx, top: -BOX.h / 2 - h.rise }, width: BOX.w, height: BOX.h }}
            value={`<b>${h.text}</b>`}
            fontSize={FONT.big}
            textAlign="middle-center"
            textWrap="nowrap"
            color={{ ...PANEL, a: h.alpha }}
          />
        </UiEntity>
      ))}
    </UiEntity>
  )
}
