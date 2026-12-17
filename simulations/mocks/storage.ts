// Stands in for @dcl/sdk/server's Storage: an in-memory store (values kept as JSON, like the real one), each call taking a
// few turns to answer, with failures on demand; counts how many calls are in flight at once.
export const store = { scene: new Map<string, string>(), player: new Map<string, string>() }
export const ctl = { failGets: 0, failSets: 0, inFlight: 0, maxInFlight: 0, calls: 0 }

async function call<T>(fn: () => T): Promise<T> {
  ctl.calls++
  ctl.inFlight++
  ctl.maxInFlight = Math.max(ctl.maxInFlight, ctl.inFlight)
  for (let i = 0; i < 3; i++) await null
  try {
    return fn()
  } finally {
    ctl.inFlight--
  }
}
const read = (m: Map<string, string>, k: string) =>
  call(() => {
    if (ctl.failGets > 0) {
      ctl.failGets--
      throw new Error('storage read failed (mock)')
    }
    const v = m.get(k)
    return v === undefined ? null : JSON.parse(v)
  })
const write = (m: Map<string, string>, k: string, v: unknown) =>
  call(() => {
    if (ctl.failSets > 0) {
      ctl.failSets--
      return false
    }
    m.set(k, JSON.stringify(v))
    return true
  })

export const Storage = {
  get: (k: string) => read(store.scene, k),
  set: (k: string, v: unknown) => write(store.scene, k, v),
  player: {
    get: (a: string, k: string) => read(store.player, a + '/' + k),
    set: (a: string, k: string, v: unknown) => write(store.player, a + '/' + k, v)
  }
}
