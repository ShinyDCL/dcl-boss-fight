// The leaderboards (src/server/leaderboards.ts) on a fake Storage: what is saved and shown after wins and knockouts,
// ties, players already on a board, more players than rows, a failed first read, a failed write, values set by hand,
// back-to-back jobs for one player, the order of equal times (a party's as given, a later party's under it).
import { engine } from '@dcl/sdk/ecs'
import { ctl, store } from '../mocks/storage'
import { BOARD_ROWS, Leaderboards } from '@src/shared/schemas'
import { initLeaderboards, recordKnockouts, recordWin } from '@src/server/leaderboards'

let fails = 0
const ok = (c: boolean, ...a: unknown[]) => {
  if (!c) {
    fails++
    real('  FAIL', ...a)
  }
}
const logs: string[] = []
const real = console.log
console.log = console.error = (...a: unknown[]) => {
  logs.push(a.map(String).join(' '))
}
const say = (...a: unknown[]) => real(...a)
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setTimeout(r, 0))
}
type Row = { address: string; name: string; value: number }
const saved = () => JSON.parse(store.scene.get('leaderboards') ?? 'null') as { fastest: Row[]; knockouts: Row[] } | null
const shown = () => {
  for (const [, lb] of engine.getEntitiesWith(Leaderboards)) return lb
  throw new Error('no Leaderboards')
}
const ko = (a: string) => JSON.parse(store.player.get(a + '/knockouts') ?? 'null')
const addr = (i: number) => '0x' + i.toString(16).padStart(40, '0')
const P = (i: number, name = 'P' + i) => ({ address: addr(i), name })

/** Every board's rule: at most BOARD_ROWS, one row per player, best first; shown = saved without addresses. */
function rules(label: string) {
  const s = saved()
  if (!s) return
  for (const [k, rows, asc] of [['fastest', s.fastest, true], ['knockouts', s.knockouts, false]] as const) {
    ok(rows.length <= BOARD_ROWS, label, k, 'over', BOARD_ROWS, 'rows')
    ok(new Set(rows.map((r) => r.address)).size === rows.length, label, k, 'a player twice')
    ok(rows.every((r, i) => i === 0 || (asc ? rows[i - 1].value <= r.value : rows[i - 1].value >= r.value)), label, k, 'out of order')
    const sh = shown()[k]
    ok(JSON.stringify(sh) === JSON.stringify(rows.map((r) => ({ name: r.name, value: r.value }))), label, k, 'shown differs from saved')
  }
}

