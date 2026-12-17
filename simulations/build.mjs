// Bundles a simulation with the scene's real code (src/, imported as @src/...): the SDK's modules that reach the
// runtime swapped for the stand-ins in mocks/, and for a client simulation the rest of the client it reads swapped for
// its fake in fakes/. Used by run.mjs.
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))
const PROJECT = path.resolve(here, '..')
const esbuild = createRequire(path.join(PROJECT, 'package.json'))('esbuild')
const at = (f) => ({ path: path.resolve(here, f) })

/** each simulation's own swaps: [what is imported, by which of the scene's files (any when left out), what for] */
const SWAPS = {
  // the UI: react-ecs captured, the client's modules faked
  ui: [
    [/^@dcl\/sdk\/react-ecs$/, null, 'mocks/react.ts'],
    [/(^|\/)client\/(sync|world\/places|player\/(drop|health|skills))$/, null, 'fakes/client.ts']
  ],
  // the skills: the real skills.ts and quickTarget.ts, what they read of the rest of the client faked
  skills: [
    [/^@dcl\/sdk\/react-ecs$/, null, 'mocks/react.ts'],
    [/^(\.\.\/sync|\.\.\/world\/places|\.\.\/util|\.\/(health|skillFx)|\.\.\/\.\.\/ui\/drivers\/damageHud)$/, /(skills|quickTarget)\.ts$/, 'fakes/skills.ts']
  ],
  // the boss attacks' looks: the real attackFx.ts, what it reads of the rest of the client faked
  attackfx: [
    [/^\.\.\/(sync|world\/arenaLoader|world\/places|player\/skillFx|report|util)$/, /attackFx\.ts$/, 'fakes/attackfx.ts']
  ],
  // the write guard: the SDK's real server validator, its one import that reaches the runtime stubbed
  guard: [[/^\.\.\/message-bus-sync$/, /network[\\/]server[\\/]index\.js$/, 'mocks/busSync.ts']]
}

/** Bundle simulation `name` (SWAPS) from `entry` into `out` (both in simulations/). */
export async function build(name, entry, out) {
  await esbuild.build({
    entryPoints: [path.resolve(here, entry)],
    outfile: path.resolve(here, out),
    bundle: true,
    format: 'esm',
    platform: 'node',
    nodePaths: [path.join(PROJECT, 'node_modules')],
    logLevel: 'warning',
    plugins: [{
      name: 'swaps',
      setup(b) {
        b.onResolve({ filter: /^@src\// }, (a) => {
          const base = path.resolve(PROJECT, 'src', a.path.slice(5))
          const hit = [base, base + '.ts', base + '.tsx', base + '/index.ts', base + '/index.tsx']
            .find((f) => fs.existsSync(f) && fs.statSync(f).isFile())
          return { path: hit ?? base + '.ts' }
        })
        for (const [filter, importer, to] of SWAPS[name] ?? []) {
          b.onResolve({ filter }, (a) => (!importer || importer.test(a.importer) ? at(to) : undefined))
        }
        b.onResolve({ filter: /^@dcl\/sdk\/network(\/message-bus-sync)?$/ }, () => at('mocks/network.ts'))
        b.onResolve({ filter: /^@dcl\/sdk\/platform$/ }, () => at('mocks/platform.ts'))
        b.onResolve({ filter: /^@dcl\/sdk\/server$/ }, () => at('mocks/storage.ts'))
        b.onResolve({ filter: /^~system\// }, () => at('mocks/system.ts'))
      }
    }]
  })
}
