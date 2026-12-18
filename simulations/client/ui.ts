// The UI simulation: the scene's real UI (src/ui: its parts, drivers and panels) run headless against a fake game
// (fakes/client.ts), frame by frame on a fake clock. Checks what the drivers put on the screen as the game moves on
// (lobby countdown, controls card, fight HUD, horde, announcements, first-fight hints, end panel: a player leaving still
// on it), then lays out every screen and checks text fit, centring, overlaps, things off the screen: as the desktop
// (1920x1080), or with SIM_PLATFORM=mobile as a phone (1600x720, the phone's look: src/ui/device.ts), with the phone's
// own placements checked; UI_VARIANT=castfirst: a cast before any hint showed.
import '../mocks/clock'
import { advance } from '../mocks/clock'
import { engine, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { deliver } from '../mocks/network'
import { game } from '../fakes/client'
import { renderers } from '../mocks/react'
import { Issue, Node, check, expand, layout, painted, plain, walk } from './ui_layout'
import { setupUi } from '@src/ui/index'
import { state as announce } from '@src/ui/Announce'
import { state as fight } from '@src/ui/FightHud'
import { state as guide } from '@src/ui/Guide'
import { state as health } from '@src/ui/Health'
import { state as help } from '@src/ui/Help'
import { state as horde } from '@src/ui/HordeHud'
import { state as partyHud } from '@src/ui/PartyHud'
import { state as bar } from '@src/ui/SkillBar'
import { DANGER, LILAC, NOW, PINK, PIP_TODO, fillOf } from '@src/ui/palette'
import { FIGHT_TIMING } from '@src/shared/fight'
import { LAUNCH_PAD } from '@src/shared/layout'
import { Phase, TIMING } from '@src/shared/schemas'
import { DEVICE } from '@src/ui/device'
import { MOTION } from '@src/ui/motion'
import { SAID, tell } from '../mocks/platform'

const variant = process.env.UI_VARIANT ?? ''
let fails = 0
let phoneChecks = 0
function ok(cond: unknown, ...msg: unknown[]) {
  if (String(msg[0]).startsWith('phone:')) phoneChecks++
  if (!cond) {
    fails++
    console.log('  FAIL', ...msg)
  }
}
const FRAME = 1000 / 30
let simMs = 0
async function frame() {
  advance(FRAME)
  simMs += FRAME
  await engine.update(FRAME / 1000)
}
async function step(ms: number) {
  for (let t = 0; t < ms; t += FRAME) await frame()
}
/** frames until cond holds (ms taken), or a failure past maxMs */
async function until(cond: () => boolean, maxMs: number, label: string) {
  let t = 0
  while (!cond()) {
    if (t > maxMs) {
      ok(false, 'timed out:', label)
      return -1
    }
    await frame()
    t += FRAME
  }
  return Math.round(t)
}
type Rgb = { r: number; g: number; b: number }
const same = (a: Rgb, b: Rgb) => a.r === b.r && a.g === b.g && a.b === b.b

// the player: on the launch pad or by it
const ON_PAD = Vector3.create(LAUNCH_PAD.x, LAUNCH_PAD.top, LAUNCH_PAD.z)
const OFF_PAD = Vector3.create(LAUNCH_PAD.x + 30, LAUNCH_PAD.top, LAUNCH_PAD.z)
Transform.createOrReplace(engine.PlayerEntity, { position: OFF_PAD })
const standAt = (p: Vector3) => (Transform.getMutable(engine.PlayerEntity).position = { ...p })

const NAMES = ['Megapawsome', 'xX_KeyMasher_Xx', 'Bo', 'Stephanie_Long_Name', 'Raver', 'Lyra Nightsky', 'avarageuser', 'PortableWalrus', 'Mapple']
function members(n: number) {
  return NAMES.slice(0, n).map((name, i) => ({
    name, address: i === 1 ? '0xme' : '0x' + i, hp: [100, 35, 0, 80, 100, 60, 100, 10, 100][i], outUntil: i === 2 ? Date.now() + 5000 : 0,
    damage: [12840, 9020, 455, 23000, 7, 1500, 300, 99999, 64][i], raid: 0, shieldUntil: 0
  }))
}

// --- screens: every renderer laid out, checked ------------------------------------------------------------------
const screens: { label: string; issues: Issue[] }[] = []
function screen(label: string, skip: string[] = ['Screen', 'Letterbox', 'Flash']) {
  for (const [W, H, dev] of SAID === 'mobile' ? ([[1600, 720, 'mobile']] as const) : ([[1920, 1080, 'desktop']] as const)) {
    const roots: Node[] = renderers.flatMap((r) => expand(r.fn(), 'main'))
    layout(roots, W, H)
    screens.push({ label: label + ' (' + dev + ')', issues: check(roots, W, H, skip) })
  }
}
/** what is shown now, by part */
function shownParts() {
  const roots: Node[] = renderers.flatMap((r) => expand(r.fn(), 'main'))
  const seen = (n: Node) => painted(n) || (n.kind === 'label' && plain(String(n.props.value ?? '')).text.trim() !== '')
  return [...new Set(roots.flatMap((r) => [...walk(r)]).filter(seen).map((n) => n.comp))].filter((c) => !['root', 'main', 'Screen', 'Letterbox', 'Flash'].includes(c))
}

// --- the phone's own placements --------------------------------------------------------------------------------
/** the screen laid out as now, every node */
function laidOut() {
  const roots: Node[] = renderers.flatMap((r) => expand(r.fn(), 'main'))
  layout(roots, 1600, 720)
  return roots.flatMap((r) => [...walk(r)])
}
const textOf = (n: Node) => plain(String(n.props.value ?? '')).text
/** the box holding a label that says `text` (in part `comp`), and the label */
function boxOf(all: Node[], comp: string, text: string) {
  for (const n of all) {
    if (n.comp !== comp || n.kind !== 'entity') continue
    const l = n.children.find((c) => c.kind === 'label' && textOf(c) === text)
    if (l) return { box: n, label: l }
  }
  return null
}
const midY = (n: Node) => n.y + n.h / 2
const near = (a: number, b: number, d = 0.5) => Math.abs(a - b) <= d
function phoneLobby() {
  const all = laidOut()
  const D = DEVICE()
  const q = boxOf(all, 'Help', '?')
  ok(q && q.box.w === 60 && near(q.box.x + q.box.w, 1600) && near(q.box.y, 0), 'phone: the ? 60 px, right in the corner', q && [q.box.x, q.box.y, q.box.w])
  const slot = boxOf(all, 'PartyHud', partyHud.seconds)
  ok(slot && near(midY(slot.label), midY(slot.box)), 'phone: the seconds centred on their slot', slot && midY(slot.label) - midY(slot.box))
  ok(slot && slot.label.h >= D.countdown.countPop * 1.3, 'phone: the seconds\' box taller than they get at the pop', slot?.label.h)
  const panel = all.find((n) => n.comp === 'PartyHud' && painted(n))
  ok(panel && near(panel.y, 0), 'phone: the countdown flush to the top', panel?.y)
  const help = all.filter((n) => n.comp === 'Help' && painted(n)).find((n) => n.w === 558)
  if (help) {
    const texts = [...walk(help)].filter((n) => n.kind === 'label').map(textOf)
    ok(texts.includes('Tap a skill to cast it') && texts.includes('It lands on what needs hitting') && !texts.includes('Click to cast'), 'phone: the card says tap, no click', texts.join(' | '))
    ok(![...walk(help)].some((n) => n.path.includes('Keycap')), 'phone: no keycaps on the card')
    const pads = [...walk(help)].filter((n) => n.kind === 'label')
    ok(near(pads[1].y - help.y, D.help.pad + 2, 0.5) || pads.some((l) => near(l.y - help.y, D.help.pad + 2)), 'phone: the card\'s padding as the countdown\'s')
  }
}
function phoneFight(knocked: boolean) {
  const all = laidOut()
  const boss = all.find((n) => n.comp === 'FightHud' && painted(n))
  ok(boss && near(boss.y, 0), 'phone: the boss\'s panel flush to the top', boss?.y)
  const slots = all.filter((n) => n.comp === 'SkillBar' && painted(n))
  if (slots.length) {
    ok(near(Math.max(...slots.map((n) => n.y + n.h)), 720), 'phone: the slots flush to the bottom')
    ok(!slots.some((n) => n.path.includes('Keycap')) && !all.some((n) => n.comp === 'SkillBar' && n.path.includes('Keycap')), 'phone: no keycaps on the slots')
  }
  const leave = boxOf(all, 'PartyPanel', 'LEAVE')
  const q = boxOf(all, 'Help', '?')
  ok(leave && leave.box.h === 60 && near(leave.box.y, 0), 'phone: LEAVE as tall as the ?, flush to the top', leave && [leave.box.y, leave.box.h])
  ok(leave && q && near(q.box.x - (leave.box.x + leave.box.w), 8), 'phone: LEAVE 8 px left of the ?', leave && q && q.box.x - (leave.box.x + leave.box.w))
  const party = boxOf(all, 'PartyPanel', 'PARTY')
  const partyPanel = all.find((n) => n.comp === 'PartyPanel' && painted(n) && n.w === 330)
  ok(partyPanel && near(partyPanel.x + partyPanel.w, 1600) && near(partyPanel.y, 68), 'phone: the party panel flush right, under LEAVE', partyPanel && [partyPanel.x + partyPanel.w, partyPanel.y], !!party)
  for (const k of ['1', '2', '3']) {
    const pip = boxOf(all, 'FightHud', k)
    ok(pip && near(midY(pip.label), midY(pip.box)) && pip.label.h > pip.box.h - 4, 'phone: pip ' + k + ' number centred, its box taller', pip && [midY(pip.label) - midY(pip.box), pip.label.h])
  }
  if (knocked) {
    const out = all.filter((n) => n.comp === 'Health' && painted(n)).find((n) => [...walk(n)].some((c) => textOf(c) === 'KNOCKED OUT'))
    ok(out && near(midY(out), 360, 1), 'phone: KNOCKED OUT in the screen\'s middle', out && midY(out))
    const bar = all.filter((n) => n.comp === 'Health' && painted(n)).find((n) => n.w === 260)
    ok(out && bar && out.y + out.h < bar.y, 'phone: KNOCKED OUT clear of the health bar', out && bar && [out.y + out.h, bar.y])
  }
}

async function main() {
  setupUi()
  tell()
  ok(renderers.length === 3, 'renderers: the main one and the two panels, got', renderers.length)
  await step(200)
  ok(shownParts().join() === 'Help', 'idle lobby shows only the help button, shows', shownParts().join())
  screen('lobby, idle')

  // fillOf: every bar's fill
  ok(fillOf(1) === '100%' && fillOf(0) === '0%' && fillOf(2 / 3) === '66.7%' && fillOf(-1) === '0%' && fillOf(5) === '100%', 'fillOf', fillOf(2 / 3))

  console.log('1. the lobby countdown')
  const t0 = Date.now()
  game.party = { raid: 0, phase: Phase.COUNTDOWN, phaseStartedAt: t0, runId: 1, fightStartedAt: 0, goAt: 0, endsAt: t0 + 20000, skies: [3, 0, 4] }
  game.members = members(1)
  await frame()
  ok(!partyHud.hidden, 'countdown shown to someone in the lobby')
  ok(partyHud.seconds === '20', 'starts at 20, shows', partyHud.seconds)
  ok(!partyHud.joinHidden, 'join sticker shown off the pad')
  const slid = await until(() => partyHud.top === DEVICE().countdown.top, 2000, 'countdown slides in')
  console.log(`  slides in in ${slid} ms`)
  // seconds count down, each popping in and settling
  const seen: string[] = []
  for (let i = 0; i < 4; i++) {
    const s = partyHud.seconds
    seen.push(s)
    await until(() => partyHud.seconds !== s, 1100, 'next second')
    ok(partyHud.size > DEVICE().countdown.count + 8, 'a new second pops in large, size', partyHud.size)
    await step(300)
    ok(partyHud.size === DEVICE().countdown.count, 'and settles, size', partyHud.size)
  }
  console.log('  seconds seen', seen.join(' '))
  // stepping on: the sticker goes at once (before the server: fading out), then joined: the card opens
  standAt(ON_PAD)
  await until(() => partyHud.joinHidden, MOTION.outMs + 50, 'join sticker gone as they step on (faded out)')
  game.inParty = true
  game.members = members(2)
  await frame()
  ok(help.open, 'card asked open on joining')
  const opened = await until(() => help.cardOpacity === 1 && !help.cardHidden, 500, 'card opens')
  console.log(`  card opens in ${opened} ms; players line: "${partyHud.players}"`)
  ok(partyHud.players.includes("You're in"), 'players line says you are in')
  screen('lobby, countdown, joined, card open')
  if (SAID === 'mobile') phoneLobby()
  // stepping off: the card closes
  game.inParty = false
  standAt(OFF_PAD)
  await frame()
  ok(!help.open, 'card asked closed on leaving')
  const closed = await until(() => help.cardHidden, 500, 'card closes')
  console.log(`  card closes in ${closed} ms`)
  screen('lobby, countdown, not joined')
  // the countdown's end with no endsAt (an old server): from phaseStartedAt
  game.party.endsAt = 0
  await frame()
  ok(partyHud.seconds === String(Math.ceil((t0 + TIMING.countdownMs - Date.now()) / 1000)), 'no endsAt: the plain countdown, shows', partyHud.seconds)
  // every raid busy: said to whoever steps on
  game.party = null
  game.shownRaid = -1
  standAt(ON_PAD)
  await frame()
  ok(partyHud.busy && !partyHud.hidden, 'every raid busy: BUSY on the pad')
  await step(800)
  screen('lobby, every raid busy')
  standAt(OFF_PAD)
  await until(() => partyHud.hidden, MOTION.outMs + 50, 'busy panel gone off the pad (faded out)')
  game.shownRaid = 0

  console.log('2. joined, then the drop')
  game.party = { raid: 0, phase: Phase.COUNTDOWN, phaseStartedAt: Date.now(), runId: 2, fightStartedAt: 0, goAt: 0, endsAt: Date.now() + 9000, skies: [4, 2, 1] }
  game.inParty = true
  game.members = members(4)
  standAt(ON_PAD)
  await step(400)
  ok(help.open, 'card open in the countdown')
  game.party.phase = Phase.INTRO
  game.place = 'arena'
  game.dropping = true
  await frame()
  ok(help.hidden && !help.open, 'help button hidden and card closed during the drop')
  await until(() => partyHud.hidden, MOTION.outMs + 50, 'countdown gone in the arena (faded out)')
  ok(fight.hidden, 'no fight HUD during the drop')
  await step(1000)
  ok(shownParts().length === 0, 'nothing on the screen during the drop, shows', shownParts().join())

  console.log('3. the fight HUD')
  game.dropping = false
  game.party.phase = Phase.P1
  game.party.fightStartedAt = Date.now()
  game.boss = { raid: 0, hp: 3000, maxHp: 3000, shielded: false, immune: false, pushAt: 0, pushX: 0, pushZ: 0 }
  game.inFight = true
  await frame()
  ok(!help.hidden, 'help button back after the drop')
  const F = DEVICE().fight
  const hudIn = await until(() => fight.top === F.top && bar.bottom === F.slots && health.bottom === F.health, 3000, 'HUD slides in')
  console.log(`  slides in in ${hudIn} ms`)
  ok(fight.fill === '100%', 'boss bar full at full health:', fight.fill)
  ok(same(fight.pips[0], NOW) && same(fight.pips[1], PIP_TODO), 'phase 1 pips')
  game.boss.hp = 2000
  game.party.phase = Phase.P2
  await frame()
  ok(fight.fill === '66.7%', 'two thirds:', fight.fill)
  ok(same(fight.pips[0], PINK) && same(fight.pips[1], NOW) && same(fight.pips[2], PIP_TODO), 'phase 2 pips')
  game.boss.shielded = true
  await frame()
  ok(same(fight.fillColor, LILAC), 'shielded: lilac')
  game.boss.shielded = false
  game.boss.immune = true
  await frame()
  ok(same(fight.fillColor, LILAC), 'immune: lilac')
  // the horde: under the boss's panel
  game.horde = { raid: 0, active: true, xs: Array(16).fill(0), zs: Array(16).fill(0), alive: Array.from({ length: 16 }, (_, i) => i >= 4) }
  await until(() => horde.opacity === 1, 2000, 'horde panel fades in')
  ok(horde.count === '4 / 16 DESTROYED' && horde.left === '75%' && same(horde.color, DANGER), 'horde panel', horde.count, horde.left)
  ok(horde.top === F.top + 84 + 6, 'horde panel under the boss panel, top', horde.top)
  // an announcement: under the horde's
  deliver('announce', { text: 'PHASE 2', sub: 'Megapaw is getting angry!', tone: 1 }, 'server')
  await until(() => announce.opacity === 1, 2000, 'announcement fades in')
  ok(announce.top === F.top + 84 + 6 + 61 + 6, 'announcement under the horde panel, top', announce.top)
  // the skills: one cooling down, one aimed (as src/client/player/skills.ts sets them)
  bar.slots[1].cooldown = '12'
  bar.slots[1].shade = 50
  bar.hidden = false
  health.hidden = false
  health.fill = fillOf(35 / 100)
  health.hpText = '35 / 100'
  await step(100)
  screen('fight: horde, announcement, skills, party')
  if (SAID === 'mobile') phoneFight(false)
  const shownFor = await until(() => announce.hidden, 6000, 'announcement goes')
  console.log(`  announcement shown ${Math.round(shownFor + 100 + 300)} ms or so in all`)
  game.horde = null
  game.hearts = { raid: 0, active: true, hp: [100, 0, 50], maxHp: 100, pts: [] }
  await step(100)
  ok(horde.title === 'THE HEARTS' && horde.count === '1 / 3 DESTROYED' && horde.left === '50%' && same(horde.color, PINK), 'hearts panel', horde.count, horde.left)
  game.hearts = null
  await until(() => horde.hidden, 2000, 'objective panel goes')

  console.log('4. the first-fight hints')
  if (variant === 'castfirst') {
    game.casts = 1
    await step(2000)
    ok(guide.keyHidden && guide.clickHidden, 'cast before any hint: none ever shows')
  } else if (SAID === 'mobile') {
    // (a phone never aims: a tap casts at once, so only the keys' hint, then nothing)
    await until(() => !guide.keyHidden && guide.opacity === 1, 1000, 'keys hint fades in')
    const hint = laidOut().find((n) => n.comp === 'Guide' && n.kind === 'label')
    ok(hint && textOf(hint) === 'Tap a skill to cast it', 'phone: the hint says tap', hint && textOf(hint))
    screen('fight: keys hint')
    game.out = true
    await step(600)
    health.outHidden = false
    health.outOpacity = 1
    health.outText = 'Back in 5'
    screen('fight: knocked out')
    phoneFight(true)
    health.outHidden = true
    game.out = false
    await until(() => !guide.keyHidden, 1000, 'keys hint back after the knockout')
    game.casts = 1
    await frame()
    ok(guide.keyHidden && guide.clickHidden, 'cast: the hint gone at once, the click hint never')
  } else {
    const keysIn = await until(() => !guide.keyHidden && guide.opacity === 1, 1000, 'keys hint fades in')
    console.log(`  keys hint in after ${keysIn} ms`)
    screen('fight: keys hint')
    game.aiming = 0
    await frame()
    ok(guide.keyHidden, 'aiming: keys hint gone the same frame')
    const clickIn = await until(() => !guide.clickHidden && guide.opacity === 1, 500, 'click hint fades in')
    console.log(`  click hint in after ${clickIn} ms`)
    await step(400)
    screen('fight: click hint')
    // knocked out while aiming: the aim is dropped (skills.ts), the hint fades, nothing while out
    game.aiming = -1
    game.out = true
    await frame()
    ok(guide.keyHidden, 'knocked out: no keys hint swapped in')
    await until(() => guide.clickHidden, 500, 'click hint fades out when knocked out')
    await step(2000)
    ok(guide.keyHidden && guide.clickHidden, 'nothing while out')
    health.outHidden = false
    health.outOpacity = 1
    health.outText = 'Back in 5'
    screen('fight: knocked out')
    health.outHidden = true
    game.out = false
    await until(() => !guide.keyHidden, 1000, 'keys hint back after the knockout')
    // aim, cancel: back to the keys hint
    game.aiming = 2
    await frame()
    game.aiming = -1
    await frame()
    ok(guide.clickHidden, 'cancelled: click hint gone the same frame')
    await until(() => !guide.keyHidden && guide.opacity === 1, 500, 'cancelled: keys hint back')
    // the Shield (not aimed) does not count; aiming one and casting ends the hints for good
    game.aiming = 1
    await step(200)
    game.aiming = -1
    game.casts = 1
    await frame()
    ok(guide.keyHidden && guide.clickHidden, 'cast: hints gone at once')
    game.aiming = 0
    game.out = true
    await step(300)
    game.out = false
    game.aiming = -1
    await step(1000)
    ok(guide.keyHidden && guide.clickHidden, 'never again after a cast')
  }
  // out of the fight: no hints, slots, health
  game.inFight = false
  await step(500)

  console.log('5. the end')
  game.party.phase = Phase.VICTORY
  game.party.phaseStartedAt = Date.now()
  game.members = members(9)
  game.inFight = false
  bar.hidden = true
  health.hidden = true
  await step(100)
  ok(shownParts().indexOf('EndPanel') < 0, 'end panel waits while the panda falls')
  await step(2500)
  ok(shownParts().includes('EndPanel'), 'end panel after the fall')
  screen('victory, 9 players')
  // a player leaving meanwhile: still on the panel, with their damage
  const endTexts = () => renderers.flatMap((r) => expand(r.fn(), 'main')).flatMap((r) => [...walk(r)])
    .filter((n) => n.comp === 'EndPanel' && n.kind === 'label').map((n) => plain(String(n.props.value ?? '')).text)
  game.members = game.members.filter((m) => m.name !== 'Bo')
  await step(100)
  const rows = endTexts().filter((t) => /^\d+\. /.test(t))
  ok(rows.some((t) => t.endsWith('Bo')) && endTexts().includes('455'), 'a player who left gone from the end panel', rows)
  ok(rows.length === 8, 'end panel rows after a player left', rows.length)
  console.log(`  a player left: still listed (${rows.length} rows)`)
  const backIn = await until(() => game.leftArena > 0, FIGHT_TIMING.victoryMs + 1000, 'taken back after the victory')
  console.log(`  taken back ${Math.round((backIn + 2600) / 100) / 10} s after the victory`)
  game.party.phase = Phase.TIMEUP
  game.party.runId = 3
  game.party.phaseStartedAt = Date.now()
  game.members = members(2)
  await step(1500)
  ok(fight.hidden, 'fight HUD gone at time up')
  screen("time's up")
  await until(() => game.leftArena > 1, FIGHT_TIMING.timeUpMs + 1000, "taken back after time's up")
}

await main()
console.log('')
console.log('screens laid out and checked (text widths are estimates):')
const byKind: Record<string, number> = {}
for (const s of screens) {
  if (!s.issues.length) {
    console.log('  ' + s.label + ': nothing found')
    continue
  }
  console.log('  ' + s.label + ':')
  for (const i of s.issues) {
    byKind[i.kind] = (byKind[i.kind] ?? 0) + 1
    console.log(`    [${i.kind}] ${i.comp}: ${i.msg}\n        ${i.path}`)
  }
}
console.log('')
if (SAID === 'mobile') console.log('phone placement checks run:', phoneChecks)
console.log('layout findings by kind', JSON.stringify(byKind))
console.log(fails ? fails + ' FAILED' : 'all UI driver checks passed')
process.exitCode = fails ? 1 : 0
