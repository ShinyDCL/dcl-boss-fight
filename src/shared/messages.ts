import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

/**
 * Clients send intent ("I stepped onto the launch pad", "I left", "I shot along this ray"); the server decides what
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
  /** a shot fired from the camera (o) along d: the server decides what it hit */
  shoot: Schemas.Map({
    ox: Schemas.Number, oy: Schemas.Number, oz: Schemas.Number,
    dx: Schemas.Number, dy: Schemas.Number, dz: Schemas.Number
  }),

  // server -> client
  /** to the shooter: what their shot did. kind: 0 body, 1 heart, 2 amp, 3 shielded (no damage) */
  bossHit: Schemas.Map({ dmg: Schemas.Int, kind: Schemas.Int, x: Schemas.Number, y: Schemas.Number, z: Schemas.Number }),
  /** to everyone else in the party: draw someone's shot */
  bolt: Schemas.Map({
    x0: Schemas.Number, y0: Schemas.Number, z0: Schemas.Number,
    x1: Schemas.Number, y1: Schemas.Number, z1: Schemas.Number,
    from: Schemas.String
  }),
  /** a line for the middle of every screen in the party. tone: 0 info, 1 phase, 2 shield, 3 good, 4 bad */
  announce: Schemas.Map({ text: Schemas.String, sub: Schemas.String, tone: Schemas.Int })
}

export const room = registerMessages(Messages)
