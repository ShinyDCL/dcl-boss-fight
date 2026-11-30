/** The server's log lines, marked as its own. */
export const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

const once = new Set<string>()

/** Log a line only the first time for `key` (a player's: once each, not every tick). */
export function logOnce(key: string, ...a: unknown[]) {
  if (once.has(key)) return
  once.add(key)
  log(...a)
}
