// Builds and runs the simulations, each in its variants: npm run sims [-- <name> ...] [-- -v]
// (all of them by default; -v: every line they print, else only their failures and their verdict; SEED=n: other random
// numbers, mocks/clock.ts)
import { spawnSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'
import { build } from './build.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))

/** each simulation: its entry, and its runs (each its own settings) */
const SIMS = [
  { name: 'rules', entry: 'server/rules.ts' },
  { name: 'server', entry: 'server/server.ts', runs: [{}, { NO_POSITIONS: '1' }] },
  { name: 'boards', entry: 'server/boards.ts' },
  { name: 'guard', entry: 'server/guard.ts' },
  { name: 'skills', entry: 'client/skills.ts', runs: [{ SIM_PLATFORM: 'desktop' }, { SIM_PLATFORM: 'mobile' }] },
  { name: 'ui', entry: 'client/ui.ts', runs: [{}, { SIM_PLATFORM: 'mobile' }, { UI_VARIANT: 'castfirst' }] },
  { name: 'attackfx', entry: 'client/attackfx.ts' }
]

const args = process.argv.slice(2)
const verbose = args.includes('-v')
const asked = args.filter((a) => a !== '-v')
const unknown = asked.filter((a) => !SIMS.some((s) => s.name === a))
if (unknown.length) {
  console.log('no simulation', unknown.join(', '), '- there are:', SIMS.map((s) => s.name).join(', '))
  process.exit(1)
}

let failed = 0
for (const sim of SIMS.filter((s) => !asked.length || asked.includes(s.name))) {
  const out = path.join('out', sim.name + '.mjs')
  await build(sim.name, sim.entry, out)
  for (const env of sim.runs ?? [{}]) {
    const label = [sim.name, ...Object.entries(env).map(([k, v]) => k + '=' + v)].join(' ')
    const t0 = Date.now()
    const r = spawnSync(process.execPath, [path.join(here, out)], {
      env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1 << 28
    })
    const lines = (r.stdout + r.stderr).split('\n').map((l) => l.trimEnd()).filter(Boolean)
    const ok = r.status === 0
    if (!ok) failed++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
    if (verbose) for (const l of lines) console.log('     ' + l)
    else {
      for (const l of lines) if (/\bFAIL\b/.test(l)) console.log('     ' + l)
      console.log('     ' + (lines.filter((l) => /passed|FAILED/.test(l)).pop() ?? lines[lines.length - 1] ?? '(nothing printed)'))
    }
  }
}
console.log(failed ? `\n${failed} run(s) FAILED` : '\nall simulations passed')
process.exitCode = failed ? 1 : 0
