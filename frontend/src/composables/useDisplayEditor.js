import { computed, ref } from 'vue'
import { ROS_TOPICS } from '../config/rosTopics.js'
import { getThemeColor } from '../utils/theme.js'
import { normalizePointCloudConfig } from '../utils/pointCloudConfig.js'
import { cloudLegend } from '../utils/pointCloudColors.js'

export function useDisplayEditor(props, emit, availableTopics) {
  const selectedDisplayId = ref('global')
  let displayIdCounter = 0
  const isPathMessageType = (messageType = '') => {
    return messageType.includes('Path') || messageType.includes('PositionCommand')
  }

  const createDefaultDisplayConfig = (messageType) => {
    if (isPathMessageType(messageType || '')) {
      return {
        lineWidth: 2,
        color: getThemeColor('--axis-y')
      }
    }
    if ((messageType || '').includes('MarkerArray')) {
      return {
        color: '',
        opacity: 1
      }
    }
    return {}
  }

  const normalizeDisplayConfig = (messageType, config = {}) => {
    if (messageType?.endsWith('/PointCloud2')) return normalizePointCloudConfig(config)
    return { ...createDefaultDisplayConfig(messageType), ...config }
  }

  const createDisplayTopic = (name, messageType, visible = true, config = {}) => ({
    id: `display_${++displayIdCounter}`,
    name,
    messageType,
    visible,
    previousName: name,
    error: '',
    notice: '',
    pointCount: 0,
    legend: null,
    expanded: false,
    config: normalizeDisplayConfig(messageType, config)
  })
  const createDefaultDisplayTopics = () => [
    createDisplayTopic(ROS_TOPICS.pointCloud, 'sensor_msgs/msg/PointCloud2'),
    createDisplayTopic(ROS_TOPICS.odom, 'nav_msgs/msg/Odometry'),
    createDisplayTopic(ROS_TOPICS.goalMarker, 'visualization_msgs/msg/MarkerArray'),
    createDisplayTopic(ROS_TOPICS.path, 'nav_msgs/msg/Path'),
    createDisplayTopic(ROS_TOPICS.inflatedMap, 'sensor_msgs/msg/PointCloud2')
  ].filter(display => display.name)
  const displayTopics = ref(props.displays.length > 0
    ? props.displays.map(display => createDisplayTopic(display.name, display.messageType, display.visible !== false, display.config))
    : createDefaultDisplayTopics()
  )
  const selectedDisplay = computed(() =>
    displayTopics.value.find(display => display.id === selectedDisplayId.value) || null
  )

  const emitDisplayTopicChange = (action, display, extra = {}) => {
    emit('display-topic-change', {
      action,
      display: {
        name: display.name,
        messageType: display.messageType,
        visible: display.visible,
        config: normalizeDisplayConfig(display.messageType, display.config)
      },
      ...extra
    })
  }

  const addDisplayTopic = (name, messageType) => {
    const existing = displayTopics.value.find(display => display.name === name)
    if (existing) {
      const changedType = messageType !== existing.messageType
      if (changedType) emitDisplayTopicChange('remove', existing)
      const mustSubscribe = changedType || !existing.visible
      existing.visible = true
      existing.messageType = messageType
      existing.config = normalizeDisplayConfig(messageType, changedType ? {} : existing.config)
      emitDisplayTopicChange(mustSubscribe ? 'show' : 'update', existing)
      existing.previousName = name
      selectedDisplayId.value = existing.id
      return
    }
    const display = createDisplayTopic(name, messageType)
    display.expanded = true
    displayTopics.value.push(display)
    emitDisplayTopicChange('add', display)
    selectedDisplayId.value = display.id
  }

  const rememberDisplayName = (display) => {
    display.previousName = display.name
  }

  const updateDisplayTopic = (display) => {
    const selectedTopic = availableTopics.value.find(topic => topic.name === display.name)
    if (selectedTopic?.messageType && selectedTopic.messageType !== 'unknown') {
      display.messageType = selectedTopic.messageType
    }
    if (!display.name || !display.messageType) return
    if (display.previousName !== display.name) {
      display.pointCount = 0
      display.legend = null
      display.error = display.notice = ''
    }
    display.config = normalizeDisplayConfig(display.messageType, display.config)
    emitDisplayTopicChange('update', display, { oldName: display.previousName || display.name })
    display.previousName = display.name
  }

  const toggleDisplayTopic = (display) => {
    emitDisplayTopicChange(display.visible ? 'show' : 'hide', display)
  }

  const toggleDisplayVisible = (display) => {
    display.visible = !display.visible
    if (!display.visible) {
      display.pointCount = 0
      display.legend = null
    }
    toggleDisplayTopic(display)
  }

  const removeDisplayTopic = (display) => {
    displayTopics.value = displayTopics.value.filter(item => item.id !== display.id)
    emitDisplayTopicChange('remove', display)
    if (selectedDisplayId.value === display.id) {
      selectedDisplayId.value = 'global'
    }
  }

  const removeSelectedDisplay = () => {
    if (selectedDisplay.value) {
      removeDisplayTopic(selectedDisplay.value)
    }
  }

  const duplicateSelectedDisplay = () => {
    if (!selectedDisplay.value) return
    const source = selectedDisplay.value
    const copy = createDisplayTopic(source.name, source.messageType, source.visible, source.config)
    copy.expanded = true
    displayTopics.value.push(copy)
    emitDisplayTopicChange(copy.visible ? 'add' : 'hide', copy)
    selectedDisplayId.value = copy.id
  }

  const toggleDisplayExpanded = (display) => {
    selectedDisplayId.value = display.id
    display.expanded = !display.expanded
  }

  const displayTypeLabel = (messageType) => {
    const parts = (messageType || '').split('/')
    return parts[parts.length - 1] || 'Display'
  }

  const displayLabel = (display) => {
    return display.name || displayTypeLabel(display.messageType)
  }

  const isPointCloudDisplay = (display) => (display.messageType || '').includes('PointCloud2')

  const isPathDisplay = (display) => isPathMessageType(display.messageType || '')

  const isMarkerArrayDisplay = (display) => (display.messageType || '').includes('MarkerArray')

  const applyDisplayTopics = () => {
    displayTopics.value.forEach(display => {
      emitDisplayTopicChange(display.visible ? 'add' : 'hide', display)
    })
  }

  const applyDisplays = (displays) => {
    displayTopics.value.forEach(display => emitDisplayTopicChange('remove', display))
    const nextDisplays = Array.isArray(displays) && displays.length > 0
      ? displays
      : createDefaultDisplayTopics()
    displayTopics.value = nextDisplays
      .filter(display => display.name && display.messageType)
      .map(display => createDisplayTopic(display.name, display.messageType, display.visible !== false, display.config))
    selectedDisplayId.value = 'global'
    applyDisplayTopics()
  }

  const getDisplays = () => displayTopics.value.map(display => ({
    name: display.name,
    messageType: display.messageType,
    visible: display.visible,
    config: normalizeDisplayConfig(display.messageType, display.config)
  }))

  const setDisplayStatus = (topic, error = '', notice = '', pointCount = 0, coloring = null) => {
    const display = displayTopics.value.find(item => item.name === topic)
    if (display) {
      display.error = error
      display.notice = notice
      display.pointCount = pointCount
      const legend = cloudLegend(coloring)
      if (!legend || !display.legend || Object.keys(legend).some(key => legend[key] !== display.legend[key])) {
        display.legend = legend
      }
    }
  }

  return {
    displayTopics, selectedDisplay, selectedDisplayId, addDisplayTopic, toggleDisplayExpanded,
    displayTypeLabel, displayLabel, isPointCloudDisplay, isPathDisplay, isMarkerArrayDisplay,
    rememberDisplayName, emitDisplayTopicChange, updateDisplayTopic, toggleDisplayTopic,
    toggleDisplayVisible, removeSelectedDisplay, removeDisplayTopic, duplicateSelectedDisplay,
    applyDisplays, getDisplays, setDisplayStatus
  }
}
