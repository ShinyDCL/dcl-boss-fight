/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { DANGER, EDGE, FONT, OUTLINE, PANEL, ROUND, TEXT, TRACK } from './palette'

// What the players must take out before the boss can be hurt, while there is any: the three hearts of its shield, or
// its horde of evil keycaps. A panel under the boss's panel (src/ui/FightHud.tsx), fading in and out: what it is (in
// its colour) and how many are down of how many, over a bar of what is left (the hearts' health, the keycaps still up)
// in that colour, shrinking as they go down. Placed, faded and filled in by src/ui/drivers/fightHud.ts.

export const state = {
  hidden: true,
  top: 136,
  title: 'THE HORDE',
  color: DANGER,
  count: '',
  left: '100%' as `${number}%`,
  opacity: 1
}

export function HordeHud() {
  if (state.hidden) return null
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: state.top }, width: '100%', height: 61, justifyContent: 'center' }}
    >
      <UiEntity
        uiTransform={{
          width: 368,
          height: 61,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: ROUND,
          borderWidth: EDGE,
          borderColor: OUTLINE,
          opacity: state.opacity
        }}
        uiBackground={{ color: PANEL }}
      >
        <UiEntity uiTransform={{ width: 336, height: 22, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label
            uiTransform={{ width: 150, height: 22 }}
            value={`<b>${state.title}</b>`}
            fontSize={FONT.body}
            textAlign="middle-left"
            textWrap="nowrap"
            color={state.color}
          />
          <Label
            uiTransform={{ width: 186, height: 22 }}
            value={`<b>${state.count}</b>`}
            fontSize={FONT.small}
            textAlign="middle-right"
            textWrap="nowrap"
            color={TEXT}
          />
        </UiEntity>
        <UiEntity
          uiTransform={{ width: 336, height: 18, margin: { top: 5 }, borderRadius: ROUND, borderWidth: EDGE, borderColor: OUTLINE, overflow: 'hidden' }}
          uiBackground={{ color: TRACK }}
        >
          <UiEntity uiTransform={{ width: state.left, height: '100%' }} uiBackground={{ color: state.color }} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
