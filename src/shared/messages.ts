import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

/**
 * Clients send intent ("I stepped onto the launch pad", "I left"); the server decides what it did.
 * Reached by a static import from index.ts: registerMessages defines a component and must run before the engine
 * seals.
 */
export const Messages = {
  // client -> server
  /** join the party (sent from the launch pad's top step) */
  join: Schemas.Map({ name: Schemas.String }),
  /** leave it (stepped off the launch pad during the countdown, or walked out through the exit arch) */
  leave: Schemas.Map({})
}

export const room = registerMessages(Messages)
