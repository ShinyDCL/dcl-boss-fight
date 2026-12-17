// Stands in for @dcl/sdk/network on the server: every message a client sends is delivered by deliver(), every
// message the server sends is recorded.
export const AUTH_SERVER_PEER_ID = 'authoritative-server'
export const sent: { name: string; data: any; to?: string[] }[] = []
export const handlers: Record<string, ((data: any, ctx: { from: string }) => void)[]> = {}
export function isServer() {
  return true
}
export function syncEntity() {}
export function isStateSyncronized() {
  return true
}
export function registerMessages(_defs: unknown) {
  return {
    onMessage(name: string, fn: (data: any, ctx: { from: string }) => void) {
      ;(handlers[name] ||= []).push(fn)
    },
    send(name: string, data: any, opts?: { to?: string[] }) {
      sent.push({ name, data, to: opts?.to })
      return Promise.resolve()
    }
  }
}
export function deliver(name: string, data: any, from: string) {
  for (const fn of handlers[name] ?? []) fn(data, { from })
}
