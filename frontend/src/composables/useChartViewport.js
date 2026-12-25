import { ref, computed, watch } from 'vue'

export function useChartViewport(props, visibleDataSeries, timeWindow, isPaused, renderNow) {
  const chartContainer = ref(null)
  const chartReady = ref(false)
  const currentMargin = { top: 18, right: 62, bottom: 26, left: 52 }
  const hoverX = ref(null)
  const chartSize = ref({ width: 300, height: 200 })
  const pausedAt = ref(null)
  const zoomLevel = ref(1)
  const panOffsetMs = ref(0)
  const isPanning = ref(false)
  const panStart = ref({ x: 0, y: 0 })

  // 计算栅格间距，使其与坐标轴刻度匹配
  const gridSpacing = computed(() => {
    const currentMargins = currentMargin
    const chartWidth = chartSize.value.width - currentMargins.left - currentMargins.right
    const chartHeight = chartSize.value.height - currentMargins.top - currentMargins.bottom

    // 使用适中的栅格密度
    const xSpacing = Math.max(20, Math.floor(chartWidth / 20)) // 至少20px间距，最多20个格子
    const ySpacing = Math.max(20, Math.floor(chartHeight / 15)) // 至少20px间距，最多15个格子
    return { x: xSpacing, y: ySpacing }
  })

  const view = computed(() => {
    const duration = (timeWindow.value * 1000) / zoomLevel.value
    const referenceTime = pausedAt.value ?? renderNow.value
    const end = referenceTime - panOffsetMs.value
    return { start: end - duration, end, duration }
  })

  const formatRelativeTime = (milliseconds, viewDuration) => {
    if (Math.abs(milliseconds) < 50) {
      return viewDuration >= 60000 ? '0min' : '0s'
    }

    if (viewDuration >= 60000) {
      const minutes = milliseconds / 60000
      return `${minutes.toFixed(Math.abs(minutes) < 10 ? 1 : 0)}min`
    }

    const seconds = milliseconds / 1000
    return `${seconds.toFixed(Math.abs(seconds) < 10 ? 1 : 0)}s`
  }

  // 计算Y轴刻度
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
    const range = maxVal - minVal || 1
    const padding = range * 0.1

    const yMin = minVal - padding
    const yMax = maxVal + padding

    const currentMargins = currentMargin
    const chartHeight = chartSize.value.height - currentMargins.top - currentMargins.bottom

    // 根据栅格间距计算合适的刻度数量
    const gridY = gridSpacing.value.y
    const tickCount = Math.max(5, Math.floor(chartHeight / gridY))
    const ticks = []

    for (let i = 0; i <= tickCount; i++) {
      const value = yMin + (yMax - yMin) * (i / tickCount)
      const y = currentMargins.top + chartHeight * (1 - i / tickCount)
      ticks.push({ value, y })
    }

    return ticks
  })

  // 计算X轴刻度
  const xTicks = computed(() => {
    const viewRange = view.value
    const ticks = []
    const currentMargins = currentMargin
    const chartWidth = chartSize.value.width - currentMargins.left - currentMargins.right

    // 保证每个时间标签有足够间距，避免宽屏上刻度过密。
    const tickCount = Math.max(4, Math.min(8, Math.floor(chartWidth / 90)))

    for (let i = 0; i < tickCount; i++) {
      const time = viewRange.start + viewRange.duration * (i / (tickCount - 1))
      const x = currentMargins.left + chartWidth * (i / (tickCount - 1))
      const label = formatRelativeTime(time - viewRange.end, viewRange.duration)
      ticks.push({ x, label, time })
    }

    return ticks
  })

  // 坐标转换
  const getX = (timestamp) => {
    const viewRange = view.value
    const currentMargins = currentMargin
    const chartWidth = chartSize.value.width - currentMargins.left - currentMargins.right
    const ratio = Math.max(0, Math.min(1, (timestamp - viewRange.start) / viewRange.duration))
    return currentMargins.left + chartWidth * ratio
  }

  const getY = (value) => {
    if (yTicks.value.length < 2) return chartSize.value.height / 2

    const minY = yTicks.value[0].value
    const maxY = yTicks.value[yTicks.value.length - 1].value
    const ratio = (value - minY) / (maxY - minY) || 0
    const currentMargins = currentMargin
    return currentMargins.top + (chartSize.value.height - currentMargins.top - currentMargins.bottom) * (1 - ratio)
  }

  // 生成线条路径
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
    const abs = Math.abs(val)
    if (abs >= 1000) return val.toFixed(0)
    if (abs >= 10) return val.toFixed(2)
    return val.toFixed(3)
  }

  const onChartHover = (event) => {
    const rect = event.currentTarget?.getBoundingClientRect?.()
    if (!rect) return
    const x = event.clientX - rect.left
    const minX = currentMargin.left
    const maxX = chartSize.value.width - currentMargin.right
    if (x < minX || x > maxX) {
      hoverX.value = null
      return
    }
    hoverX.value = x
  }

  const onChartLeave = () => {
    hoverX.value = null
  }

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
    const rightSide = hoverX.value > chartSize.value.width - 170
    return {
      x: hoverX.value,
      timeLabel: formatRelativeTime(rel, viewRange.duration),
      items,
      style: {
        left: rightSide ? `${Math.max(8, hoverX.value - 160)}px` : `${hoverX.value + 10}px`,
        top: '14px'
      }
    }
  })

  const getVisibleDataPoints = data => {
    const { start, end } = view.value
    for (let i = data.length - 1; i >= 0; i--) {
      if (data[i].time >= start && data[i].time <= end) return [data[i]]
    }
    return []
  }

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

  // 缩放和平移功能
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

  const endPan = () => {
    isPanning.value = false
  }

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
    hoverReadout, onChartHover, onChartLeave, formatReadout,
    pauseChart, resetZoom, resetTimeAxis, handleZoom, startPan, handlePan, endPan
  }
}
