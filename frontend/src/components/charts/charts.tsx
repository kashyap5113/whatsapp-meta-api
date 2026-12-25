'use client'
import { format, parseISO } from 'date-fns'
import { useCallback } from 'react'
import { num, short } from '@/lib/format'
import type { Daily } from '@/types'
import { DELIVERY_SERIES } from './chart-kit'
import { EChart, type Colors } from './echart'

const day = (d: string) => format(parseISO(d), 'd MMM')
interface Mark { axisValue: string; seriesName: string; value: number; color: string }

/** Axes and tooltip shared by every chart: recessive grid, one scale, text in text colours. */
const frame = (c: Colors, dates: string[], pointer: 'line' | 'shadow') => ({
  grid: { top: 10, right: 16, bottom: 4, left: 4, containLabel: true },
  xAxis: { type: 'category', data: dates, boundaryGap: pointer === 'shadow', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { formatter: day, color: c('muted-foreground'), fontSize: 12, hideOverlap: true, margin: 12 } },
  yAxis: { type: 'value', minInterval: 1, splitNumber: 4, axisLabel: { formatter: short, color: c('muted-foreground'), fontSize: 12 }, splitLine: { lineStyle: { color: c('chart-grid') } } },
  tooltip: {
    trigger: 'axis', confine: true, axisPointer: { type: pointer, lineStyle: { color: c('subtle'), type: 'solid' }, shadowStyle: { color: c('muted'), opacity: 0.6 } },
    backgroundColor: c('popover'), borderColor: c('border'), borderWidth: 1, padding: [8, 12], textStyle: { color: c('foreground'), fontSize: 12 }, extraCssText: 'border-radius:10px;box-shadow:0 8px 24px rgb(23 32 42/.1)',
    formatter: (marks: Mark[]) => `<div style="color:${c('muted-foreground')};margin-bottom:4px">${day(marks[0]!.axisValue)}</div>${marks.map((m) =>
      `<div style="display:flex;align-items:center;gap:6px;line-height:20px"><span style="width:8px;height:8px;border-radius:50%;background:${m.color}"></span>${m.seriesName}<b style="margin-left:auto;padding-left:16px;font-weight:500">${num(m.value)}</b></div>`).join('')}`,
  },
})

export function TrendChart<K extends string>({ data, dataKey, label, color = 'chart-read', height = 240 }: { data: Array<{ date: string } & Record<K, number>>; dataKey: K; label: string; color?: string; height?: number }) {
  const option = useCallback((c: Colors) => ({
    ...frame(c, data.map((d) => d.date), 'line'),
    series: [{ type: 'line', name: label, data: data.map((d) => d[dataKey]), color: c(color), smooth: 0.25, smoothMonotone: 'x', showSymbol: false, symbol: 'circle', symbolSize: 9, lineStyle: { width: 2, cap: 'round' }, areaStyle: { opacity: 0.1 }, emphasis: { itemStyle: { borderColor: c('card'), borderWidth: 2 } } }],
  }), [data, dataKey, label, color])
  return <EChart option={option} height={height} label={`${label} by day`} />
}

export const ACTIVITY_SERIES = [
  { key: 'sent' as const, label: 'Sent', token: 'chart-read' },
  { key: 'received' as const, label: 'Received', token: 'chart-delivered' },
].map((s) => ({ ...s, color: `var(--${s.token})` }))

export function ActivityChart({ data, height = 240 }: { data: Array<{ date: string; sent: number; received: number }>; height?: number }) {
  const option = useCallback((c: Colors) => ({
    ...frame(c, data.map((d) => d.date), 'line'),
    series: ACTIVITY_SERIES.map((s) => ({ type: 'line', name: s.label, data: data.map((d) => d[s.key]), color: c(s.token), smooth: 0.25, smoothMonotone: 'x', showSymbol: false, symbol: 'circle', symbolSize: 9, lineStyle: { width: 2.5, cap: 'round' }, areaStyle: { opacity: 0.08 } })),
  }), [data])
  return <EChart option={option} height={height} label="Messages sent and received by day" />
}

export function DeliveryChart({ data, height = 260 }: { data: Daily[]; height?: number }) {
  const option = useCallback((c: Colors) => ({
    ...frame(c, data.map((d) => d.date), 'shadow'),
    series: DELIVERY_SERIES.map((s) => ({
      type: 'bar', stack: 'all', name: s.label, color: c(s.token), barMaxWidth: 24, barCategoryGap: '24%', itemStyle: { borderColor: c('card'), borderWidth: data.length > 45 ? 0 : 1 },
      data: data.map((d) => ({ read: d.read, unread: d.delivered - d.read, waiting: Math.max(0, d.sent - d.delivered - d.failed), failed: d.failed })[s.key]),
    })),
  }), [data])
  return <EChart option={option} height={height} label="Messages by day, split by delivery" />
}
