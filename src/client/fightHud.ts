import { engine, PointerLock } from '@dcl/sdk/ecs'
import { isMobile } from '@dcl/sdk/platform'

import { FIGHT_TIMING } from '../shared/fight'
import { Phase, inArenaPhase, isCombat } from '../shared/schemas'
import { state as announce } from '../ui/Announce'
import { state as hud } from '../ui/FightHud'
import { dropping } from './drop'
import { currentPlace } from './places'
import { boss, inParty, party, serverNow } from './state'

/**
 * Drives the fight's HUD (src/ui/FightHud.tsx: the boss's health, the phase, the time left, the aim hint) and the
 * announcements (src/ui/Announce.tsx: shown for a few seconds each, coloured by tone).
 */

const BAR_PX = 600
const ANNOUNCE_MS = 3200
const PHASE: Record<number, string> = {
  [Phase.INTRO]: 'WAKING UP',
  [Phase.P1]: 'PHASE 1',
  [Phase.P2]: 'PHASE 2',
  [Phase.P3]: 'PHASE 3',
  [Phase.VICTORY]: 'DOWN!',
  [Phase.DEFEAT]: "TIME'S UP"
}
/** an announcement's colour by tone: info, phase, shield, good, bad */
const TONES = [
  { r: 1, g: 1, b: 1, a: 1 },
  { r: 1, g: 0.55, b: 0.85, a: 1 },
  { r: 0.75, g: 0.62, b: 1, a: 1 },
  { r: 1, g: 0.9, b: 0.4, a: 1 },
  { r: 1, g: 0.4, b: 0.5, a: 1 }
]
const PINK = { r: 1, g: 0.42, b: 0.74, a: 1 }
const LILAC = { r: 0.72, g: 0.6, b: 1, a: 1 }

let announceUntil = 0

/** Show a line across the middle of the screen for a few seconds. */
export function showAnnounce(text: string, sub: string, tone: number) {
  announce.text = text
  announce.sub = sub
  announce.color = TONES[tone] ?? TONES[0]
  announce.hidden = false
  announceUntil = Date.now() + ANNOUNCE_MS
}

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

export function setupFightHud() {
  engine.addSystem(function fightHudSystem() {
    if (!announce.hidden && Date.now() > announceUntil) announce.hidden = true
    const p = party()
    const ph = (p?.phase ?? Phase.IDLE) as Phase
    // (not during the drop: the cinematic has the screen)
    const show = !!p && inArenaPhase(ph) && inParty() && currentPlace() === 'arena' && !dropping()
    hud.hidden = !show
    if (!show || !p) {
      hud.hintHidden = true
      return
    }
    const b = boss()
    hud.fillPx = b && b.maxHp > 0 ? Math.max(0, Math.round((BAR_PX * b.hp) / b.maxHp)) : BAR_PX
    hud.fillColor = b?.shielded ? LILAC : PINK
    hud.phase = PHASE[ph] ?? ''
    hud.timeLeft = isCombat(ph) ? mmss(p.deadline - serverNow()) : ph === Phase.INTRO ? mmss(FIGHT_TIMING.fightMs) : ''
    const locked = PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked ?? true
    hud.hintHidden = !isCombat(ph) || locked || isMobile()
  })
}
