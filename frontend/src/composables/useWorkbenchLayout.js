import { nextTick, ref, onBeforeUnmount } from 'vue'
import { createSplitterGesture } from '../utils/splitterGesture.js'

export const DEFAULT_SIDE_PANEL_HEIGHTS = {
  gps: 220,
  goal: 220,
  topics: 560,
  settings: 360,
  chart: 300
}

const SIDE_PANEL_MIN_HEIGHTS = {
  gps: 160,
  goal: 180,
  topics: 320,
  settings: 260,
  chart: 220
}

export function useWorkbenchLayout(settingsSnapshot, scene3dRef) {
  const showChartDock = ref(false)
  const settingsCollapsed = ref(true)
  const tabletSidebarWidth = ref(320)
  const drawerHeight = ref(null)
  const sceneWidth = ref(68)
  const sidebarCollapsed = ref(window.matchMedia('(max-width: 900px), (pointer: coarse) and (orientation: portrait)').matches)
  const startWidth = ref(0)
  const sidePanelHeights = ref({ ...DEFAULT_SIDE_PANEL_HEIGHTS })
  const sidePanelResizeState = ref({
    panelId: '',
    startY: 0,
    startHeight: 0
  })

  const setPanelCollapsed = (panelId, collapsed) => {
    const nextCollapsed = collapsed === true
    if (panelId === 'settings') settingsCollapsed.value = nextCollapsed
    if (panelId === 'chart') showChartDock.value = !nextCollapsed
    settingsSnapshot.value.layout.collapsedPanels = {
      ...settingsSnapshot.value.layout.collapsedPanels,
      [panelId]: nextCollapsed
    }
  }

  const normalizeSidePanelHeights = (panelHeights = {}) => {
    return Object.keys(DEFAULT_SIDE_PANEL_HEIGHTS).reduce((heights, panelId) => {
      const value = Number(panelHeights[panelId])
      const fallback = DEFAULT_SIDE_PANEL_HEIGHTS[panelId]
      const minHeight = SIDE_PANEL_MIN_HEIGHTS[panelId] || 120
      heights[panelId] = Math.max(minHeight, Number.isFinite(value) ? value : fallback)
      return heights
    }, {})
  }

  const syncSidePanelHeightsToSettings = () => {
    settingsSnapshot.value.layout.panelHeights = normalizeSidePanelHeights(sidePanelHeights.value)
  }

  const getPoseGoalHeight = () => Math.max(
    sidePanelHeights.value.gps || DEFAULT_SIDE_PANEL_HEIGHTS.gps,
    sidePanelHeights.value.goal || DEFAULT_SIDE_PANEL_HEIGHTS.goal
  )

  const getSidePanelStyle = (panelId) => ({
    height: `${['gps', 'goal'].includes(panelId)
      ? getPoseGoalHeight()
      : sidePanelHeights.value[panelId] || DEFAULT_SIDE_PANEL_HEIGHTS[panelId]}px`
  })

  const getChartDockStyle = () => ({
    height: `${Math.max(220, Math.min(480, sidePanelHeights.value.chart || DEFAULT_SIDE_PANEL_HEIGHTS.chart))}px`
  })

  const toggleChartDock = () => {
    setPanelCollapsed('chart', showChartDock.value)
    nextTick(() => scene3dRef.value?.handleResize?.())
  }
  let chartPointer = null
  let chartStartHeight = 300
  const chartGesture = createSplitterGesture({
    onToggle: toggleChartDock,
    onResize: (deltaY) => {
      if (!showChartDock.value) return
      const nextHeight = Math.max(220, Math.min(480, chartStartHeight - deltaY))
      sidePanelHeights.value = { ...sidePanelHeights.value, chart: Math.round(nextHeight) }
      syncSidePanelHeightsToSettings()
    }
  })

  const startChartDockResize = (event) => {
    if (!event.isPrimary || event.button !== 0 || chartPointer !== null) return
    chartPointer = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    chartStartHeight = Math.max(220, Math.min(480, sidePanelHeights.value.chart || DEFAULT_SIDE_PANEL_HEIGHTS.chart))
    // The gesture's first axis is the resize axis: Y for this divider.
    chartGesture.start(event.clientY, event.clientX)
    document.body.style.userSelect = 'none'
    document.body.style.cursor = showChartDock.value ? 'row-resize' : 'pointer'
  }

  const handleChartDockMove = (event) => {
    if (event.pointerId === chartPointer) chartGesture.move(event.clientY, event.clientX)
  }

  const cancelChartDockResize = () => {
    if (chartPointer === null) return
    chartPointer = null
    chartGesture.cancel()
    document.body.style.userSelect = ''
    document.body.style.cursor = ''
  }

  const stopChartDockResize = (event) => {
    if (event.pointerId !== chartPointer) return
    chartGesture.end(event.clientY, event.clientX)
    cancelChartDockResize()
    nextTick(() => scene3dRef.value?.handleResize?.())
  }

  const onChartDockClick = (event) => {
    if (event.detail === 0) toggleChartDock()
  }

  const startSidePanelResize = (event, panelId) => {
    event.preventDefault()
    const clientY = event.type === 'mousedown' ? event.clientY : event.touches[0].clientY
    sidePanelResizeState.value = {
      panelId,
      startY: clientY,
      startHeight: panelId === 'poseGoal'
        ? getPoseGoalHeight()
        : sidePanelHeights.value[panelId] || DEFAULT_SIDE_PANEL_HEIGHTS[panelId]
    }

    document.addEventListener('mousemove', handleSidePanelResize)
    document.addEventListener('mouseup', stopSidePanelResize)
    document.addEventListener('touchmove', handleSidePanelResize, { passive: false })
    document.addEventListener('touchend', stopSidePanelResize)
    document.addEventListener('touchcancel', stopSidePanelResize)

    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'row-resize'
  }

  const handleSidePanelResize = (event) => {
    const { panelId, startY, startHeight } = sidePanelResizeState.value
    if (!panelId) return

    event.preventDefault()
    const clientY = event.type === 'mousemove' ? event.clientY : event.touches[0].clientY
    const minHeight = panelId === 'poseGoal'
      ? Math.max(SIDE_PANEL_MIN_HEIGHTS.gps, SIDE_PANEL_MIN_HEIGHTS.goal)
      : SIDE_PANEL_MIN_HEIGHTS[panelId] || 120
    const nextHeight = Math.max(minHeight, startHeight + clientY - startY)

    sidePanelHeights.value = {
      ...sidePanelHeights.value,
      ...(panelId === 'poseGoal'
        ? { gps: Math.round(nextHeight), goal: Math.round(nextHeight) }
        : { [panelId]: Math.round(nextHeight) })
    }
    syncSidePanelHeightsToSettings()
  }

  const stopSidePanelResize = () => {
    sidePanelResizeState.value = {
      panelId: '',
      startY: 0,
      startHeight: 0
    }

    document.removeEventListener('mousemove', handleSidePanelResize)
    document.removeEventListener('mouseup', stopSidePanelResize)
    document.removeEventListener('touchmove', handleSidePanelResize)
    document.removeEventListener('touchend', stopSidePanelResize)
    document.removeEventListener('touchcancel', stopSidePanelResize)

    document.body.style.userSelect = ''
    document.body.style.cursor = ''
  }

  const toggleSidebar = () => {
    sidebarCollapsed.value = !sidebarCollapsed.value
    nextTick(() => scene3dRef.value?.handleResize?.())
  }
  let splitterPointer = null
  let splitterContainerWidth = 1
  let splitterContainerHeight = 1
  let splitterStartSize = 0
  let splitterStacked = false
  let splitterCompact = false
  const splitterGesture = createSplitterGesture({
    onToggle: toggleSidebar,
    onResize: (deltaX) => {
      if (sidebarCollapsed.value) return
      if (splitterStacked) {
        drawerHeight.value = Math.round(Math.max(140, Math.min(splitterContainerHeight * 0.65, splitterStartSize - deltaX)))
        return
      }
      if (splitterCompact) {
        tabletSidebarWidth.value = Math.round(Math.max(280, Math.min(460, splitterContainerWidth * 0.48, splitterStartSize - deltaX)))
        return
      }
      const width = Math.max(42, Math.min(78, startWidth.value + deltaX / splitterContainerWidth * 100))
      sceneWidth.value = width
      settingsSnapshot.value.layout.sceneWidth = Number(width.toFixed(2))
    }
  })

  const startSplitterResize = (event) => {
    if (!event.isPrimary || event.button !== 0 || splitterPointer !== null) return
    splitterPointer = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    startWidth.value = sceneWidth.value
    const parent = event.currentTarget.parentElement
    const sidebar = parent.querySelector('.side-section')
    splitterStacked = window.matchMedia('(max-width: 900px), (pointer: coarse) and (orientation: portrait)').matches
    splitterCompact = window.matchMedia('(max-width: 1100px), (pointer: coarse)').matches
    splitterContainerWidth = Math.max(1, parent.clientWidth - (splitterCompact ? 20 : 16))
    splitterContainerHeight = Math.max(1, parent.clientHeight)
    splitterStartSize = splitterStacked ? sidebar.clientHeight : sidebar.clientWidth
    splitterGesture.start(...splitterCoordinates(event))
    document.body.style.userSelect = 'none'
    document.body.style.cursor = sidebarCollapsed.value ? 'pointer' : splitterStacked ? 'row-resize' : 'col-resize'
  }

  const splitterCoordinates = (event) => splitterStacked
    ? [event.clientY, event.clientX]
    : [event.clientX, event.clientY]

  const handleSplitterMove = (event) => {
    if (event.pointerId === splitterPointer) splitterGesture.move(...splitterCoordinates(event))
  }

  const cancelSplitterResize = () => {
    if (splitterPointer === null) return
    splitterPointer = null
    splitterGesture.cancel()
    document.body.style.userSelect = ''
    document.body.style.cursor = ''
  }

  const stopSplitterResize = (event) => {
    if (event.pointerId !== splitterPointer) return
    splitterGesture.end(...splitterCoordinates(event))
    cancelSplitterResize()
    nextTick(() => scene3dRef.value?.handleResize?.())
  }

  // Pointer activation is handled above; native keyboard/AT clicks have detail=0.
  const onSplitterClick = (event) => {
    if (event.detail === 0) toggleSidebar()
  }

  const restoreLayout = settings => {
    setPanelCollapsed('chart', settings.collapsedPanels?.chart !== false)
    if (typeof settings.sceneWidth === 'number') {
      const nextWidth = Math.max(42, Math.min(78, settings.sceneWidth))
      sceneWidth.value = nextWidth
      settingsSnapshot.value.layout.sceneWidth = Number(nextWidth.toFixed(2))
      nextTick(() => {
        scene3dRef.value?.handleResize?.()
      })
    }
    if (settings.panelHeights) {
      sidePanelHeights.value = normalizeSidePanelHeights(settings.panelHeights)
      syncSidePanelHeightsToSettings()
    }
    if (settings.collapsedPanels) {
      if (typeof settings.collapsedPanels.settings === 'boolean') {
        setPanelCollapsed('settings', settings.collapsedPanels.settings)
      }
    }
  }

  const captureLayout = () => {
    settingsSnapshot.value.layout.sceneWidth = Number(sceneWidth.value.toFixed(2))
    syncSidePanelHeightsToSettings()
    settingsSnapshot.value.layout.collapsedPanels = {
      ...settingsSnapshot.value.layout.collapsedPanels,
      settings: settingsCollapsed.value,
      chart: !showChartDock.value
    }
  }

  onBeforeUnmount(() => {
    stopSidePanelResize()
    cancelChartDockResize()
    cancelSplitterResize()
  })

  return {
    showChartDock, toggleChartDock, settingsCollapsed, setPanelCollapsed,
    tabletSidebarWidth, drawerHeight, sceneWidth, sidebarCollapsed, sidePanelHeights,
    handleSplitterMove, stopSplitterResize, cancelSplitterResize, onSplitterClick,
    startSplitterResize, getSidePanelStyle, getChartDockStyle, startSidePanelResize,
    startChartDockResize, handleChartDockMove, stopChartDockResize, cancelChartDockResize,
    onChartDockClick, restoreLayout, captureLayout
  }
}
