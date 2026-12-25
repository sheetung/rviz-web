import { ref, computed, markRaw, watch } from 'vue'
import { createChartSampler } from '../utils/chartSampler.js'
import { parseNumericMessageFields } from '../utils/chartTopics.js'
import { defaultChartFields } from '../utils/chartFields.js'
import { systemMessage } from './useSystemMessage.js'

export function useChartSubscriptions(props, rosClient, availableTopics) {
  const expandedTopics = ref([])
  const timeWindow = ref(30)
  const renderNow = ref(Date.now())
  const isPaused = ref(false)
  const getMaxDataPoints = () => timeWindow.value * 10
  const sampler = createChartSampler()
  const dataSeries = ref([])
  const visibleDataSeries = computed(() => dataSeries.value.filter(series => series.visible))
  let seriesIdCounter = 0
  const subscriptions = new Map() // topic -> subscription
  const fieldDiscoverySubscriptions = new Map() // topic -> 一次性字段发现订阅
  const fieldDiscoveryTimers = new Map() // topic -> 字段发现超时定时器
  const parsedTopicFields = ref(new Map()) // topic -> fields[] 存储解析后的字段

  // 判断某topic的字段是否为空或仅包含解析占位
  const isFieldsParsingOrEmpty = (topicName) => {
    if (!parsedTopicFields.value.has(topicName)) return true
    const fields = parsedTopicFields.value.get(topicName) || []
    if (!Array.isArray(fields) || fields.length === 0) return true
    return fields.every(f =>
      f?.isParsing === true ||
      f?.needsDiscovery === true ||
      String(f?.type || '').toLowerCase() === 'parsing'
    )
  }

  const getTopicFields = topic => parsedTopicFields.value.get(topic.value) || defaultChartFields(topic.messageType)
  const ensureTopicFieldsOnExpand = (topic) => {
    const topicName = topic.value
    const existing = parsedTopicFields.value.get(topicName)
    if (!Array.isArray(existing) || existing.length === 0 || isFieldsParsingOrEmpty(topicName)) {
      const defaults = getTopicFields(topic)
      parsedTopicFields.value.set(topicName, defaults)
    }

    if (isFieldsParsingOrEmpty(topicName)) {
      startFieldDiscovery(topic)
    }
  }

  const isFieldSelected = (topicName, fieldPath) => {
    return dataSeries.value.some(s => s.topic === topicName && s.fieldPath === fieldPath)
  }

  const markTopicHasData = (topicName, hz) => {
    const topic = availableTopics.value.find(item => item.value === topicName)
    if (!topic) return
    topic.isActive = true
    topic.status = hz > 0 ? `${hz.toFixed(1)} Hz` : '有数据'
  }

  const updateParsedTopicFields = (topicName, message) => {
    const fields = parseNumericMessageFields(message)
    if (!fields.length) return false
    parsedTopicFields.value.set(topicName, fields)
    return true
  }

  const stopFieldDiscovery = (topicName) => {
    const timer = fieldDiscoveryTimers.get(topicName)
    if (timer) {
      clearTimeout(timer)
      fieldDiscoveryTimers.delete(topicName)
    }

    const subscription = fieldDiscoverySubscriptions.get(topicName)
    if (subscription) {
      fieldDiscoverySubscriptions.delete(topicName)
      rosClient.unsubscribe(subscription)
    }
  }

  const startFieldDiscovery = (topic) => {
    const topicName = topic.value
    if (
      !rosClient.isConnected ||
      subscriptions.has(topicName) ||
      fieldDiscoverySubscriptions.has(topicName)
    ) {
      return
    }

    parsedTopicFields.value.set(topicName, [{
      name: '正在等待第一条消息...',
      path: '_parsing',
      type: 'parsing',
      isParsing: true
    }])

    const subscription = rosClient.subscribe(
      topicName,
      topic.messageType,
      message => {
        markTopicHasData(topicName)
        if (updateParsedTopicFields(topicName, message)) {
          stopFieldDiscovery(topicName)
        }
      }
    )

    if (!subscription) {
      parsedTopicFields.value.set(topicName, [{
        name: '订阅失败，请返回后重试',
        path: '_discovery_failed',
        type: 'unavailable',
        needsDiscovery: true
      }])
      return
    }

    fieldDiscoverySubscriptions.set(topicName, subscription)
    fieldDiscoveryTimers.set(topicName, setTimeout(() => {
      stopFieldDiscovery(topicName)
      if (isFieldsParsingOrEmpty(topicName)) {
        parsedTopicFields.value.set(topicName, [{
          name: '暂未收到消息，请返回后重试',
          path: '_discovery_timeout',
          type: 'unavailable',
          needsDiscovery: true
        }])
      }
    }, 5000))
  }

  // 展开/折叠主题
  const expandTopic = (topic) => {
    const index = expandedTopics.value.indexOf(topic.value)
    if (index === -1) {
      expandedTopics.value.push(topic.value)
      // 展开时确保有内容可显示
      ensureTopicFieldsOnExpand(topic)
    } else {
      expandedTopics.value.splice(index, 1)
      stopFieldDiscovery(topic.value)
    }
  }

  // 添加或移除数据系列（再次点击删除）
  const addDataSeries = (topicName, field, messageType) => {
    // 检查是否已经存在相同的数据系列
    const existingSeriesIndex = dataSeries.value.findIndex(s =>
      s.topic === topicName && s.fieldPath === field.path
    )

    if (existingSeriesIndex !== -1) {
      // 如果已经存在，删除它
      const existingSeries = dataSeries.value[existingSeriesIndex]
      removeDataSeries(existingSeries.id)

      return
    }

    // 如果不存在，添加新的数据系列
    const seriesId = `${topicName}_${field.path}_${++seriesIdCounter}`
    const color = `var(--chart-series-${(seriesIdCounter - 1) % 15 + 1})`

    const newSeries = {
      id: seriesId,
      name: field.name,
      fullName: `${topicName}/${field.name}`,
      topic: topicName,
      fieldPath: field.path,
      messageType: messageType,
      color: color,
      data: markRaw([]),
      visible: true,
      yAxisIndex: 0
    }

    dataSeries.value.push(newSeries)

    // 订阅主题如果还未订阅
    if (!subscriptions.has(topicName)) {
      subscribeToTopic(topicName, messageType)
    }

    systemMessage.success(`已添加数据系列: ${field.name}`)
  }

  // 移除数据系列
  const removeDataSeries = (seriesId) => {
    const index = dataSeries.value.findIndex(s => s.id === seriesId)
    if (index !== -1) {
      const series = dataSeries.value[index]
      dataSeries.value.splice(index, 1)

      // 检查是否还有其他系列使用该主题
      const hasOtherSeries = dataSeries.value.some(s => s.topic === series.topic)
      if (!hasOtherSeries && subscriptions.has(series.topic)) {
        rosClient.unsubscribe(subscriptions.get(series.topic))
        subscriptions.delete(series.topic)
        sampler.forget(series.topic)

      }

      systemMessage.info(`已移除数据系列: ${series.name}`)
    }
  }

  // 切换系列可见性
  const toggleSeriesVisibility = (seriesId) => {
    const series = dataSeries.value.find(s => s.id === seriesId)
    if (series) {
      series.visible = !series.visible
    }
  }

  const subscribeToTopic = (topicName, messageType) => {
    stopFieldDiscovery(topicName)
    const handle = rosClient.subscribe(topicName, messageType, message => {
      if (!props.active || isPaused.value) return
      const timestamp = Date.now()
      const sample = sampler.sample(topicName, message, timestamp, dataSeries.value, timeWindow.value, getMaxDataPoints())
      if (!sample) return
      renderNow.value = timestamp
      markTopicHasData(topicName, sample.hz)
      if (isFieldsParsingOrEmpty(topicName)) updateParsedTopicFields(topicName, message)
    })
    if (handle) subscriptions.set(topicName, handle)
    else systemMessage.error(`订阅 ${topicName} 失败`)
  }

  const clearChart = () => {
    sampler.reset()
    dataSeries.value.forEach(series => { series.data = markRaw([]) })
  }
  const changeWindow = seconds => {
    timeWindow.value = seconds
    sampler.reset()
    const limit = getMaxDataPoints()
    for (const series of dataSeries.value) {
      if (series.data.length > limit) series.data = markRaw(series.data.slice(-limit))
    }
  }

  // The dock stays mounted when folded. Keep the user's curves, not their subscriptions.
  watch(() => props.active, (active, _, onCleanup) => {
    if (!active) return
    for (const series of dataSeries.value) {
      if (!subscriptions.has(series.topic)) subscribeToTopic(series.topic, series.messageType)
    }
    onCleanup(() => {
      Array.from(fieldDiscoverySubscriptions.keys()).forEach(stopFieldDiscovery)
      subscriptions.forEach(handle => rosClient.unsubscribe(handle))
      subscriptions.clear()
      sampler.reset()
    })
  }, { immediate: true })

  return {
    expandedTopics, expandTopic, getTopicFields, isFieldSelected, isPaused, renderNow,
    dataSeries, visibleDataSeries, addDataSeries, removeDataSeries, toggleSeriesVisibility,
    timeWindow, changeWindow, clearChart
  }
}
