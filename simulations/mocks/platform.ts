// Stands in for @dcl/sdk/platform: which device the scene runs on, set by the simulation (null: not said yet).
// SIM_PLATFORM (desktop | mobile: run.mjs sets it per run) is what it says once told.
type Platform = 'mobile' | 'desktop' | 'web'
export const platform = { now: null as Platform | null }
export const SAID: Platform = (process.env.SIM_PLATFORM as Platform) || 'desktop'
/** the Explorer says which device it is */
export function tell() {
  platform.now = SAID
}
export const getPlatform = () => platform.now
export const isMobile = () => platform.now === 'mobile'
