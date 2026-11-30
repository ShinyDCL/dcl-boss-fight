/**
 * The screen's colours, for the coded panels here and the HUD's driver (src/ui/hud/fightHud.ts): stickers in navy ink on
 * a very light pink. The editable panels (src/ui/*.tsx) write the same colours as literals (the Creator Hub's editor
 * reads only literals there).
 */
type Rgba = { r: number; g: number; b: number; a: number }

export const INK: Rgba = { r: 0.14, g: 0.08, b: 0.32, a: 1 }
export const WHITE: Rgba = { r: 1, g: 1, b: 1, a: 1 }
/** the panels' very light pink */
export const LIGHT: Rgba = { r: 1, g: 0.94, b: 0.97, a: 1 }
export const PINK: Rgba = { r: 1, g: 0.42, b: 0.74, a: 1 }
export const LILAC: Rgba = { r: 0.72, g: 0.6, b: 1, a: 1 }
export const LEMON: Rgba = { r: 1, g: 0.88, b: 0.3, a: 1 }
/** the boss's danger red (src/client/boss/attackFx.ts DANGER) */
export const DANGER: Rgba = { r: 1, g: 0.23, b: 0.42, a: 1 }
/** quieter text: the damage done */
export const DIM: Rgba = { r: 0.42, g: 0.36, b: 0.6, a: 1 }
/** the line under a panel's title */
export const LINE: Rgba = { r: 0.97, g: 0.8, b: 0.9, a: 1 }
