import { getDefaultVisualizationTopics } from '../../config/rosTopics.js'
import { debugLog } from '../../utils/debug.js'
import { systemMessage } from '../../composables/useSystemMessage.js'

export function createSceneSubscriptions({
  rosClient, connectionStore, displayConfigs, rosSubscriptions, updateVisualization, releaseTopic
}) {
  const defaultVisualizationTopics = getDefaultVisualizationTopics()
  let defaultVisualizationSubscribed = false

  const scheduleDataCheck = subscription => {
    clearTimeout(subscription.checkTimer)
    if (!connectionStore.isConnected || subscription.messageCount) return
    subscription.checkTimer = setTimeout(() => {
      if (!subscription.messageCount && connectionStore.isConnected) {
        systemMessage.warning(`主题 ${subscription.topicName} 可能没有数据发布，请检查ROS系统`)
      }
    }, 5000)
  }

  const subscribeToRosTopic = (topicName, messageType) => {
    if (rosSubscriptions.has(topicName)) return true
    const info = { topicName, messageType, subscribeTime: Date.now(), messageCount: 0, lastMessageTime: 0 }
    const incremental = messageType.includes('PointCloud2') && displayConfigs.get(topicName)?.accumulate === true
    rosSubscriptions.set(topicName, info)
    try {
      info.handle = rosClient.subscribe(topicName, messageType, message => {
        if (!message || rosSubscriptions.get(topicName) !== info) return
        info.messageCount++
        info.lastMessageTime = Date.now()
        updateVisualization(topicName, messageType, message)
      }, { incremental })
      if (!info.handle) throw new Error('未获取订阅句柄')
      scheduleDataCheck(info)
      return true
    } catch (error) {
      rosSubscriptions.delete(topicName)
      systemMessage.error(`订阅主题 ${topicName} 失败: ${error.message}`)
      return false
    }
  }

  const unsubscribeFromRosTopic = topic => {
    const info = rosSubscriptions.get(topic)
    rosSubscriptions.delete(topic)
    clearTimeout(info?.checkTimer)
    try {
      if (info?.handle) rosClient.unsubscribe(info.handle)
    } catch (error) {
      console.error(`取消订阅 ${topic} 失败:`, error)
    } finally {
      releaseTopic(topic)
    }
  }

  const subscribeToDefaultVisualizationTopics = () => {
    if (defaultVisualizationSubscribed) {
      return
    }

    defaultVisualizationSubscribed = true
    defaultVisualizationTopics.forEach(({ topic, type }) => {
      subscribeToRosTopic(topic, type)
    })
    if (defaultVisualizationTopics.length) systemMessage.success('已加载默认显示配置')
  }

  const subscribeToTfTopics = () => {
    if (!connectionStore.capabilities?.message_types?.includes('tf2_msgs/msg/TFMessage')) return
    subscribeToRosTopic('/tf', 'tf2_msgs/msg/TFMessage')
    subscribeToRosTopic('/tf_static', 'tf2_msgs/msg/TFMessage')
  }

  const onConnectionChange = connected => {
    rosSubscriptions.forEach(scheduleDataCheck)
    if (!connected) return
    subscribeToDefaultVisualizationTopics()
    subscribeToTfTopics()
  }

  const dispose = () => {
    // useRosClient owns the underlying handles and releases them on scope stop.
    rosSubscriptions.forEach(info => clearTimeout(info.checkTimer))
    rosSubscriptions.clear()
  }

  const checkSubscriptionStatus = () => {
    const now = Date.now()
    const status = Array.from(rosSubscriptions.values(), info => ({
      topic: info.topicName, type: info.messageType, count: info.messageCount,
      elapsedMs: now - info.subscribeTime,
      lastMessageMs: info.lastMessageTime ? now - info.lastMessageTime : null
    }))
    debugLog('[Scene3D] subscriptions', status)
    return status
  }

  return {
    subscribeToRosTopic, unsubscribeFromRosTopic, subscribeToDefaultVisualizationTopics,
    onConnectionChange, dispose, checkSubscriptionStatus
  }
}
