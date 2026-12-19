import type { ExperienceChart } from './types'

export function recentEfficiency(sample: ExperienceChart['recent'] | undefined, average: number | null) {
  const mean = average != null && Number.isFinite(average) ? average : null
  if (sample?.status === 'warming' && sample.continuousMs !== undefined && sample.continuousMs < (sample.windowMs ?? 60_000)) {
    return { value: mean, tone: 'neutral' }
  }
  if (sample?.status !== 'ready' || sample.value == null || !Number.isFinite(sample.value)) {
    return { value: null, tone: 'neutral' }
  }
  const value = sample.value
  if (mean === null) return { value, tone: 'neutral' }
  const tolerance = Math.abs(mean) * .01 + Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(mean)) * 4
  return { value, tone: Math.abs(value - mean) <= tolerance ? 'neutral' : value < mean ? 'below' : 'above' }
}
