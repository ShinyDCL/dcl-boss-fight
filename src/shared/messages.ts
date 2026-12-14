import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

/**
 * Clients send intent ("I stepped onto the launch pad", "I left", "I cast this skill here", "that hit me") and where
 * they are; the server decides what it did.
 * Reached by a static import from index.ts: registerMessages defines a component and must run before the engine
 * seals.
 */
export const Messages = {
  // client -> server
  /** join the party (sent from the launch pad's top step; the server looks up their name: server/names.ts) */
  join: Schemas.Map({}),
  /** leave it (stepped off the launch pad during the countdown, or walked out through the exit arch) */
  leave: Schemas.Map({}),
  /** a skill (its kind: its index in shared/fight.ts SKILLS) cast at (x, z) on the floor: the server checks it and
   * lands it */
  skill: Schemas.Map({ kind: Schemas.Int, x: Schemas.Number, z: Schemas.Number }),
  /** the boss hurt me: src 0 its attack (id: the attack's), 1 I fell through the floor, 2 one of its horde (id: which),
   * 3 its push */
  hurt: Schemas.Map({ src: Schemas.Int, id: Schemas.Int }),
  /** my way in has reached its end, the camera held on the boss (the fight starts once everyone's has) */
  ready: Schemas.Map({}),
  /** where I am (a few times a second while in the party): the server's own view of players' positions may not
   * arrive (deployed, the boss never attacked: likely it had none) */
  here: Schemas.Map({ x: Schemas.Number, y: Schemas.Number, z: Schemas.Number }),
  /** a line for the server's log: something gone wrong on this client (src/client/report.ts; at most REPORTS.max a
   * player, each cut to REPORTS.len) */
  report: Schemas.Map({ text: Schemas.String }),

  // server -> client
  /** to everyone else in the party: someone cast a skill here (draw it) */
  skillCast: Schemas.Map({ kind: Schemas.Int, x: Schemas.Number, z: Schemas.Number, from: Schemas.String }),
  /** to whoever cast it: what their skill did. hit: 0 nothing, 1 the boss, 2 shielded or
   * immune; dmg: to the boss and hearts; kills: the horde's keycaps it took out */
  skillLand: Schemas.Map({
    kind: Schemas.Int, x: Schemas.Number, z: Schemas.Number, hit: Schemas.Int, dmg: Schemas.Int, kills: Schemas.Int
  }),
  /** a line for the middle of every screen in the party. tone: 0 info, 1 phase, 2 shield, 3 good */
  announce: Schemas.Map({ text: Schemas.String, sub: Schemas.String, tone: Schemas.Int })
}

/** the most lines a player's client sends for the server's log (the server takes no more from them), and how long
 * each may be */
export const REPORTS = { max: 20, len: 300 }

export const room = registerMessages(Messages)
