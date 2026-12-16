import { engine } from '@dcl/sdk/ecs'

/**
 * Clients write none of the synced state: all they do reaches the server as messages (shared/messages.ts), which it
 * checks itself. So every component refuses every change a client sends over the network, on any entity: the server's
 * own (the party, the boss, the members, the leaderboards...) and any a client makes up (a model, a sound or a text it
 * would put on everyone's screen). The server's own writes do not go through this.
 * Installed first thing on the server, from main() (index.ts): only once main() runs does isServer() say so (it is
 * still false while the modules load), and by then the engine is sealed, so every component the scene has is here.
 */
export function installWriteGuard() {
  for (const component of engine.componentsIter()) component.validateBeforeChange?.(() => false)
}
