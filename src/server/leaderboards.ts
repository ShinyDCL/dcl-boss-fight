import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { Storage } from '@dcl/sdk/server'

import { BOARD_ROWS, Leaderboards, SYNC } from '../shared/schemas'
import { log, logError } from './log'
import { PLACEHOLDER } from './names'

/**
 * The lobby's leaderboards, kept in Storage: the fastest kills (each winner's best time: everyone in a winning party
 * gets the party's time, each on a row of their own) and the most knockouts (each player's count over every fight,
 * solo or in a party). One row per player on each, the top BOARD_ROWS kept; players on equal values in the order they
 * got there (a winning party's in the order recordWin is given them).
 * The boards are one scene key, read once and then written from memory after each change (the SDK sends writes to a key
 * in order). A player's knockout count is a player key, added to when they leave a party (only those knocked out
 * at least once). Storage work runs one job at a time, so a player in two parties in a row is never read and
 * written twice at once.
 */

type Row = { address: string; name: string; value: number }
type Boards = { fastest: Row[]; knockouts: Row[] }

const KEY = 'leaderboards'
const KNOCKOUTS = 'knockouts'
/** the boards once read (null until then) */
let boards: Boards | null = null
/** players' knockout counts, once read or written */
const knockouts = new Map<string, number>()
let ent: Entity
/** the Storage jobs, one after the other */
let jobs = Promise.resolve()

function job(what: string, fn: () => Promise<void>) {
  jobs = jobs.then(fn).catch((e) => logError('leaderboards: ' + what, e))
}

/** The rows of a board as stored (none when it is not a list: a key edited by hand). */
const rowsOf = (v: unknown) => (Array.isArray(v) ? (v as Row[]) : [])

/** The boards, read from Storage the first time (a failed read throws: it is tried again with the next job). */
async function load() {
  if (boards) return boards
  const got = await Storage.get<Boards>(KEY)
  boards = { fastest: rowsOf(got?.fastest), knockouts: rowsOf(got?.knockouts) }
  show(boards)
  return boards
}

/** The boards to the clients (names and values, no addresses). */
function show(b: Boards) {
  const lb = Leaderboards.getMutable(ent)
  lb.fastest = b.fastest.map((r) => ({ name: r.name, value: r.value }))
  lb.knockouts = b.knockouts.map((r) => ({ name: r.name, value: r.value }))
}

async function save(b: Boards) {
  show(b)
  if (!(await Storage.set(KEY, b))) log('leaderboards: could not save the boards')
}

/** `row` onto `rows` (`better(x, y)`: x ranks above y): a player already on it keeps only their better value (and
 * their name as it is now, once looked up). */
function place(rows: Row[], row: Row, better: (x: number, y: number) => boolean) {
  const i = rows.findIndex((r) => r.address === row.address)
  if (i >= 0) {
    if (!better(row.value, rows[i].value)) {
      if (row.name !== PLACEHOLDER) rows[i].name = row.name
      return
    }
    rows.splice(i, 1)
  }
  rows.push(row)
  rows.sort((x, y) => (better(x.value, y.value) ? -1 : better(y.value, x.value) ? 1 : 0))
  if (rows.length > BOARD_ROWS) rows.length = BOARD_ROWS
}

/** A party beat the boss in `ms`: everyone in it onto the fastest kills, on equal times in the order given. */
export function recordWin(players: { address: string; name: string }[], ms: number) {
  job('win', async () => {
    const b = await load()
    for (const p of players) place(b.fastest, { address: p.address, name: p.name, value: ms }, (x, y) => x < y)
    await save(b)
  })
}

/** A player left a party knocked out `n` times: added to their count, onto the most knockouts. */
export function recordKnockouts(address: string, name: string, n: number) {
  job('knockouts', async () => {
    const b = await load()
    // (a count set by hand may be text)
    const total = (knockouts.get(address) ?? (Number(await Storage.player.get(address, KNOCKOUTS)) || 0)) + n
    knockouts.set(address, total)
    if (!(await Storage.player.set(address, KNOCKOUTS, total))) log('leaderboards: could not save the knockouts of', address)
    place(b.knockouts, { address, name, value: total }, (x, y) => x > y)
    await save(b)
  })
}

export function initLeaderboards() {
  ent = engine.addEntity()
  Leaderboards.create(ent, { fastest: [], knockouts: [] })
  syncEntity(ent, [Leaderboards.componentId], SYNC.leaderboards)
  job('load', async () => {
    await load()
  })
}
