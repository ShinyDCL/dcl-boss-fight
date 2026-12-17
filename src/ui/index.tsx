/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity, ReactEcsRenderer, ScreenInsetArea } from '@dcl/sdk/react-ecs'
import { Announce } from './Announce'
import { DamageHud } from './DamageHud'
import { setupDamageHud } from './drivers/damageHud'
import { setupFightHud } from './drivers/fightHud'
import { setupGuideHud } from './drivers/guideHud'
import { setupHelpHud } from './drivers/helpHud'
import { setupPartyHud } from './drivers/partyHud'
import { FightHud } from './FightHud'
import { Flash } from './Flash'
import { Guide } from './Guide'
import { Health } from './Health'
import { Help } from './Help'
import { HordeHud } from './HordeHud'
import { Letterbox } from './Letterbox'
import { PartyHud } from './PartyHud'
import { setupEndPanel } from './panels/EndPanel'
import { setupPartyPanel } from './panels/PartyPanel'
import { Screen } from './Screen'
import { SkillBar } from './SkillBar'

/** The screen's UI: its parts drawn here, what fills them in (drivers/), and the panels with a row per player (panels/,
 * mounted on their own). It spans the whole screen (screenInset 'none'), so the washes (Screen, Letterbox, Flash) reach
 * a phone's very edges; the HUD keeps inside the device's safe area (ScreenInsetArea: clear of notch and corners), as
 * do the panels (their renderers' default inset, 'device'). */
export function setupUi() {
  ReactEcsRenderer.setUiRenderer(
    () => (
      <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
        <Screen />
        <ScreenInsetArea>
          <PartyHud />
          <Announce />
          <HordeHud />
          <FightHud />
          <SkillBar />
          <Health />
          <Guide />
          <Help />
        </ScreenInsetArea>
        <DamageHud />
        <Letterbox />
        <Flash />
      </UiEntity>
    ),
    { screenInset: 'none' }
  )
  setupPartyHud()
  setupFightHud()
  setupDamageHud()
  setupHelpHud()
  setupGuideHud()
  setupPartyPanel()
  setupEndPanel()
}
