// A small flexbox layout (the parts of Yoga this UI uses: fixed, % and auto sizes, row/column, justify, align,
// margins, padding, borders, absolute and relative offsets; no grow, shrink or wrap) and the checks run on it.
import { Button, El, Label, UiEntity } from '../mocks/react'

export type Node = {
  kind: 'entity' | 'label'
  props: any
  t: any
  children: Node[]
  comp: string
  path: string
  // laid out: border box, on the screen
  x: number
  y: number
  w: number
  h: number
}

// --- the tree ------------------------------------------------------------------------------------------------------
function flat(c: any): any[] {
  if (c === null || c === undefined || c === false || c === true || c === '') return []
  if (Array.isArray(c)) return c.flatMap(flat)
  return [c]
}

function describe(kind: string, props: any) {
  if (kind === 'label') return `Label "${plain(String(props.value ?? '')).text.replace(/\n/g, ' | ')}"`
  return 'UiEntity'
}

/** The tree of host elements, function components called (each node knows its component and its path). */
export function expand(el: any, comp = 'root', path = ''): Node[] {
  return flat(el).flatMap((e: El) => {
    if (typeof e !== 'object' || !e.type) return []
    const props = { ...e.props, children: e.children.length ? e.children : e.props.children }
    if (e.type === UiEntity || e.type === Label || e.type === Button) {
      const kind = e.type === UiEntity ? 'entity' : 'label'
      const p = path + ' > ' + describe(kind, props)
      const node: Node = { kind, props, t: props.uiTransform ?? {}, children: [], comp, path: p, x: 0, y: 0, w: 0, h: 0 }
      if (kind === 'entity') node.children = flat(props.children).flatMap((c) => expand(c, comp, p))
      return [node]
    }
    if (typeof e.type === 'function') {
      const name = e.type.name || 'anon'
      // a component's own name, once it is a top-level one; inner ones keep the outer's
      const c = (comp === 'root' || comp === 'main') && !name.endsWith('Area') ? name : comp
      return expand(e.type(props), c, path + ' > ' + name)
    }
    return []
  })
}

// --- text ----------------------------------------------------------------------------------------------------------
/** A label's text without its markup, and whether it is bold. */
export function plain(v: string) {
  return { text: v.replace(/<\/?b>/g, ''), bold: /<b>/.test(v) }
}

/** About how wide a line of text is (UI px), in the explorer's sans-serif (Inter-like widths, em). An estimate. */
function textWidth(s: string, size: number, bold: boolean) {
  let em = 0
  for (const ch of s) {
    if ('MW'.includes(ch)) em += 0.86
    else if (ch === 'I') em += 0.3
    else if (/[A-Z]/.test(ch)) em += 0.68
    else if ('il'.includes(ch)) em += 0.25
    else if ('mw'.includes(ch)) em += 0.8
    else if ('frtj'.includes(ch)) em += 0.36
    else if (/[a-z]/.test(ch)) em += 0.54
    else if (/[0-9]/.test(ch)) em += 0.62
    else if (ch === ' ') em += 0.27
    else if ('.,:;!\'|'.includes(ch)) em += 0.28
    else if ('-/()'.includes(ch)) em += 0.4
    else em += 0.55
  }
  return em * size * (bold ? 1.06 : 1)
}

// --- layout --------------------------------------------------------------------------------------------------------
const edge = (v: any) => ({ top: v?.top ?? 0, right: v?.right ?? 0, bottom: v?.bottom ?? 0, left: v?.left ?? 0 })
function len(v: any, of: number | undefined): number | undefined {
  if (typeof v === 'number') return v
  if (typeof v === 'string' && v.endsWith('%') && of !== undefined) return (parseFloat(v) / 100) * of
  return undefined
}
const hidden = (n: Node) => n.t.display === 'none'
const absolute = (n: Node) => n.t.positionType === 'absolute'

