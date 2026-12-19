import type { ExperienceChart } from '../../../domain/types'

export function smoothPath(points: Array<{ x: number; y: number }>): string
export function presentExpRateChart(model?: ExperienceChart): {
  groups: Array<{ line: string; area: string }>
  dots: Array<{ at: number; value: number; x: number; y: number; windowMs: number }>
  min: number; max: number
  average: { y: number; edge: 'higher' | 'lower' | null; value: number } | null
  x(at: number): number
  gaps: Array<ExperienceChart['gaps'][number] & { x: number; width: number }>
}
