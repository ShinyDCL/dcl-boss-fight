/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { ATLAS, WHITE, iconUvs } from '../palette'

// A keyboard key with its label (src/ui/Help.tsx, src/ui/SkillBar.tsx: the skills' number keys): a blue-black key, painted
// (asset_pipeline/lib/paint.py ui_keycap, in the HUD's atlas), its label in white in the middle of its top face (which
// spans 20 % to 80 % of it across, 12 % to 78 % down). `size` px square; give it a box that size.

export function Keycap(props: { label: string; size: number }) {
  const s = props.size
  return (
    <UiEntity uiTransform={{ width: s, height: s }} uiBackground={{ textureMode: 'stretch', texture: { src: ATLAS }, uvs: iconUvs('keycap') }}>
      <Label
        uiTransform={{
          positionType: 'absolute',
          position: { top: Math.round(s * 0.12), left: Math.round(s * 0.2) },
          width: Math.round(s * 0.6),
          height: Math.round(s * 0.66)
        }}
        value={`<b>${props.label}</b>`}
        fontSize={Math.round(s * 0.5)}
        textAlign="middle-center"
        color={WHITE}
      />
    </UiEntity>
  )
}
