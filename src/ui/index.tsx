/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity, ReactEcsRenderer, ScreenInsetArea } from '@dcl/sdk/react-ecs'
import { Announce } from './Announce'
import { FightHud } from './FightHud'
import { Flash } from './Flash'
import { Letterbox } from './Letterbox'
import { PartyHud } from './PartyHud'
import { SkillBar } from './SkillBar'

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(() => (
    <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
      <ScreenInsetArea>
        <PartyHud />
        <FightHud />
        <Announce />
        <SkillBar />
      </ScreenInsetArea>
      <Letterbox />
      <Flash />
    </UiEntity>
  ))
}
