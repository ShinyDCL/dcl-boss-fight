/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { DARK, FONT, HALO } from '../palette'

// A number in dark ink outlined in near white, readable over the bright skill icons (src/ui/SkillBar.tsx: the seconds
// left on a cooling skill): the number drawn eight times in near white, 1 px out in each direction, then in dark ink on
// top. (react-ecs's Label has no outline of its own.) 44 x 44.

const OUT = [-1, 0, 1].flatMap((top) => [-1, 0, 1].map((left) => ({ top, left }))).filter((o) => o.top || o.left)

export function OutlinedNumber(props: { value: string }) {
  const value = `<b>${props.value}</b>`
  return (
    <UiEntity uiTransform={{ width: 44, height: 44 }}>
      {OUT.map((o) => (
        <Label
          key={'o' + o.top + o.left}
          uiTransform={{ positionType: 'absolute', position: o, width: 44, height: 44 }}
          value={value}
          fontSize={FONT.title}
          textAlign="middle-center"
          color={HALO}
        />
      ))}
      <Label uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: 44, height: 44 }} value={value} fontSize={FONT.title} textAlign="middle-center" color={DARK} />
    </UiEntity>
  )
}
