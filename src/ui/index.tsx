/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity, ReactEcsRenderer, ScreenInsetArea } from '@dcl/sdk/react-ecs'
import { Announce } from './Announce'
import { FightHud } from './FightHud'
import { Flash } from './Flash'
import { Health } from './Health'
import { Help } from './Help'
import { HordeHud } from './HordeHud'
import { Letterbox } from './Letterbox'
import { PartyHud } from './PartyHud'
import { Screen } from './Screen'
import { SkillBar } from './SkillBar'

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(() => (
    <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
      <Screen />
      <ScreenInsetArea>
        <PartyHud />
        <Announce />
        <HordeHud />
        <FightHud />
        <SkillBar />
        <Health />
        <Help />
      </ScreenInsetArea>
      <Letterbox />
      <Flash />
    </UiEntity>
  ))
}
