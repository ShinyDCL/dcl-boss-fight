import { deviceKnown, onPhone } from '../client/device'
import { FONT } from './palette'

/**
 * Everything on the screen that differs between the desktop and a phone, by part of the screen: sizes (UI px), what
 * the hints say and which pieces show. The desktop's look is written out in full; the phone's lists only what it
 * changes (a phone's screen is shorter: its UI canvas is 1600x720 against the desktop's 1920x1080; no keys and no
 * mouse: a tap on a skill casts it at once, src/client/player/skills.ts). The parts read DEVICE() and never ask which
 * device it is themselves: whether it is a phone is src/client/device.ts onPhone. DEVICE() is the desktop's look until
 * the Explorer says which it is (shortly after the scene starts), then that device's, kept.
 */

/** the space inside the phone's panels above and below what they hold (the countdown's and the controls card's alike) */
const PHONE_PAD = 20

const DESKTOP = {
  /** src/ui/Help.tsx: the "?" button's size, its ? and its distance from the corner; the controls card's height and the
   * space above and below what it holds; how far its place is above the screen's middle (centred, it looked low); its
   * rows: the keys as keycaps (else the skills' icons), what they say, and the mouse's row or not */
  help: {
    button: 48,
    mark: FONT.banner,
    corner: 24,
    card: 358,
    pad: 30,
    raise: 40,
    keycaps: true,
    keysLine: 'Press 1-4 to use a skill',
    aimLine: 'Aim at the ground',
    mouseRow: true
  },
  /** src/ui/PartyHud.tsx: where the panel rests (from the top); the space above what it holds and its height counting
   * and with every raid busy; the title's line; the seconds' slot, the gaps either side of it and the seconds' own box
   * (taller than they get at the pop, so they keep to the slot's middle); the players' line; the seconds' size settled
   * and as each pops in */
  countdown: {
    top: 30,
    pad: 10,
    height: 180,
    busyHeight: 100,
    titleLine: 32,
    slotWidth: 100,
    slotHeight: 84,
    gap: 4,
    numberBox: 78,
    line: 30,
    count: FONT.count,
    countPop: FONT.countPop
  },
  /** the fight's HUD (src/ui/drivers/fightHud.ts): where the boss's panel rests (from the top: src/ui/FightHud.tsx);
   * the skill slots and, level with them, the guide's keys hint (from the bottom: src/ui/SkillBar.tsx, Guide.tsx); the
   * health bar above them (src/ui/Health.tsx); each slot's key on a keycap or not; what the keys hint says; where
   * KNOCKED OUT shows (from the top: src/ui/Health.tsx); the phase pips' numbers' own box (src/ui/FightHud.tsx: taller
   * than the pip's inside on a phone, so the number keeps to its middle) */
  fight: {
    top: 24,
    slots: 36,
    health: 146,
    keycaps: true,
    keysHint: 'Press 1-4 to use a skill',
    outTop: 420,
    pipNumber: 20
  },
  /** src/ui/panels/PartyPanel.tsx: the party panel's distance from the right and the top; the LEAVE button's, left of
   * the help button, and its height */
  party: { right: 24, top: 88, leaveRight: 88, leaveTop: 24, leaveHeight: 48 }
}

type Look = typeof DESKTOP

/** On a phone: the "?" bigger and right in the corner; the countdown flush to the top and tighter, the seconds smaller;
 * the controls card a row shorter (no mouse), the skills' icons for keys, and a little below the middle (clear of the
 * countdown and the sticker under it); the fight's HUD flush to the screen's edges, the slots without keys, KNOCKED
 * OUT in the screen's middle, LEAVE as tall as the "?" and next to it. */
const PHONE: { [K in keyof Look]?: Partial<Look[K]> } = {
  help: {
    button: 60,
    mark: FONT.big,
    corner: 0,
    card: 278,
    pad: PHONE_PAD,
    raise: -24,
    keycaps: false,
    keysLine: 'Tap a skill to cast it',
    aimLine: 'It lands on what needs hitting',
    mouseRow: false
  },
  countdown: {
    top: 0,
    pad: PHONE_PAD,
    height: 166,
    busyHeight: 102,
    titleLine: 28,
    slotWidth: 76,
    slotHeight: 60,
    numberBox: 84,
    line: 26,
    count: 44,
    countPop: 60
  },
  fight: {
    top: 0,
    slots: 0,
    health: 110,
    keycaps: false,
    keysHint: 'Tap a skill to cast it',
    outTop: 295,
    pipNumber: 30
  },
  party: { right: 0, top: 68, leaveRight: 68, leaveTop: 0, leaveHeight: 60 }
}

/** The desktop's look with the phone's changes over it, part by part. */
function phoneLook(): Look {
  const out: Record<string, object> = {}
  for (const [part, look] of Object.entries(DESKTOP)) out[part] = { ...look, ...PHONE[part as keyof Look] }
  return out as Look
}

let picked: Look | undefined

export function DEVICE(): Look {
  if (picked) return picked
  if (!deviceKnown()) return DESKTOP
  picked = onPhone() ? phoneLook() : DESKTOP
  return picked
}
