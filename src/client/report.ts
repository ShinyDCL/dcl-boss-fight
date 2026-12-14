import { engine } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'

import { REPORTS, room } from '../shared/messages'

/**
 * Lines from this client for the server's log (src/server/server.ts onReport): something gone wrong here that only
 * the players would see, so it shows up in the live scene's logs too, not only in a preview's console. Each line is
 * sent once a session (up to REPORTS.max), as soon as the server can take it, and goes to this client's console too.
 */

const said = new Set<string>()
const waiting: string[] = []

/** Tell the server's log `text` (once a session: the same line again is not sent). */
export function report(text: string) {
  const line = text.slice(0, REPORTS.len)
  if (said.has(line) || said.size >= REPORTS.max) return
  said.add(line)
  console.log(line)
  waiting.push(line)
}

/** Send the lines waiting as soon as the server can take them. (One system for good, idle with none waiting: a system
 * added or removed while the others run shifts the engine's list of them, and one of them misses that frame.) */
export function setupReports() {
  engine.addSystem(function reportSystem() {
    if (!waiting.length || !isStateSyncronized()) return
    for (const text of waiting.splice(0)) void room.send('report', { text })
  })
}
