/**
 * The HUD's one motion: everything on the screen that comes and goes (the countdown and its sticker, the controls
 * card, the boss's panel, the skill slots, the health bar, the party panel, the horde's panel, the announcements, the
 * first attack's guide, KNOCKED OUT, the round's end) takes the same time to come (MOTION.inMs) and the same, a little
 * shorter, to go (outMs), on the same curve: easing out as it comes, and the curve run back as it goes (easing in), so
 * turning round half way it carries on from where it is. The panels at the screen's edges slide in from beyond them;
 * the rest fade in drifting the last MOTION.drift UI px into place.
 */
export const MOTION = { inMs: 250, outMs: 200, drift: 14 }

/** The curve (0..1 along the time to 0..1 of the way): easing out. */
export const easeOut = (k: number) => 1 - (1 - k) * (1 - k) * (1 - k)

/** A value from `a` to `b`, `k` of the way, to the UI px. */
export const lerpPx = (a: number, b: number, k: number) => Math.round(a + (b - a) * k)

/** An opacity (0..1), to the hundredth (the UI redraws less). */
export const alpha = (k: number) => Math.round(k * 100) / 100

/** Something that comes and goes: `step` it every frame with whether it should be shown; `k` is how far in it is
 * (0..1, along the curve), `gone` whether it is all the way out. */
export class Shown {
  private t = 0
  k = 0
  gone = true

  step(on: boolean, dt: number) {
    const ms = dt * 1000
    this.t = on ? Math.min(1, this.t + ms / MOTION.inMs) : Math.max(0, this.t - ms / MOTION.outMs)
    this.k = easeOut(this.t)
    this.gone = this.t === 0
    return this.k
  }

  /** At once all the way in or out (a swap, or a screen that changed under it). */
  set(on: boolean) {
    this.t = on ? 1 : 0
    this.k = this.t
    this.gone = !on
  }
}
