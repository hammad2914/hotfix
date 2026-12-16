import type { LevelDef } from '../game/levels'
import type { Look } from '../game/world'

/** The alarm always rings at 19:42, in the middle of dinner. */
const ALARM = 19 * 60 + 42

export function clock(t: number) {
  const minutes = Math.floor(ALARM + t / 60)
  const day = ((minutes % 1440) + 1440) % 1440
  const time = `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`
  return minutes < 0 ? `Yesterday ${time}` : time
}

/** "Database: Logs" */
export const lookName = (level: LevelDef, look: Look) => `${level.nodes.find((n) => n.id === look.node)!.name}: ${look.label}`

export const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

export const minutes = (n: number) => `${n} min`

export const percent = (n: number) => `${Math.round(n * 100)}%`

export function shareText(path: string, rank: string, level: number, r: { minutes: number; lost: number; marks: number; squares: string }) {
  const local = /^(localhost|127\.|\[::1\])/.test(location.host)
  return [
    `Hotfix, ${path} level ${level} (${rank})`,
    `Fixed in ${r.minutes} min, lost ${money(r.lost)}`,
    r.squares,
    `${r.marks} of 3 marks`,
    ...(local ? [] : [location.origin]),
  ].join('\n')
}
