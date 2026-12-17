// Stands in for @dcl/sdk/react-ecs: JSX builds a plain tree (no React), the renderers are captured, not drawn.
export type El = { type: any; props: any; children: any[] }

export function createElement(type: any, props: any, ...children: any[]): El {
  return { type, props: props || {}, children }
}
const Fragment = (p: any) => p.children

// the host elements (expanded no further)
export function UiEntity(_p: any): any { return null }
export function Label(_p: any): any { return null }
export function Button(_p: any): any { return null }
export function Input(_p: any): any { return null }
export function Dropdown(_p: any): any { return null }
// the screen's safe area: the whole screen on the desktop
export function ScreenInsetArea(p: any): any {
  return createElement(UiEntity, { uiTransform: { positionType: 'absolute', width: '100%', height: '100%' } }, p.children)
}

/** every renderer: the main one (setUiRenderer) first, then the added ones */
export const renderers: { name: string; fn: () => any }[] = []
export const ReactEcsRenderer = {
  setUiRenderer(fn: () => any) {
    renderers.unshift({ name: 'main', fn })
  },
  addUiRenderer(_e: unknown, fn: () => any) {
    renderers.push({ name: 'added', fn })
  }
}

/** no hover or press here: hooks keep their first value */
export function useState<T>(v: T): [T, (v: T) => void] {
  return [v, () => {}]
}

const ReactEcs = { createElement, Fragment, useState }
export default ReactEcs
