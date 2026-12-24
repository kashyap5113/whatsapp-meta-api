'use client'
import { BarChart, LineChart } from 'echarts/charts'
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components'
import { init, use as register, type EChartsCoreOption, type EChartsType } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { useEffect, useRef } from 'react'
import { useUi } from '@/store/ui'

register([BarChart, LineChart, GridComponent, TooltipComponent, AriaComponent, SVGRenderer])

export type Colors = (token: string) => string

/** Draws an ECharts option using the app's colour tokens, and redraws when the theme or size changes. */
export function EChart({ option, height, label }: { option: (color: Colors) => EChartsCoreOption; height: number; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<EChartsType | null>(null)
  const theme = useUi((s) => s.theme)

  useEffect(() => {
    const c = init(box.current!, null, { renderer: 'svg' })
    chart.current = c
    const watch = new ResizeObserver(() => c.resize())
    watch.observe(box.current!)
    return () => { watch.disconnect(); c.dispose(); chart.current = null }
  }, [])
  useEffect(() => {
    const css = getComputedStyle(document.documentElement)
    chart.current?.setOption({ animationDuration: 300, textStyle: { fontFamily: getComputedStyle(document.body).fontFamily }, aria: { enabled: true, description: label }, ...option((t) => css.getPropertyValue(`--${t}`).trim()) }, true)
  }, [option, theme, label])

  return <div ref={box} style={{ height }} role="img" aria-label={label} />
}
