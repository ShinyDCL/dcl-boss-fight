import { executeTask } from '@dcl/sdk/ecs'

/**
 * Players' names as the party shows them, looked up by wallet address in their Decentraland profile (the profile
 * service), never taken from what a client says: a modified client could name itself anyone, or slip in text styling.
 * A name not looked up yet, or of a player with no profile (a guest), shows as PLACEHOLDER.
 */

const PROFILES = 'https://peer.decentraland.org/lambdas/profile/'
export const PLACEHOLDER = 'Raver'
/** the longest name shown */
const MAX = 18
/** names already looked up, by address */
const known = new Map<string, string>()

/** A name made safe to show: no text styling tags or control characters, at most MAX letters. */
function clean(s: string) {
  return s.replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX)
}

/**
 * Look up the name of the player at `address` (lower case): `done` gets it once known, straight away when it already
 * is. A name not yet claimed shows as Decentraland shows it, with the address's last 4 characters after a #. Not
 * called at all when the lookup fails or finds no profile (it is tried again on the player's next join).
 */
export function lookUpName(address: string, done: (name: string) => void) {
  const k = known.get(address)
  if (k) return done(k)
  executeTask(async () => {
    try {
      const res = await fetch(PROFILES + address)
      if (!res.ok) {
        console.log('[SERVER] name lookup failed for', address, '- status', res.status)
        return
      }
      const json = await res.json()
      const p = json?.avatars?.[0]
      const base = typeof p?.name === 'string' ? clean(p.name) : ''
      if (!base) return
      const name = p.hasClaimedName ? base : base.slice(0, MAX - 5) + '#' + address.slice(-4)
      known.set(address, name)
      done(name)
    } catch (e) {
      console.log('[SERVER] name lookup failed for', address, e)
    }
  })
}
