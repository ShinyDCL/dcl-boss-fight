/**
 * The HUD's look, used by every part of it (src/ui/): very light pink panels with thin navy ink outlines (EDGE) and
 * slightly rounded corners (ROUND), navy text, deep pink highlights, soft pink bars and buttons, lemon for the phase now
 * and hovered buttons, the skill slots outlined in ink too; and its pictures' atlas (ATLAS: painted to match by
 * asset_pipeline/lib/paint.py ui_atlas, which keeps its own copies of these colours) with where each picture is in it.
 */
export type Rgba = { r: number; g: number; b: number; a: number }

const c = (r: number, g: number, b: number, a = 1): Rgba => ({ r, g, b, a })

const NAVY = c(0.14, 0.08, 0.32)
const LIGHT = c(1, 0.94, 0.97)
const LEMON = c(1, 0.88, 0.3)

/** panels; text on them; highlights (headings, your name); quieter text (damage) */
export const PANEL = { ...LIGHT, a: 0.97 }
export const TEXT = NAVY
export const ACCENT = c(0.9, 0.16, 0.55)
export const DIM = c(0.42, 0.36, 0.6)
/** bars' fill and buttons; text on a button; a bar's empty part; the countdown's slot; a line under a title */
export const PINK = c(1, 0.42, 0.74)
export const WHITE = c(1, 1, 1)
export const TRACK = c(0.96, 0.84, 0.92)
export const WELL = c(1, 0.9, 0.96)
export const LINE = { ...NAVY, a: 0.2 }
/** a button hovered and pressed */
export const HOVER = LEMON
export const PRESS = c(1, 0.78, 0.2)
/** the boss's bar while shielded or immune (and the shield's announcement); the horde's red; the phase now, and one still to come (the pips); dark
 * text (the pips' numbers) */
export const LILAC = c(0.72, 0.6, 1)
export const DANGER = c(1, 0.23, 0.42)
export const NOW = LEMON
export const PIP_TODO = WHITE
export const DARK = NAVY
/** the panels' outline, and its width (UI px) */
export const OUTLINE = NAVY
export const EDGE = 2
/** a skill slot's frame while it is not aimed and while it is (src/client/player/skills.ts), and its width (UI px:
 * src/ui/SkillBar.tsx) */
export const SLOT_IDLE = NAVY
export const SLOT_AIM = ACCENT
export const SLOT_FRAME = 2
/** a cooling skill's mask; nothing; the near white round a number over a skill's icon (src/ui/parts/OutlinedNumber.tsx) */
export const SHADE = c(0.02, 0.01, 0.05, 0.7)
export const CLEAR = c(0, 0, 0, 0)
export const HALO = c(0.95, 0.93, 1)
/** the first attack's guide's pulse, between these (src/ui/Guide.tsx) */
export const PULSE_DIM = PANEL
export const PULSE_BRIGHT = { ...LEMON, a: 0.97 }
/** the announcements' sticker and text by tone: info, phase, shield, good */
export const TONES = [
  { bg: PANEL, text: NAVY },
  { bg: PINK, text: WHITE },
  { bg: LILAC, text: WHITE },
  { bg: LEMON, text: NAVY }
]
/** how far a text's solid shadow lies down and right of it (UI px: the texts over the game itself, what a hit did
 * and what one took; drawn in OUTLINE, fading faster than its text so it never shows through it) */
export const TEXT_SHADOW = { left: 2, top: 2 }
/** how round corners are (UI px) */
export const ROUND = 8

/** A bar's fill for k of it (0..1), as a share of the bar's inside (so it is full whatever its outline). */
export const fillOf = (k: number): `${number}%` => `${Math.round(Math.max(0, Math.min(1, k)) * 1000) / 10}%`
/** text sizes (UI px), from the smallest: the OUT tag; small text (the pips' numbers, damage, the horde's count, the
 * controls card's last lines, the end panel's last line); most text (the players' rows too); small headings (HOW TO
 * PLAY, PARTY, the guide's hints, LEAVE); panel titles (and the join sticker, the card's x, a cooling skill's seconds);
 * the announcements, VICTORY and the help button's ?; KNOCKED OUT (and what a hit did, what one took: over their
 * TEXT_SHADOW); the countdown's seconds
 * settled and as each pops in. (A keycap's label is half its size: src/ui/parts/Keycap.tsx.) */
export const FONT = {
  tag: 13,
  small: 16,
  body: 18,
  heading: 20,
  title: 24,
  banner: 30,
  big: 38,
  count: 64,
  countPop: 92
}

/** The HUD's pictures (512 x 256): the skills' icons along its top (128 px each), the small icons in a row under them
 * (64 px, 72 apart, from y 136). */
export const ATLAS = 'assets/scene/models/textures/ui_skills.png'

/** uvs (u along, v up from the bottom) of the atlas's part x0..x1, y0..y1 (px), mirrored left to right if asked */
function uvs(x0: number, y0: number, x1: number, y1: number, mirror = false) {
  const [u0, u1] = mirror ? [x1 / 512, x0 / 512] : [x0 / 512, x1 / 512]
  const vb = 1 - y1 / 256
  const vt = 1 - y0 / 256
  return [u0, vb, u0, vt, u1, vt, u1, vb]
}

/** Skill k's icon (shared/fight.ts SKILLS order). */
export const skillUvs = (k: number) => uvs(128 * k, 0, 128 * (k + 1), 128)
/** A small icon: the keycap, the aiming circle, the mouse, the arrow (pointing right; mirrored, left). */
export type Icon = 'keycap' | 'marker' | 'mouse' | 'arrow'
const ICONS: Icon[] = ['keycap', 'marker', 'mouse', 'arrow']
export function iconUvs(icon: Icon, mirror = false) {
  const x = 72 * ICONS.indexOf(icon)
  return uvs(x, 136, x + 64, 200, mirror)
}
