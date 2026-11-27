import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

/**
 * Clients send intent ("I stepped onto the launch pad", "I left", "I cast this skill here"); the server decides what
 * it did.
 * Reached by a static import from index.ts: registerMessages defines a component and must run before the engine
 * seals.
 */
export const Messages = {
  // client -> server
  /** join the party (sent from the launch pad's top step) */
  join: Schemas.Map({ name: Schemas.String }),
  /** leave it (stepped off the launch pad during the countdown, or walked out through the exit arch) */
  leave: Schemas.Map({}),
  /** a skill (its kind: its index in shared/fight.ts SKILLS) cast at (x, z) on the floor: the server checks it and
   * lands it */
  skill: Schemas.Map({ kind: Schemas.Int, x: Schemas.Number, z: Schemas.Number }),

  // server -> client
  /** to everyone else in the party: someone cast a skill here (draw it) */
  skillCast: Schemas.Map({ kind: Schemas.Int, x: Schemas.Number, z: Schemas.Number, from: Schemas.String }),
  /** to whoever cast it: what their skill did. hit: 0 nothing, 1 the boss, 2 shielded; dmg: to the boss and amps */
  skillLand: Schemas.Map({ kind: Schemas.Int, x: Schemas.Number, z: Schemas.Number, hit: Schemas.Int, dmg: Schemas.Int }),
  /** a line for the middle of every screen in the party. tone: 0 info, 1 phase, 2 shield, 3 good, 4 bad */
  announce: Schemas.Map({ text: Schemas.String, sub: Schemas.String, tone: Schemas.Int })
}

export const room = registerMessages(Messages)
