import { ref, computed, watch } from 'vue'

// Compute a clean human-readable step size (1, 2, 2.5, 5 * 10^n)
function niceStep(rawStep) {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1
  const exp = Math.floor(Math.log10(rawStep))
  const frac = rawStep / (10 ** exp)
  let nice = 10
  if (frac <= 1) nice = 1
  else if (frac <= 2) nice = 2
  else if (frac <= 2.5) nice = 2.5
  else if (frac <= 5) nice = 5
  return nice * (10 ** exp)
}

export function useChartViewport(props, visibleDataSeries, timeWindow, isPaused, renderNow) {
  const chartContainer = ref(null)
  const chartReady = ref(false)
  const currentMargin = { top: 18, right: 76, bottom: 26, left: 56 }
  const hoverX = ref(null)
  const chartSize = ref({ width: 300, height: 200 })
  const pausedAt = ref(null)
  const zoomLevel = ref(1)
  const panOffsetMs = ref(0)
  const isPanning = ref(false)
  const panStart = ref({ x: 0, y: 0 })

  const gridSpacing = computed(() => {
    const chartWidth = chartSize.value.width - currentMargin.left - currentMargin.right
    const chartHeight = chartSize.value.height - currentMargin.top - currentMargin.bottom
    return {
      x: Math.max(20, Math.floor(chartWidth / 20)),
      y: Math.max(20, Math.floor(chartHeight / 15))
    }
  })

  const view = computed(() => {
    const duration = (timeWindow.value * 1000) / zoomLevel.value
    const referenceTime = pausedAt.value ?? renderNow.value
    const end = referenceTime - panOffsetMs.value
    return { start: end - duration, end, duration }
  })

  const formatRelativeTime = (milliseconds, viewDuration) => {
    if (Math.abs(milliseconds) < 50) return viewDuration >= 60000 ? '0m' : '0s'
    if (viewDuration >= 60000) {
      const minutes = milliseconds / 60000
      return `${Number(minutes.toFixed(1))}m`
    }
    const seconds = milliseconds / 1000
    if (viewDuration <= 15000) return `${Number(seconds.toFixed(1))}s`
    return `${Math.round(seconds)}s`
  }

  // Nice, non-repeating Y-axis ticks (handles flat/constant/zero signals cleanly)
  const yTicks = computed(() => {
    if (visibleDataSeries.value.length === 0) return []
    const viewRange = view.value
    let minVal = Infinity
    let maxVal = -Infinity
    for (const series of visibleDataSeries.value) {
      for (const point of series.data) {
        if (point.time < viewRange.start || point.time > viewRange.end) continue
        if (point.value < minVal) minVal = point.value
        if (point.value > maxVal) maxVal = point.value
      }
    }
    if (minVal === Infinity) return []

    const chartHeight = Math.max(60, chartSize.value.height - currentMargin.top - currentMargin.bottom)
    const desiredTicks = Math.max(3, Math.min(6, Math.floor(chartHeight / 34)))

    if (Math.abs(maxVal - minVal) < 1e-6) {
      const center = Math.abs(minVal) < 1e-9 ? 0 : minVal
      const span = Math.max(0.5, Math.abs(center) * 0.2 || 1)
      minVal = center - span
      maxVal = center + span
    } else {
      const pad = (maxVal - minVal) * 0.1
      minVal -= pad
      maxVal += pad
    }

    const step = niceStep((maxVal - minVal) / desiredTicks)
    const yMin = Math.floor(minVal / step) * step
    const yMax = Math.ceil(maxVal / step) * step
    const span = Math.max(step, yMax - yMin)

    const ticks = []
    for (let v = yMin; v <= yMax + step * 1e-6; v += step) {
      const ratio = (v - yMin) / span
      const y = currentMargin.top + chartHeight * (1 - ratio)
      ticks.push({ value: Math.abs(v) < 1e-9 ? 0 : v, y })
    }
    return ticks
  })

  const xTicks = computed(() => {
    const viewRange = view.value
    const ticks = []
    const chartWidth = chartSize.value.width - currentMargin.left - currentMargin.right
    const tickCount = Math.max(4, Math.min(8, Math.floor(chartWidth / 96)))
    for (let i = 0; i < tickCount; i++) {
      const time = viewRange.start + viewRange.duration * (i / (tickCount - 1))
      const x = currentMargin.left + chartWidth * (i / (tickCount - 1))
      const label = formatRelativeTime(time - viewRange.end, viewRange.duration)
      ticks.push({ x, label, time })
    }
    return ticks
  })

  const getX = (timestamp) => {
    const viewRange = view.value
    const chartWidth = chartSize.value.width - currentMargin.left - currentMargin.right
    const ratio = Math.max(0, Math.min(1, (timestamp - viewRange.start) / viewRange.duration))
    return currentMargin.left + chartWidth * ratio
  }

  const getY = (value) => {
    if (yTicks.value.length < 2) return chartSize.value.height / 2
    const minY = yTicks.value[0].value
    const maxY = yTicks.value[yTicks.value.length - 1].value
    const ratio = (value - minY) / (maxY - minY) || 0
    return currentMargin.top + (chartSize.value.height - currentMargin.top - currentMargin.bottom) * (1 - ratio)
  }

  const sampleSeriesForRender = (data) => {
    const viewRange = view.value
    const validData = data.filter(point => point.time >= viewRange.start && point.time <= viewRange.end)
    if (validData.length < 2) return []
    if (validData.length <= 1000) return validData
    const step = Math.ceil(validData.length / 1000)
    const sampled = []
    for (let i = 0; i < validData.length; i += step) sampled.push(validData[i])
    if (sampled[sampled.length - 1] !== validData[validData.length - 1]) sampled.push(validData[validData.length - 1])
    return sampled
  }

  const getLinePath = (data) => {
    const dataToRender = sampleSeriesForRender(data)
    if (dataToRender.length < 2) return ''
    let path = `M ${getX(dataToRender[0].time)} ${getY(dataToRender[0].value)}`
    for (let i = 1; i < dataToRender.length; i++) {
      path += ` L ${getX(dataToRender[i].time)} ${getY(dataToRender[i].value)}`
    }
    return path
  }

  const getAreaPath = (data) => {
    const dataToRender = sampleSeriesForRender(data)
    if (dataToRender.length < 2) return ''
    const baseY = chartSize.value.height - currentMargin.bottom
    let path = `M ${getX(dataToRender[0].time)} ${baseY}`
    for (let i = 0; i < dataToRender.length; i++) {
      path += ` L ${getX(dataToRender[i].time)} ${getY(dataToRender[i].value)}`
    }
    path += ` L ${getX(dataToRender[dataToRender.length - 1].time)} ${baseY} Z`
    return path
  }

  const formatReadout = (val) => {
    if (!Number.isFinite(val)) return '--'
    const clean = Math.abs(val) < 5e-4 ? 0 : val
    const abs = Math.abs(clean)
    if (abs >= 1000) return clean.toFixed(0)
    if (abs >= 10) return clean.toFixed(2)
    return clean.toFixed(3)
  }

  const latestPoint = (data) => {
    const { start, end } = view.value
    for (let i = data.length - 1; i >= 0; i--) {
      if (data[i].time >= start && data[i].time <= end) return data[i]
    }
    return null
  }

  const getVisibleDataPoints = (data) => {
    const pt = latestPoint(data)
    return pt ? [pt] : []
  }

  const latestValueForSeries = (series) => {
    if (!series?.data?.length) return '--'
    const pt = series.data[series.data.length - 1]
    return pt ? formatReadout(pt.value) : '--'
  }

  // Non-overlapping right-edge live value badges with iterative push-apart
  const liveBadges = computed(() => {
    const items = []
    for (const series of visibleDataSeries.value) {
      if (!series.visible) continue
      const pt = latestPoint(series.data)
      if (!pt) continue
      const rawY = getY(pt.value)
      items.push({
        id: series.id,
        color: series.color,
        rawX: getX(pt.time),
        rawY,
        y: rawY,
        text: formatReadout(pt.value)
      })
    }
    if (!items.length) return []
    const minY = currentMargin.top + 9
    const maxY = Math.max(minY, chartSize.value.height - currentMargin.bottom - 9)
    const minGap = 20
    items.sort((a, b) => a.rawY - b.rawY)
    for (let iter = 0; iter < 8; iter++) {
      for (let i = 1; i < items.length; i++) {
        const diff = items[i].y - items[i - 1].y
        if (diff < minGap) {
          const push = (minGap - diff) / 2
          items[i - 1].y -= push
          items[i].y += push
        }
      }
      if (items[0].y < minY) items[0].y = minY
      for (let i = 1; i < items.length; i++) {
        if (items[i].y < items[i - 1].y + minGap) items[i].y = items[i - 1].y + minGap
      }
      const overflow = items[items.length - 1].y - maxY
      if (overflow > 0) {
        items[items.length - 1].y = maxY
        for (let i = items.length - 2; i >= 0; i--) {
          if (items[i].y > items[i + 1].y - minGap) items[i].y = Math.max(minY, items[i + 1].y - minGap)
        }
      }
    }
    return items
  })

  const onChartHover = (event) => {
    const rect = event.currentTarget?.getBoundingClientRect?.()
    if (!rect) return
    const x = event.clientX - rect.left
    if (x < currentMargin.left || x > chartSize.value.width - currentMargin.right) {
      hoverX.value = null
      return
    }
    hoverX.value = x
  }

  const onChartLeave = () => { hoverX.value = null }

  const hoverReadout = computed(() => {
    if (hoverX.value === null || !visibleDataSeries.value.length) return null
    const chartWidth = Math.max(1, chartSize.value.width - currentMargin.left - currentMargin.right)
    const ratio = Math.max(0, Math.min(1, (hoverX.value - currentMargin.left) / chartWidth))
    const viewRange = view.value
    const targetTime = viewRange.start + ratio * viewRange.duration
    const rel = targetTime - viewRange.end
    const items = []
    for (const series of visibleDataSeries.value) {
      if (!series.visible || !series.data.length) continue
      let best = null
      let bestDiff = Infinity
      for (const p of series.data) {
        const diff = Math.abs(p.time - targetTime)
        if (diff < bestDiff) { bestDiff = diff; best = p }
      }
      if (best) items.push({ id: series.id, name: series.name, color: series.color, value: formatReadout(best.value) })
    }
    if (!items.length) return null
    const rightSide = hoverX.value > chartSize.value.width - 210
    return {
      x: hoverX.value,
      timeLabel: formatRelativeTime(rel, viewRange.duration),
      items,
      style: {
        left: rightSide ? `${Math.max(8, hoverX.value - 172)}px` : `${hoverX.value + 12}px`,
        top: '14px'
      }
    }
  })

  const pauseChart = () => {
    if (isPaused.value) {
      isPaused.value = false
      pausedAt.value = null
      panOffsetMs.value = 0
      renderNow.value = Date.now()
    } else {
      isPaused.value = true
      pausedAt.value = renderNow.value
    }
  }

  const resetZoom = () => {
    resetTimeAxis()
    isPaused.value = false
    pausedAt.value = null
    renderNow.value = Date.now()
  }

  const handleZoom = (event) => {
    event.preventDefault()
    const delta = event.deltaY > 0 ? 0.9 : 1.1
    zoomLevel.value = Math.max(1, Math.min(10, zoomLevel.value * delta))
  }

  const startPan = (event) => {
    if (!isPaused.value) {
      isPaused.value = true
      pausedAt.value = renderNow.value
    }
    isPanning.value = true
    panStart.value = { x: event.clientX, y: event.clientY }
  }

  const handlePan = (event) => {
    if (!isPanning.value) return
    const deltaX = event.clientX - panStart.value.x
    const chartWidth = Math.max(1, chartSize.value.width - currentMargin.left - currentMargin.right)
    const viewDuration = (timeWindow.value * 1000) / zoomLevel.value
    panOffsetMs.value = Math.max(0, panOffsetMs.value + (deltaX / chartWidth) * viewDuration)
    panStart.value = { x: event.clientX, y: event.clientY }
  }

  const endPan = () => { isPanning.value = false }

  const updateChartSize = () => {
    const node = chartContainer.value
    if (!node) return
    const rect = node.getBoundingClientRect()
    const fallback = !rect.width || !rect.height
    const parent = fallback && node.parentElement?.getBoundingClientRect()
    chartSize.value = {
      width: fallback ? Math.max(300, parent ? parent.width - 8 : 800) : Math.max(rect.width, 260),
      height: fallback ? Math.max(120, parent ? parent.height - 8 : 220) : Math.max(rect.height, 110)
    }
  }

  const resetTimeAxis = () => {
    zoomLevel.value = 1
    panOffsetMs.value = 0
  }

  watch([() => props.active, chartContainer], ([active, container], _, onCleanup) => {
    if (!active || !container) return
    updateChartSize()
    chartReady.value = true
    if (!isPaused.value) renderNow.value = Date.now()
    const observer = window.ResizeObserver && new ResizeObserver(updateChartSize)
    if (observer) observer.observe(container)
    else window.addEventListener('resize', updateChartSize)
    const clock = setInterval(() => {
      if (!isPaused.value && visibleDataSeries.value.length) renderNow.value = Date.now()
    }, 250)
    onCleanup(() => {
      clearInterval(clock)
      observer?.disconnect()
      window.removeEventListener('resize', updateChartSize)
    })
  }, { flush: 'post' })

  return {
    chartContainer, chartReady, chartSize, currentMargin, gridSpacing,
    xTicks, yTicks, getX, getY, getLinePath, getAreaPath, getVisibleDataPoints,
    liveBadges, latestValueForSeries,
    hoverReadout, onChartHover, onChartLeave, formatReadout,
    pauseChart, resetZoom, resetTimeAxis, handleZoom, startPan, handlePan, endPan
  }
}
