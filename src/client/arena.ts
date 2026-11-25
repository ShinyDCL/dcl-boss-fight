import {
  engine, Entity, GltfContainerLoadingState, LastWriteWinElementSetComponentDefinition, LoadingState
} from '@dcl/sdk/ecs'

import { ARENA_CONTENT } from './arenaContent'

/**
 * The arena, loaded on demand. Its entities are in the composite (names, transforms, hidden), but their models are
 * not: asset_pipeline/scene.py writes them to arenaContent.ts, so a visitor downloads the lobby alone. They are added
 * when the player steps onto the launch pad (loadArena) and removed once they are back in the lobby (unloadArena); the
 * teleport waits for them (arenaReady), so nobody lands on a floor that is not there yet.
 */

/** give up waiting for the last models after this long (a client may leave a model loading forever) */
const READY_TIMEOUT_MS = 20000

let state: 'unloaded' | 'loading' | 'ready' = 'unloaded'
let startedAt = 0
let models: Entity[] = []
const loadHooks: (() => void)[] = []
const unloadHooks: (() => void)[] = []

/** Run `fn` each time the arena's models are added (start what needs them here). */
export function onArenaLoad(fn: () => void) {
  loadHooks.push(fn)
}

/** Run `fn` just before the arena's models are removed (stop what onArenaLoad started). */
export function onArenaUnload(fn: () => void) {
  unloadHooks.push(fn)
}

export function arenaLoaded() {
  return state !== 'unloaded'
}

function component(name: string) {
  return engine.getComponent(name) as LastWriteWinElementSetComponentDefinition<unknown>
}

function run(hooks: (() => void)[]) {
  for (const fn of hooks) {
    try {
      fn()
    } catch (e) {
      console.error('[scene] arena hook failed', e)
    }
  }
}

/** Add the arena's models (out of sight: the arena stays hidden until the player is taken there). */
export function loadArena() {
  if (state !== 'unloaded') return
  models = []
  for (const name in ARENA_CONTENT) {
    const e = engine.getEntityOrNullByName(name)
    if (!e) {
      console.error('[scene] arena entity "' + name + '" missing from main.composite')
      continue
    }
    const comps = ARENA_CONTENT[name]
    for (const c in comps) component(c).createOrReplace(e, comps[c])
    if (comps['core::GltfContainer']) models.push(e)
  }
  state = 'loading'
  startedAt = Date.now()
  run(loadHooks)
}

/** Remove the arena's models (and what onArenaLoad started). */
export function unloadArena() {
  if (state === 'unloaded') return
  run(unloadHooks)
  for (const name in ARENA_CONTENT) {
    const e = engine.getEntityOrNullByName(name)
    if (!e) continue
    for (const c in ARENA_CONTENT[name]) component(c).deleteFrom(e)
  }
  models = []
  state = 'unloaded'
}

/** The arena's models are in (or failed, or took too long): safe to teleport onto. */
export function arenaReady() {
  if (state === 'loading') {
    // NOT_FOUND, FINISHED_WITH_ERROR, FINISHED: nothing more is coming
    const pending = models.filter(
      (e) => (GltfContainerLoadingState.getOrNull(e)?.currentState ?? LoadingState.UNKNOWN) < LoadingState.NOT_FOUND
    )
    const late = Date.now() - startedAt > READY_TIMEOUT_MS
    if (pending.length === 0 || late) {
      if (pending.length) console.error('[scene] arena still loading after 20 s:', pending.length, 'models')
      state = 'ready'
    }
  }
  return state === 'ready'
}
