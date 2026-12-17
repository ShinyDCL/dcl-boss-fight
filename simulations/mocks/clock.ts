// A fake clock and a seeded Math.random, set before the scene's modules load.
export let now = 1_700_000_000_000
export function advance(ms: number) {
  now += ms
}
Date.now = () => now
let a = Number(process.env.SEED ?? 12345) >>> 0
Math.random = () => {
  a = (a + 0x6d2b79f5) >>> 0
  let t = a
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
// the name lookup: no profile service here
;(globalThis as any).fetch = async () => ({ ok: false, status: 404, json: async () => ({}) })