async function main() {
  // stored before the server starts: a board from an earlier run, a knockouts board edited by hand into nonsense,
  // a player's count set by hand as text; and the first read fails
  store.scene.set('leaderboards', JSON.stringify({
    fastest: [{ address: addr(90), name: 'Old1', value: 150000 }, { address: addr(91), name: 'Old2', value: 400000 }],
    knockouts: 'oops'
  }))
  store.player.set(addr(1) + '/knockouts', JSON.stringify('5'))
  ctl.failGets = 1
  initLeaderboards()
  await settle()
  say('1. first read fails')
  ok(logs.some((l) => l.includes('leaderboards: load')), 'the failed read not logged')
  ok(shown().fastest.length === 0, 'something shown before the boards were read')
  ok(saved()!.fastest.length === 2, 'the stored boards touched after a failed read')

  say('2. a party of three wins: one time, a row each (and the old rows kept)')
  recordWin([P(1), P(2), P(3)], 200000)
  await settle()
  let s = saved()!
  ok(s.fastest.length === 5, 'rows', s.fastest.length)
  ok(s.fastest.filter((r) => r.value === 200000).length === 3, 'the party not all on 200000')
  ok(s.fastest[0].name === 'Old1' && s.fastest[4].name === 'Old2', 'the old rows lost or out of place')
  ok(s.fastest.slice(1, 4).map((r) => r.name).join() === 'P1,P2,P3', 'the party not in the order given', s.fastest)
  ok(Array.isArray(s.knockouts) && s.knockouts.length === 0, 'the hand-edited knockouts board not reset')
  rules('2')

  say('3. a slower win: rows kept; a faster one: moved up; a placeholder name keeps the real one')
  recordWin([P(1, 'P1-renamed'), P(2, 'Raver')], 250000)
  await settle()
  s = saved()!
  const row = (a: number) => s.fastest.find((r) => r.address === addr(a))
  ok(row(1)?.value === 200000 && row(1)?.name === 'P1-renamed', 'a slower win changed the time, or the name stayed old', row(1))
  ok(row(2)?.name === 'P2', 'a placeholder name replaced a real one', row(2))
  recordWin([P(3)], 100000)
  await settle()
  s = saved()!
  ok(s.fastest[0].address === addr(3) && s.fastest[0].value === 100000, 'a faster win not on top')
  ok(s.fastest.filter((r) => r.address === addr(3)).length === 1, 'a faster win left the old row')
  rules('3')

  say('4. more players than rows: the best kept')
  for (let i = 10; i < 25; i++) recordWin([P(i)], 120000 + (i % 7) * 30000)
  await settle()
  s = saved()!
  ok(s.fastest.length === BOARD_ROWS, 'rows', s.fastest.length)
  ok(s.fastest[0].address === addr(3), 'the fastest lost')
  ok(!s.fastest.some((r) => r.name === 'Old2'), 'a slow row kept over faster ones')
  rules('4')

  say('5. knockouts: a count stored as text, back-to-back parties, many players')
  recordKnockouts(addr(1), 'P1', 2)
  recordKnockouts(addr(1), 'P1', 1)
  recordKnockouts(addr(1), 'P1', 3)
  await settle()
  ok(ko(addr(1)) === 11, 'the count is', ko(addr(1)), 'not 5 + 2 + 1 + 3')
  ok(saved()!.knockouts.length === 1 && saved()!.knockouts[0].value === 11, 'the board row', saved()!.knockouts)
  for (let i = 30; i < 45; i++) recordKnockouts(addr(i), 'K' + i, i - 29)
  await settle()
  s = saved()!
  ok(s.knockouts.length === BOARD_ROWS, 'rows', s.knockouts.length)
  ok(s.knockouts[0].value === 15 && s.knockouts[0].address === addr(44), 'not the most on top', s.knockouts[0])
  ok(s.knockouts.some((r) => r.address === addr(1)), 'P1 (11) dropped while counts under it stay')
  ok(ko(addr(30)) === 1, 'a count off the board not saved')
  rules('5')

  say('6. a failed write: logged, still shown, saved with the next change')
  ctl.failSets = 1
  recordWin([P(50)], 90000)
  await settle()
  ok(logs.some((l) => l.includes('could not save the boards')), 'the failed write not logged')
  ok(shown().fastest[0].value === 90000, 'not shown after a failed write')
  ok(saved()!.fastest[0].value !== 90000, 'the mock saved a failed write')
  recordKnockouts(addr(31), 'K31', 1)
  await settle()
  ok(saved()!.fastest[0].value === 90000, 'not saved with the next change')
  rules('6')

  say('7. a failed player read: that job dropped (logged), nothing else hurt')
  ctl.failGets = 1
  recordKnockouts(addr(60), 'K60', 4)
  recordWin([P(61)], 95000)
  await settle()
  ok(ko(addr(60)) === null, 'a count saved without reading it')
  ok(saved()!.fastest.some((r) => r.address === addr(61)), 'the next job lost too')
  rules('7')

  say('8. equal times: a party in the order given, a later party with the same time under it')
  recordWin([P(82), P(80), P(81)], 50000)
  recordWin([P(83)], 50000)
  await settle()
  s = saved()!
  ok(s.fastest.slice(0, 4).map((r) => r.name).join() === 'P82,P80,P81,P83', 'equal times out of order', s.fastest.slice(0, 4))
  rules('8')

  ok(ctl.maxInFlight === 1, 'Storage calls in flight at once:', ctl.maxInFlight)
  say(`  Storage calls ${ctl.calls}, at most ${ctl.maxInFlight} at once`)
  say(fails ? `\n${fails} FAILED` : '\nall leaderboard checks passed')
  process.exitCode = fails ? 1 : 0
}
void main()
