import { ref, nextTick } from 'vue'
import { systemMessage } from './useSystemMessage.js'

// One display per topic. The position panel may independently own the same
// odometry stream; hiding that display must not stop the vehicle model.
export function useDisplaySync(settingsSnapshot, scene3dRef) {
  const topicConfigRef = ref(null)
  const availableFrameIds = ref([])
  const displaySnapshot = ref([])

  const hasVisibleDisplay = topicName =>
    displaySnapshot.value.some(display => display.visible && display.name === topicName)

  const onOdomTopicChange = (topicName) => {
    const nextTopic = topicName || ''
    const previousTopic = settingsSnapshot.value.position.odomTopic

    settingsSnapshot.value.position.odomTopic = nextTopic
    if (previousTopic && previousTopic !== nextTopic && !hasVisibleDisplay(previousTopic)) {
      scene3dRef.value?.unsubscribeFromRosTopic?.(previousTopic)
    }
    if (!nextTopic) {
      settingsSnapshot.value.position.showRobotModel = false
    }

    scene3dRef.value?.setPositionOdomTopic?.(nextTopic)
    scene3dRef.value?.setRobotModelVisible?.(
      Boolean(nextTopic && settingsSnapshot.value.position.showRobotModel)
    )

    if (nextTopic) {
      ensurePositionOdomSubscription()
    }
  }

  const setDisplayTopicVisible = (topicName, visible) => {
    if (scene3dRef.value?.setVisualizationVisible) {
      scene3dRef.value.setVisualizationVisible(topicName, visible)
    }
  }

  const isPositionOdomTopic = (topicName, messageType = '') => {
    return !!topicName &&
      topicName === settingsSnapshot.value.position.odomTopic &&
      (messageType.includes('Odometry') || !messageType || messageType === 'unknown')
  }

  const ensurePositionOdomSubscription = () => {
    const odomTopic = settingsSnapshot.value.position.odomTopic
    if (odomTopic && scene3dRef.value?.subscribeToRosTopic) {
      scene3dRef.value.subscribeToRosTopic(odomTopic, 'nav_msgs/msg/Odometry')
    }
  }

  const removeDisplayVisualization = (topicName, messageType) => {
    if (isPositionOdomTopic(topicName, messageType)) return
    scene3dRef.value?.removeVisualization?.(topicName)
  }

  const unsubscribeDisplayTopic = (topicName, messageType) => {
    if (isPositionOdomTopic(topicName, messageType)) return
    if (scene3dRef.value?.unsubscribeFromRosTopic) {
      scene3dRef.value.unsubscribeFromRosTopic(topicName)
    } else {
      scene3dRef.value?.removeVisualization?.(topicName)
    }
  }

  const upsertDisplaySnapshot = (display) => {
    const index = displaySnapshot.value.findIndex(item => item.name === display.name)
    const nextDisplay = {
      name: display.name,
      messageType: display.messageType,
      visible: display.visible !== false,
      config: display.config || {}
    }
    if (index >= 0) {
      displaySnapshot.value.splice(index, 1, nextDisplay)
    } else {
      displaySnapshot.value.push(nextDisplay)
    }
  }

  const onDisplayTopicChange = ({ action, display, oldName }) => {
    if (!display?.name) return

    const scene = scene3dRef.value
    if (!scene) {
      systemMessage.warning('3D场景未就绪')
      return
    }

    const topicName = display.name
    const messageType = display.messageType || 'unknown'
    const previousTopicName = oldName || topicName

    switch (action) {
      case 'clear':
        scene.clearPointCloud?.(topicName)
        break
      case 'add':
      case 'show':
        upsertDisplaySnapshot({ ...display, visible: true })
        scene.configureDisplay?.(topicName, display.config || {})
        scene.removeVisualization?.(topicName)
        if (scene.subscribeToRosTopic) {
          scene.subscribeToRosTopic(topicName, messageType)
        }
        setDisplayTopicVisible(topicName, true)
        break
      case 'hide':
        upsertDisplaySnapshot({ ...display, visible: false })
        unsubscribeDisplayTopic(topicName, messageType)
        break
      case 'remove':
        displaySnapshot.value = displaySnapshot.value.filter(item => item.name !== topicName)
        unsubscribeDisplayTopic(topicName, messageType)
        break
      case 'update':
        if (previousTopicName !== topicName) {
          displaySnapshot.value = displaySnapshot.value.filter(item => item.name !== previousTopicName)
        }
        upsertDisplaySnapshot(display)
        scene.configureDisplay?.(topicName, display.config || {})
        // 同一话题的样式更新直接作用到当前对象，避免拖动尺寸时反复退订和重订。
        if (previousTopicName === topicName) {
          setDisplayTopicVisible(topicName, display.visible !== false)
          break
        }
        unsubscribeDisplayTopic(previousTopicName, messageType)
        unsubscribeDisplayTopic(topicName, messageType)
        removeDisplayVisualization(previousTopicName, messageType)
        removeDisplayVisualization(topicName, messageType)
        if (display.visible !== false && scene.subscribeToRosTopic) {
          scene.subscribeToRosTopic(topicName, messageType)
        } else {
          removeDisplayVisualization(topicName, messageType)
        }
        break
      default:
        console.warn('未知话题控制动作:', action, display)
    }
  }

  const onDisplayConfigApply = (displays) => {
    // Match the renderer and ROS registry: a topic has exactly one display.
    const byTopic = new Map()
    for (const display of Array.isArray(displays) ? displays : []) {
      if (!display?.name || !display.messageType) continue
      byTopic.set(display.name, {
        name: display.name,
        messageType: display.messageType,
        visible: display.visible !== false,
        config: display.config || {}
      })
    }
    displaySnapshot.value = [...byTopic.values()]
    topicConfigRef.value?.applyDisplays?.(displaySnapshot.value)
    ensurePositionOdomSubscription()
  }

  const onFixedFrameChange = (frameId) => {
    const nextFrameId = frameId || 'map'
    settingsSnapshot.value.fixedFrame = nextFrameId
    if (scene3dRef.value?.setFixedFrame) {
      scene3dRef.value.setFixedFrame(nextFrameId)
    }
  }

  const onFrameListChange = (frameIds) => {
    availableFrameIds.value = Array.isArray(frameIds) ? frameIds : []
  }

  const onFollowFrameChange = (frameId, focusScene = true) => {
    const nextFrameId = frameId || ''
    settingsSnapshot.value.followFrame = nextFrameId
    scene3dRef.value?.setFollowFrame?.(nextFrameId)
    if (focusScene) nextTick(() => scene3dRef.value?.focusScene?.())
  }

  const onDisplayStatus = ({ topic, error, notice, pointCount, coloring }) => {
    topicConfigRef.value?.setDisplayStatus?.(topic, error || '', notice || '', pointCount, coloring)
  }

  const onConfigFixedFrameChange = (frameId) => {
    const nextFrameId = frameId || 'map'
    topicConfigRef.value?.setFixedFrameSilently?.(nextFrameId)
    onFixedFrameChange(nextFrameId)
  }

  const onConfigFollowFrameChange = (frameId) => {
    const nextFrameId = frameId || ''
    topicConfigRef.value?.setFollowFrameSilently?.(nextFrameId)
    onFollowFrameChange(nextFrameId, false)
  }

  return {
    topicConfigRef, availableFrameIds, displaySnapshot, onOdomTopicChange,
    onDisplayTopicChange, onDisplayConfigApply, onDisplayStatus, onFrameListChange,
    onFixedFrameChange, onFollowFrameChange, onConfigFixedFrameChange, onConfigFollowFrameChange
  }
}
