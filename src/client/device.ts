import { InputAction, TouchScreenControls } from '@dcl/sdk/ecs'
import { getPlatform, isMobile } from '@dcl/sdk/platform'

let phone: boolean | undefined

/** Whether the Explorer has said which device it is yet. */
export const deviceKnown = () => getPlatform() !== null

/**
 * Whether the scene runs on a phone (the mobile app): false until the Explorer says which it is (shortly after the
 * scene starts), then kept. Every difference between a phone and the desktop asks this, and only this: the screen's
 * (all of it in src/ui/device.ts) and the play's (the fight's camera: src/client/player/phoneCamera.ts; a tap on a skill
 * casting it at once: src/client/player/skills.ts).
 */
export function onPhone() {
  if (phone === undefined && deviceKnown()) phone = isMobile()
  return phone ?? false
}

/**
 * The phone app's own controls: only the joystick and jump. Its pointer (hand) button, E and the crosshair go: nothing
 * here uses them (a skill is cast by a tap on its slot: src/client/player/skills.ts; the crosshair aims with the
 * screen's middle, a phone does not aim); 1-4 and F stay hidden as by default. Called in main(), so it goes on top of
 * the app's default set; nothing on the desktop, and the app puts its own back as the player leaves the scene.
 */
export function setupPhoneControls() {
  TouchScreenControls.hide([InputAction.IA_POINTER, InputAction.IA_PRIMARY])
  TouchScreenControls.hideCrosshair()
}
