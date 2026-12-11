import { engine, Entity, Name, TextAlignMode, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { BOARDS, LOBBY } from '../../shared/layout'
import { Leaderboards } from '../../shared/schemas'

/**
 * The lobby's leaderboards (shared/schemas.ts Leaderboards, kept by the server) written on the two boards' screens
 * (asset_pipeline/models/lobby.py BOARD): the west one the fastest kills, the east one the most knockouts. Each a
 * title, then a row per player: their place and name down the left, their time or count down the right. Named lobby:
 * like the lobby's models, so it is hidden with them in the arena (src/client/world/places.ts).
 */

/** the text sizes (the title's, the rows'), how far in from the screen's edges the text keeps (m), the gap under the
 * title (m) */
const TEXT = { title: 3.2, rows: 2.2, margin: 0.18, underTitle: 0.52 }
const PINK = Color4.create(1, 0.3, 0.66, 1)
const WHITE = Color4.create(1, 1, 1, 1)
const OUTLINE = { r: 0.14, g: 0.08, b: 0.32 }
/** where the text stands out from the board's centre (its screen's face, a little in front of it) */
const FACE_Z = -0.2 - 0.12 - 0.04

/** a fight's time as m:ss */
function time(ms: number) {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const SHOWN = [
  { title: 'FASTEST WIN', rows: (b: Board) => b.fastest, value: time },
  { title: 'MOST KNOCKED OUT', rows: (b: Board) => b.knockouts, value: (n: number) => String(n) }
]
type Rows = readonly { readonly name: string; readonly value: number }[]
type Board = { readonly fastest: Rows; readonly knockouts: Rows }

/** each board's names and values columns */
const columns: { names: Entity; values: Entity }[] = []

function text(parent: Entity, x: number, y: number, size: number, align: TextAlignMode, color: Color4, value = '') {
  const e = engine.addEntity()
  Name.create(e, { value: 'lobby:Leaderboard Text ' + e })
  Transform.create(e, { parent, position: Vector3.create(x, y, FACE_Z) })
  TextShape.create(e, {
    text: value, fontSize: size, textAlign: align, textColor: color, textWrapping: false,
    outlineWidth: 0.12, outlineColor: OUTLINE
  })
  return e
}

export function setupLeaderboards() {
  const { w, h, y0, inset } = BOARDS
  const top = y0 + h - inset - TEXT.margin
  const side = w / 2 - inset - TEXT.margin
  SHOWN.forEach((s, i) => {
    const sx = i === 0 ? -1 : 1
    const board = engine.addEntity()
    Transform.create(board, {
      position: Vector3.create(LOBBY.x + sx * BOARDS.x, LOBBY.y, LOBBY.z + BOARDS.z),
      rotation: Quaternion.fromEulerDegrees(0, sx * BOARDS.yaw, 0)
    })
    text(board, 0, top, TEXT.title, TextAlignMode.TAM_TOP_CENTER, PINK, s.title)
    const y = top - TEXT.underTitle
    columns.push({
      names: text(board, -side, y, TEXT.rows, TextAlignMode.TAM_TOP_LEFT, WHITE),
      values: text(board, side, y, TEXT.rows, TextAlignMode.TAM_TOP_RIGHT, WHITE)
    })
  })

  let shown = ''
  engine.addSystem(function leaderboardsSystem() {
    let b: Board | null = null
    for (const [, lb] of engine.getEntitiesWith(Leaderboards)) b = lb
    if (!b) return
    const key = JSON.stringify(b)
    if (key === shown) return
    shown = key
    SHOWN.forEach((s, i) => {
      const rows = s.rows(b!)
      TextShape.getMutable(columns[i].names).text = rows.length
        ? rows.map((r, k) => `${k + 1}. ${r.name}`).join('\n')
        : 'No one yet'
      TextShape.getMutable(columns[i].values).text = rows.map((r) => s.value(r.value)).join('\n')
    })
  })
}
