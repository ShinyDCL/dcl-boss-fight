/** The server's log lines, marked as its own. */
export const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

/** the raid that raidLog's lines are about (server.ts useRaid) */
let about = 0

/** Whose lines raidLog writes from here on. */
export function logAbout(r: number) {
  about = r
}

/** A line about raid r, its number first (several run at once). */
export const raidLogOf = (r: number, ...a: unknown[]) => log(`raid ${r + 1}:`, ...a)

/** A line about the raid being run now. */
export const raidLog = (...a: unknown[]) => raidLogOf(about, ...a)

/** the lines logOnce has written, by whom they are about */
const once = new Map<string, Set<string>>()

/** Log a line about `who` only the first time for `what` (not every tick), till forgetLogs(who). */
export function logOnce(who: string, what: string, ...a: unknown[]) {
  let done = once.get(who)
  if (!done) once.set(who, (done = new Set()))
  if (done.has(what)) return
  done.add(what)
  log(...a)
}

/** `who` has gone: their logOnce lines are written again if they come back. */
export function forgetLogs(who: string) {
  once.delete(who)
}

/** a failure is logged once in this long (ms) for each place it happens in, with how many more there were */
const ERROR_MS = 10000
const failed = new Map<string, { at: number; more: number }>()

/** A failure in `where` (a message handler, a raid's tick): logged, though not every frame if it keeps failing. */
export function logError(where: string, e: unknown) {
  const t = Date.now()
  const f = failed.get(where)
  if (f && t - f.at < ERROR_MS) {
    f.more++
    return
  }
  const more = f?.more ? ` (and ${f.more} more times since it was last logged)` : ''
  console.error('[SERVER] ' + where + ' failed' + more, e)
  failed.set(where, { at: t, more: 0 })
}