/** A node's border-box size given its parent's inside (and what it is stretched to, if anything). */
function measure(n: Node, pw: number | undefined, ph: number | undefined, stretchW?: number, stretchH?: number) {
  const t = n.t
  let w = len(t.width, pw)
  let h = len(t.height, ph)
  if (w === undefined && stretchW !== undefined) w = stretchW
  if (h === undefined && stretchH !== undefined) h = stretchH
  const b = typeof t.borderWidth === 'number' ? t.borderWidth : 0
  const p = edge(t.padding)
  if (n.kind === 'label') {
    const { text, bold } = plain(String(n.props.value ?? ''))
    const size = n.props.fontSize ?? 10
    const lines = text.split('\n')
    if (w === undefined) w = Math.max(...lines.map((l) => textWidth(l, size, bold)))
    if (h === undefined) h = lines.length * size * 1.2
    n.w = w
    n.h = h
    return
  }
  const iw = w !== undefined ? w - 2 * b - p.left - p.right : undefined
  const ih = h !== undefined ? h - 2 * b - p.top - p.bottom : undefined
  const row = (t.flexDirection ?? 'row') === 'row'
  const align = t.alignItems ?? 'stretch'
  let main = 0
  let cross = 0
  for (const c of n.children) {
    if (hidden(c)) continue
    const m = edge(c.t.margin)
    if (absolute(c)) {
      const l = len(c.t.position?.left, iw), r = len(c.t.position?.right, iw)
      const tp = len(c.t.position?.top, ih), bt = len(c.t.position?.bottom, ih)
      const sw = l !== undefined && r !== undefined && iw !== undefined ? iw - l - r : undefined
      const sh = tp !== undefined && bt !== undefined && ih !== undefined ? ih - tp - bt : undefined
      measure(c, iw, ih, sw, sh)
      continue
    }
    const sw = !row && align === 'stretch' && iw !== undefined ? iw - m.left - m.right : undefined
    const sh = row && align === 'stretch' && ih !== undefined ? ih - m.top - m.bottom : undefined
    measure(c, iw, ih, sw, sh)
    if (row) {
      main += c.w + m.left + m.right
      cross = Math.max(cross, c.h + m.top + m.bottom)
    } else {
      main += c.h + m.top + m.bottom
      cross = Math.max(cross, c.w + m.left + m.right)
    }
  }
  n.w = w ?? (row ? main : cross) + 2 * b + p.left + p.right
  n.h = h ?? (row ? cross : main) + 2 * b + p.top + p.bottom
}

/** Places a measured node's children (n.x, n.y set). */
function place(n: Node) {
  if (n.kind === 'label') return
  const t = n.t
  const b = typeof t.borderWidth === 'number' ? t.borderWidth : 0
  const p = edge(t.padding)
  const ix = n.x + b + p.left
  const iy = n.y + b + p.top
  const iw = n.w - 2 * b - p.left - p.right
  const ih = n.h - 2 * b - p.top - p.bottom
  const row = (t.flexDirection ?? 'row') === 'row'
  const justify = t.justifyContent ?? 'flex-start'
  const align = t.alignItems ?? 'stretch'
  const flow = n.children.filter((c) => !hidden(c) && !absolute(c))
  const used = flow.reduce((s, c) => {
    const m = edge(c.t.margin)
    return s + (row ? c.w + m.left + m.right : c.h + m.top + m.bottom)
  }, 0)
  const free = (row ? iw : ih) - used
  let at = justify === 'center' ? free / 2 : justify === 'flex-end' ? free : 0
  const gap = justify === 'space-between' && flow.length > 1 ? free / (flow.length - 1) : 0
  for (const c of flow) {
    const m = edge(c.t.margin)
    const crossFree = row ? ih - c.h - m.top - m.bottom : iw - c.w - m.left - m.right
    const ca = align === 'center' ? crossFree / 2 : align === 'flex-end' ? crossFree : 0
    if (row) {
      c.x = ix + at + m.left
      c.y = iy + ca + m.top
      at += c.w + m.left + m.right + gap
    } else {
      c.y = iy + at + m.top
      c.x = ix + ca + m.left
      at += c.h + m.top + m.bottom + gap
    }
    // a relative offset
    const o = c.t.position
    if (o) {
      c.x += (len(o.left, iw) ?? 0) - (len(o.right, iw) ?? 0)
      c.y += (len(o.top, ih) ?? 0) - (len(o.bottom, ih) ?? 0)
    }
  }
  for (const c of n.children) {
    if (hidden(c) || !absolute(c)) continue
    const o = c.t.position ?? {}
    const px = n.x + b
    const py = n.y + b
    const pw = n.w - 2 * b
    const ph = n.h - 2 * b
    const l = len(o.left, iw), r = len(o.right, iw), tp = len(o.top, ih), bt = len(o.bottom, ih)
    const mainFree = (row ? iw - c.w : ih - c.h)
    const crossFree = (row ? ih - c.h : iw - c.w)
    const jm = justify === 'center' ? mainFree / 2 : justify === 'flex-end' ? mainFree : 0
    const ac = align === 'center' ? crossFree / 2 : align === 'flex-end' ? crossFree : 0
    c.x = l !== undefined ? px + l : r !== undefined ? px + pw - r - c.w : ix + (row ? jm : ac)
    c.y = tp !== undefined ? py + tp : bt !== undefined ? py + ph - bt - c.h : iy + (row ? ac : jm)
  }
  for (const c of n.children) if (!hidden(c)) place(c)
}

/** Lays out a renderer's tree on a screen W x H. */
export function layout(roots: Node[], W: number, H: number) {
  for (const r of roots) {
    measure(r, W, H)
    r.x = 0
    r.y = 0
    if (absolute(r)) {
      const o = r.t.position ?? {}
      if (o.left !== undefined) r.x = len(o.left, W)!
      else if (o.right !== undefined) r.x = W - len(o.right, W)! - r.w
      if (o.top !== undefined) r.y = len(o.top, H)!
      else if (o.bottom !== undefined) r.y = H - len(o.bottom, H)! - r.h
    }
    place(r)
  }
}

