import type uPlot from 'uplot'
import type { Journey, JourneyPoint, JourneyRate } from '../domain/journey'
export type ChartEntry = { x: number; value: number | null; approximate: boolean; point: JourneyPoint | null; tail: boolean }
export type ChartModel = { data: uPlot.AlignedData; entries: ChartEntry[] }
export function buildChartModel(points: JourneyPoint[], rates: JourneyRate[], journey: Journey, currentDuration: number, showPendingTail: boolean, now: number): ChartModel
export function paddedRange(min: number, max: number): [number, number]
