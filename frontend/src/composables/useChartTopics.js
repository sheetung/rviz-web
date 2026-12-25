import { computed, ref, watch } from 'vue'
import { getTopicFrequencyState, supportsDynamicChartFields } from '../utils/chartTopics.js'
import { systemMessage } from './useSystemMessage.js'

export function useChartTopics(props, rosClient) {
  const availableTopics = ref([])
  const topicSearchText = ref('')
  let requestId = 0

  const filteredAvailableTopics = computed(() => {
    const text = topicSearchText.value.toLowerCase()
    return !text ? availableTopics.value : availableTopics.value.filter(topic =>
      topic.value.toLowerCase().includes(text) || topic.messageType.toLowerCase().includes(text)
    )
  })

  const loadTopics = async (notify = false) => {
    if (!props.active || !rosClient.isConnected) {
      if (notify) systemMessage.warning('ROS 未连接')
      return
    }
    const id = ++requestId
    try {
      const [topics, frequencies] = await Promise.all([
        rosClient.getTopics(), rosClient.getTopicFrequencies()
      ])
      if (id !== requestId) return
      const rows = []
      for (const { name, message_type: messageType } of topics || []) {
        if (!name || !messageType) continue
        // Binary clouds/images and visual markers are deliberately excluded.
        if (!supportsDynamicChartFields(messageType) &&
            messageType !== 'nav_msgs/msg/OccupancyGrid' && messageType !== 'tf2_msgs/msg/TFMessage') continue
        rows.push({
          value: name, label: name.split('/').pop() || name, fullName: name, messageType,
          ...getTopicFrequencyState(frequencies?.[name])
        })
      }
      rows.sort((a, b) => (b.frequency ?? -1) - (a.frequency ?? -1))
      availableTopics.value = rows
      if (!notify) return
      if (rows.length) {
        const active = rows.filter(row => row.isActive).length
        systemMessage.success(`发现 ${rows.length} 个可绘图话题（${active} 个已测得频率）`)
      } else systemMessage.warning('当前没有发现可绘图的话题')
    } catch (error) {
      if (id !== requestId) return
      if (notify) systemMessage.fromError(error, '获取话题列表失败')
    }
  }

  const debugRosConnection = async () => {
    try {
      if (!rosClient.isConnected) await rosClient.initializeConnection()
      await loadTopics(true)
    } catch (error) {
      systemMessage.fromError(error, 'ROS 重连失败')
    }
  }

  watch(() => props.active && rosClient.isConnected, (ready, _, onCleanup) => {
    if (!ready) return
    loadTopics()
    const timer = setInterval(loadTopics, 30000)
    onCleanup(() => {
      ++requestId
      clearInterval(timer)
    })
  }, { immediate: true })

  return { availableTopics, topicSearchText, filteredAvailableTopics, loadTopics, debugRosConnection }
}