export function* walk(n: Node): Generator<Node> {
  if (hidden(n)) return
  yield n
  for (const c of n.children) yield* walk(c)
}

/** Painted: a colour that shows, a picture, or a border. */
export function painted(n: Node) {
  if (n.kind !== 'entity') return false
  const bg = n.props.uiBackground
  const op = n.t.opacity ?? 1
  if (op <= 0.02) return false
  return !!(bg?.texture || (bg?.color && (bg.color.a ?? 1) > 0.05) || (typeof n.t.borderWidth === 'number' && n.t.borderWidth > 0))
}

// --- checks --------------------------------------------------------------------------------------------------------
export type Issue = { kind: string; comp: string; path: string; msg: string }

const r1 = (v: number) => Math.round(v * 10) / 10

/** Every check on one laid-out screen. */
export function check(roots: Node[], W: number, H: number, skipComps: string[]): Issue[] {
  const out: Issue[] = []
  const all = roots.flatMap((r) => [...walk(r)])
  for (const n of all) {
    if (skipComps.includes(n.comp)) continue
    // text: fits its box (an estimate), and its box tall enough
    if (n.kind === 'label') {
      const { text, bold } = plain(String(n.props.value ?? ''))
      if (!text.trim()) continue
      const size = n.props.fontSize ?? 10
      const lines = text.split('\n')
      const wraps = n.props.textWrap === 'wrap'
      const widest = Math.max(...lines.map((l) => textWidth(l, size, bold)))
      const lineCount = wraps ? lines.reduce((s, l) => s + Math.max(1, Math.ceil(textWidth(l, size, bold) / n.w)), 0) : lines.length
      if (!wraps && widest > n.w) out.push({ kind: 'text too wide', comp: n.comp, path: n.path, msg: `about ${r1(widest)} px of text in ${r1(n.w)} px` })
      else if (!wraps && widest > n.w * 0.93) out.push({ kind: 'text tight', comp: n.comp, path: n.path, msg: `about ${r1(widest)} px of text in ${r1(n.w)} px` })
      if (lineCount * size * 1.15 > n.h + 0.5) out.push({ kind: 'text too tall', comp: n.comp, path: n.path, msg: `${lineCount} line(s) of ${size} px in ${r1(n.h)} px` })
    }
    // off the screen
    if (painted(n) || n.kind === 'label') {
      if (n.x < -0.5 || n.y < -0.5 || n.x + n.w > W + 0.5 || n.y + n.h > H + 0.5) {
        out.push({ kind: 'off screen', comp: n.comp, path: n.path, msg: `${r1(n.x)},${r1(n.y)} ${r1(n.w)}x${r1(n.h)} on ${W}x${H}` })
      }
    }
    // a child outside its parent (only painted parents: plain wrappers are only for placing)
    if (n.kind === 'entity' && painted(n)) {
      for (const c of [...walk(n)].slice(1)) {
        if (!painted(c) && c.kind !== 'label') continue
        const dx0 = n.x - c.x, dy0 = n.y - c.y, dx1 = c.x + c.w - (n.x + n.w), dy1 = c.y + c.h - (n.y + n.h)
        const worst = Math.max(dx0, dy0, dx1, dy1)
        if (worst > 0.5) out.push({ kind: 'sticks out', comp: c.comp, path: c.path, msg: `${r1(worst)} px out of its painted parent (${n.path.split(' > ').pop()})` })
      }
    }
    // centred: a single text in a painted box, centred in it
    if (n.kind === 'entity' && painted(n)) {
      const kids = n.children.filter((c) => !hidden(c))
      // (a keycap's label sits on its top face, not the picture's middle: src/ui/parts/Keycap.tsx)
      if (kids.length === 1 && kids[0].kind === 'label' && !kids[0].path.includes('Keycap') && (kids[0].props.textAlign ?? 'middle-center') === 'middle-center') {
        const c = kids[0]
        const dx = c.x + c.w / 2 - (n.x + n.w / 2)
        const dy = c.y + c.h / 2 - (n.y + n.h / 2)
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) out.push({ kind: 'off centre', comp: c.comp, path: c.path, msg: `text box centre ${r1(dx)}, ${r1(dy)} px from its box's` })
      }
    }
  }
  // painted panels of different parts overlapping (each part's outermost painted boxes)
  const tops: Node[] = []
  const collect = (n: Node) => {
    if (n.kind !== 'entity' || hidden(n)) return
    if (painted(n)) tops.push(n)
    else n.children.forEach(collect)
  }
  roots.forEach(collect)
  const shown = tops.filter((n) => !skipComps.includes(n.comp))
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < shown.length; j++) {
      const a = shown[i], b = shown[j]
      if (a.comp === b.comp) continue
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (ox > 0.5 && oy > 0.5) out.push({ kind: 'overlap', comp: a.comp + ' / ' + b.comp, path: a.path + '  AND  ' + b.path, msg: `${r1(ox)} x ${r1(oy)} px` })
    }
  }
  return out
}
