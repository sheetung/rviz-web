/**
 * ROS 原生 通信 Composable
 */

import { ref, onScopeDispose } from 'vue'
import { useConnectionStore } from './useConnectionStore.js'
import { debugLog } from '../utils/debug.js'
export function useRosClient() {
  const connectionStore = useConnectionStore()
  const subscribedTopics = ref(new Map())
  
  /**
   * 订阅 ROS 主题
   * @param {string} topic 主题名称
   * @param {string} messageType 消息类型
   * @param {Function} callback 消息回调函数
   */
  const subscribe = (topic, messageType, callback, options = {}) => {
    debugLog(`[useRosClient] 订阅请求: ${topic}, 连接状态: ${connectionStore.isConnected}`)
    
    // 登记订阅意图；由 Store 在首次握手和重连时发送，控制指令不走此队列。
    // Distinct handles may share a topic (or even the same caller callback).
    const handler = message => callback(message)
    const success = connectionStore.subscribeTopic(topic, messageType, handler, options)
    debugLog(`[useRosClient] connectionStore.subscribeTopic返回:`, success)
    
    if (success) {
      const subscription = {
        topic,
        messageType,
        callback: handler,
        timestamp: Date.now()
      }
      
      if (!subscribedTopics.value.has(topic)) subscribedTopics.value.set(topic, new Map())
      subscribedTopics.value.get(topic).set(handler, subscription)
      debugLog(`[useRosClient] ✅ 订阅成功: ${topic}`)
      return subscription
    } else {
      console.error(`[useRosClient] ❌ 订阅失败: ${topic}`)
      return null
    }
  }
  
  /**
   * 取消订阅主题
   * @param {string|object} topicOrSubscription 主题名称或订阅对象
   */
  const unsubscribe = (topicOrSubscription) => {
    const byTopic = typeof topicOrSubscription === 'string'
    const topic = byTopic ? topicOrSubscription : topicOrSubscription?.topic
    const handles = subscribedTopics.value.get(topic)
    if (!handles) return false
    const handlers = byTopic ? handles.keys() : [topicOrSubscription.callback]
    for (const handler of handlers) {
      if (!handles.delete(handler)) return false
      connectionStore.unsubscribeTopic(topic, handler)
    }
    if (!handles.size) subscribedTopics.value.delete(topic)
    return true
  }
  
  /**
   * 发布消息到主题
   * @param {string} topic 主题名称
   * @param {string} messageType 消息类型
   * @param {Object} message 消息内容
   */
  const publish = (topic, messageType, message) => {
    return connectionStore.publishMessage(topic, messageType, message)
  }
  
  /**
   * 获取主题列表
   */
  const getTopics = () => {
    return connectionStore.getTopics()
  }
  
  /**
   * 获取节点列表
   */
  const getNodes = () => {
    return connectionStore.getNodes()
  }
  
  /**
   * 获取主题类型映射
   */
  const getTopicTypes = () => {
    return connectionStore.getTopicTypes()
  }
  
  /**
   * 获取主题频率信息
   */
  const getTopicFrequencies = () => {
    return connectionStore.getTopicFrequencies()
  }
  
  /**
   * 获取服务列表
   */
  const getServices = () => {
    return connectionStore.getServices()
  }
  
  /**
   * 获取服务类型映射
   */
  const getServiceTypes = () => {
    return connectionStore.getServiceTypes()
  }
  
  /**
   * 获取参数列表
   */
  const getParams = () => {
    return connectionStore.getParams()
  }
  
  /**
   * 创建点云订阅
   * @param {string} topic 点云主题
   * @param {Function} callback 回调函数
   */
  const subscribePointCloud = (topic, callback) => {
    return subscribe(topic, 'sensor_msgs/msg/PointCloud2', callback)
  }
  
  /**
   * 创建激光雷达订阅
   * @param {string} topic 激光雷达主题
   * @param {Function} callback 回调函数
   */
  const subscribeLaserScan = (topic, callback) => {
    return subscribe(topic, 'sensor_msgs/msg/LaserScan', callback)
  }
  
  /**
   * 创建标记订阅
   * @param {string} topic 标记主题
   * @param {Function} callback 回调函数
   */
  const subscribeMarker = (topic, callback) => {
    return subscribe(topic, 'visualization_msgs/msg/Marker', callback)
  }
  
  /**
   * 创建标记数组订阅
   * @param {string} topic 标记数组主题
   * @param {Function} callback 回调函数
   */
  const subscribeMarkerArray = (topic, callback) => {
    return subscribe(topic, 'visualization_msgs/msg/MarkerArray', callback)
  }
  
  /**
   * 创建图像订阅
   * @param {string} topic 图像主题
   * @param {Function} callback 回调函数
   */
  const subscribeImage = (topic, callback) => {
    return subscribe(topic, 'sensor_msgs/msg/Image', callback)
  }
  
  /**
   * 创建路径订阅
   * @param {string} topic 路径主题
   * @param {Function} callback 回调函数
   */
  const subscribePath = (topic, callback) => {
    return subscribe(topic, 'nav_msgs/msg/Path', callback)
  }
  
  /**
   * 创建栅格地图订阅
   * @param {string} topic 栅格地图主题
   * @param {Function} callback 回调函数
   */
  const subscribeOccupancyGrid = (topic, callback) => {
    return subscribe(topic, 'nav_msgs/msg/OccupancyGrid', callback)
  }
  
  /**
   * 发布速度命令
   * @param {Object} twist 速度命令 {linear: {x, y, z}, angular: {x, y, z}}
   */
  const publishTwist = (topic, twist) => {
    return publish(topic, 'geometry_msgs/msg/Twist', twist)
  }
  
  /**
   * 发布姿态
   * @param {Object} pose 姿态 {position: {x, y, z}, orientation: {x, y, z, w}}
   */
  const publishPose = (topic, pose) => {
    return publish(topic, 'geometry_msgs/msg/Pose', pose)
  }
  
  // 组件卸载时清理订阅
  onScopeDispose(() => {
    subscribedTopics.value.forEach((_, topic) => {
      unsubscribe(topic)
    })
  })
  
  return {
    // 基础方法
    initializeConnection: connectionStore.initializeConnection,
    subscribe,
    unsubscribe,
    publish,
    getTopics,
    getNodes,
    getTopicTypes,
    getTopicFrequencies,
    getServices,
    getServiceTypes,
    getParams,
    
    // 传感器数据订阅
    subscribePointCloud,
    subscribeLaserScan,
    subscribeImage,
    
    // 可视化订阅
    subscribeMarker,
    subscribeMarkerArray,
    subscribePath,
    subscribeOccupancyGrid,
    
    // 发布方法
    publishTwist,
    publishPose,
    
    // 状态必须动态读取 Store。直接赋值会保存 composable 创建时的布尔快照，
    // 导致后续已经连上 WebSocket，发布路径仍误判为未连接。
    get isConnected() {
      return connectionStore.isConnected
    },
    subscribedTopics: subscribedTopics.value
  }
}
