/** Small helpers the server and the clients share. */

/** Eases 0..1 in and out (slow at both ends). */
export const smoothstep = (k: number) => k * k * (3 - 2 * k)

/** A time in ms as m:ss (whole seconds, rounded down). */
export function minSec(ms: number) {
  const s = Math.floor(Math.max(0, ms) / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
