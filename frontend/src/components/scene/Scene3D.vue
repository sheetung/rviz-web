<template>
  <div
    ref="containerRef"
    class="scene3d-container"
    tabindex="0"
    @pointerdown.capture="focusSceneCanvas"
    @pointerdown="navigationPointer.start"
    @pointermove="onContainerPointerMove"
    @pointerup="navigationPointer.end"
    @pointercancel="navigationPointer.cancel"
    @pointerleave="onContainerPointerLeave"
    @lostpointercapture="navigationPointer.cancel"
  >
    <!-- 加载指示器 -->
    <div v-if="loading" class="loading-overlay">
      <div class="loading-spinner">
        <div class="spinner"></div>
      </div>
      <span>初始化 3D 场景...</span>
    </div>

    <!-- Centered within the open 3D canvas (never collides with OrientationGizmo!) -->
    <div v-if="!loading && activeTool !== 'move'" class="active-tool-banner-wrap">
      <div class="active-tool-banner" :class="`tool-${activeTool}`" role="status">
        <span class="banner-dot" aria-hidden="true"></span>
        <strong>{{ activeToolLabel }}</strong>
        <span class="banner-divider" aria-hidden="true"></span>
        <span v-if="hoverCursor.visible" class="banner-coords">
          X {{ hoverCursor.x.toFixed(2) }} · Y {{ hoverCursor.y.toFixed(2) }}
          <template v-if="hoverCursor.dragging"> · {{ hoverCursor.yawDeg }}°</template>
        </span>
        <small v-else>{{ toolHint }}</small>

        <div v-if="activeTool === '2d_goal'" class="banner-alt-control" @pointerdown.stop>
          <span class="alt-label">高度</span>
          <button type="button" class="alt-btn" aria-label="降低目标高度" @click.stop="stepGoalAltitude(-0.5)">−</button>
          <span class="alt-val">{{ goalAltitude.toFixed(1) }}m</span>
          <button type="button" class="alt-btn" aria-label="提高目标高度" @click.stop="stepGoalAltitude(0.5)">+</button>
        </div>

        <button type="button" class="cancel-navigation" @pointerdown.stop @click.stop="cancelNavigationSelection">取消 (Esc)</button>
      </div>
    </div>

    <!-- Live cursor-following coordinate chip -->
    <div
      v-if="!loading && activeTool !== 'move' && hoverCursor.visible"
      class="cursor-coord-pill"
      :class="{ dragging: hoverCursor.dragging, 'is-pose': activeTool === '2d_pose' }"
      :style="cursorChipStyle"
      aria-hidden="true"
    >
      <span>{{ hoverCursor.x.toFixed(2) }}, {{ hoverCursor.y.toFixed(2) }}</span>
      <span v-if="activeTool === '2d_goal'" class="coord-alt">Z {{ hoverCursor.z.toFixed(1) }}m</span>
      <span v-if="hoverCursor.dragging" class="coord-yaw">∠ {{ hoverCursor.yawDeg }}°</span>
    </div>

    <div class="tool-hint" v-show="!loading && (activeTool === 'move' || followFrameHint)">
      <div v-if="followFrameHint" class="follow-frame-hint" role="status">{{ followFrameHint }}</div>
      <div v-if="activeTool === 'move'" class="hint-content">
        <strong>{{ activeToolLabel }}</strong>
        <small>{{ toolHint }}</small>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import * as THREE from 'three'
import { useRosClient } from '../../composables/useRosClient.js'
import { useConnectionStore } from '../../composables/useConnectionStore.js'
import { systemMessage } from '../../composables/useSystemMessage.js'
import { debugLog } from '../../utils/debug.js'
import { updateCloudColors } from '../../utils/pointCloudMaterial.js'
import { createSceneFrames } from '../../scene/core/frames.js'
import { disposeSceneObject } from '../../scene/core/resources.js'
import { createSceneSubscriptions } from '../../scene/core/subscriptions.js'
import { createViewport } from '../../scene/core/viewport.js'
import { createLaserLayer } from '../../scene/layers/laser.js'
import { createMapLayer } from '../../scene/layers/mapFile.js'
import { createMarkerLayer } from '../../scene/layers/marker.js'
import { createPathLayer, isPathLikeMessageType, isPositionCommandMessage } from '../../scene/layers/path.js'
import { createPointCloudLayer } from '../../scene/layers/pointCloud.js'
import { createRobotLayer } from '../../scene/layers/robot.js'
import { createSceneCapture } from '../../scene/tools/capture.js'
import { createNavigation } from '../../scene/tools/navigation.js'
import { createPosePublisher } from '../../scene/tools/posePublisher.js'

export default {
  name: 'Scene3D',
  emits: ['object-selected', 'camera-moved', 'display-status', 'tool-change', 'recording-change', 'frame-list-change', 'goal-selected', 'goal-altitude-change'],
  setup(props, { emit }) {
    const rosClient = useRosClient()
    const connectionStore = useConnectionStore()
    const containerRef = ref(null)
    const loading = ref(true)
    const followFrameHint = ref('')
    const sceneReady = ref(false)
    let disposed = false
    let initRetry = null
    let animationId = null
    const scene = new THREE.Scene()
    const view = createViewport(scene, containerRef, emit)
    const capture = createSceneCapture(view, emit)
    // 性能监控
    const performanceStats = ref({
      fps: 0,
      objects: 0,
      vertices: 0
    })

    // 可视化对象和ROS订阅管理
    const visualizationObjects = new Map()
    const rosSubscriptions = new Map()
    const displayConfigs = new Map()

    const setDisplayStatus = (topic, error = '', notice = '') => {
      const object = visualizationObjects.get(topic)
      const pointCount = object?.userData.pointCount || 0
      let coloring = null
      if (object?.material?.userData?.cloud) {
        object.userData.status = { error, notice }
        coloring = updateCloudColors(object, displayConfigs.get(topic))
      }
      emit('display-status', { topic, error, notice, pointCount, coloring })
    }

    function removeVisualization(topic) {
      markers.cancelTimers(topic)
      const object = visualizationObjects.get(topic)
      if (!object) return
      navigation.clearSelectionFor(object)
      scene.remove(object)
      visualizationObjects.delete(topic)
      disposeSceneObject(object)
    }

    // Keep Three objects outside Vue reactivity. Layers own only their local
    // state; the registry is the single source of truth for live displays.
    const registry = { scene, visualizationObjects, displayConfigs, removeVisualization, setDisplayStatus }
    const frames = createSceneFrames({
      visualizationObjects, rosSubscriptions, view, emit, followFrameHint, setDisplayStatus,
      updateOdometry: (topic, message) => robot.updateOdometry(topic, message),
      clearPointCloud: topic => clouds.clearPointCloud(topic)
    })
    const robot = createRobotLayer(registry, frames, object => navigation.clearSelectionFor(object))
    const clouds = createPointCloudLayer(registry, frames, rosSubscriptions)
    const markers = createMarkerLayer(registry, frames)
    const paths = createPathLayer(registry)
    const updateLaserScan = createLaserLayer(registry)
    const maps = createMapLayer(registry, view.fitCameraToMap)
    const subscriptions = createSceneSubscriptions({
      rosClient, connectionStore, displayConfigs, rosSubscriptions, updateVisualization, releaseTopic
    })
    const navigation = createNavigation({
      containerRef, view, visualizationObjects, robot, emit, connectionStore,
      publisher: createPosePublisher(rosClient, frames),
      refreshPointClouds: clouds.refreshPointClouds, addDebugInfo,
      checkSubscriptionStatus: subscriptions.checkSubscriptionStatus
    })

    function releaseTopic(topic) {
      clouds.cancelPending(topic)
      frames.forget(topic)
      paths.forget(topic)
      removeVisualization(topic)
    }

    function clearAllVisualizations() {
      clouds.cancelAll()
      frames.clearMessages()
      for (const topic of visualizationObjects.keys()) {
        if (topic !== 'loaded_map') removeVisualization(topic)
      }
      paths.clear()
      robot.resetTrajectory()
      systemMessage.info(`已清除可视化对象，保留了 ${visualizationObjects.has('loaded_map') ? 1 : 0} 个地图`)
    }

    function unsubscribeAllTopics() {
      for (const topic of rosSubscriptions.keys()) subscriptions.unsubscribeFromRosTopic(topic)
      clearAllVisualizations()
    }

    function updateVisualization(topic, messageType, message) {
      try {
        if (messageType.includes('TFMessage')) {
          frames.updateTransforms(topic, message)
          return
        }

        frames.observeMessageFrames(message)
        // Never coalesce deltas or apply a second transform on a TF refresh.
        if (messageType.includes('PointCloud2')) {
          if (displayConfigs.get(topic)?.accumulate) clouds.appendPointCloud(topic, message)
          else clouds.queuePointCloudUpdate(topic, message)
          return
        }
        frames.remember(topic, messageType, message)
        if (isPositionCommandMessage(topic, messageType, message)) {
          paths.updatePositionCommandPath(topic, message, messageType || 'mars_quadrotor_msgs/msg/PositionCommand')
          return
        }

        // The two adapters differ only in the optional /msg/ segment.
        switch (messageType.replace('/msg/', '/')) {
          case 'sensor_msgs/LaserScan':
            updateLaserScan(topic, message)
            break
          case 'visualization_msgs/Marker':
          case 'visualization_msgs/MarkerArray':
            if (message._displaySnapshot) markers.updateMarkerArray(topic, { markers: message._displaySnapshot })
            else if (messageType.endsWith('MarkerArray')) markers.updateMarkerArray(topic, message)
            else markers.updateMarker(topic, message)
            return
          case 'nav_msgs/Path':
            paths.updatePath(topic, message)
            break
          case 'nav_msgs/Odometry':
            robot.updateOdometry(topic, message)
            return
          case 'geometry_msgs/PoseStamped':
            robot.updatePoseStamped(topic, message)
            break
          case 'geometry_msgs/PoseWithCovarianceStamped':
            robot.updatePoseWithCovarianceStamped(topic, message)
            break
          default:
            console.warn('[Scene3D] 不支持的消息类型:', messageType)
            return
        }
        frames.applyFixedFrame(topic, message)
      } catch (error) {
        console.error('[Scene3D] 处理可视化消息时发生错误:', error)
      }
    }

    function setVisualizationVisible(topic, visible) {
      const object = visualizationObjects.get(topic)
      if (object) object.visible = visible
    }

    const configureDisplay = (topic, config = {}) => {
      if (!topic) return

      const previousConfig = displayConfigs.get(topic) || {}
      const nextConfig = {
        ...previousConfig,
        ...(config || {})
      }
      displayConfigs.set(topic, nextConfig)
      if ((previousConfig.accumulate === true) !== (nextConfig.accumulate === true)) {
        clouds.clearPointCloud(topic)
        const subscription = rosSubscriptions.get(topic)
        if (subscription?.messageType.includes('PointCloud2')) {
          subscriptions.unsubscribeFromRosTopic(topic)
          subscriptions.subscribeToRosTopic(topic, subscription.messageType)
        }
        return
      }

      const object = visualizationObjects.get(topic)
      if (!object) return
      const type = object.userData?.messageType || ''
      if (type.includes('PointCloud2')) clouds.configure(topic, object, previousConfig, nextConfig)
      else if (isPathLikeMessageType(type)) paths.configure(object, nextConfig)
      else if (type.includes('Marker')) markers.configure(object, nextConfig)
    }

    function setFixedFrame(frameId) {
      if ((frameId || 'map') !== frames.fixedFrameId) robot.resetTrajectory()
      frames.setFixedFrame(frameId)
    }

    function updateSettings(settings) {
      if (settings.type === 'position') robot.configure(settings)
      if (settings.type === 'scene') view.configure(settings)
    }

    function addDebugInfo() {
      const debugInfo = {
        timestamp: new Date().toISOString(),
        scene: {
          objects: visualizationObjects.size,
          subscriptions: rosSubscriptions.size,
          sceneChildren: scene.children.length,
          camera: view.camera ? {
            position: {
              x: view.camera.position.x.toFixed(2),
              y: view.camera.position.y.toFixed(2),
              z: view.camera.position.z.toFixed(2)
            },
            target: view.controls ? {
              x: view.controls.target.x.toFixed(2),
              y: view.controls.target.y.toFixed(2),
              z: view.controls.target.z.toFixed(2)
            } : null
          } : null
        },
        rosClient: {
          connected: rosClient?.isConnected ?? false,
          subscriptionCount: rosSubscriptions.size
        },
        performance: {
          fps: performanceStats.value.fps,
          objects: performanceStats.value.objects,
          vertices: performanceStats.value.vertices
        }
      }
      debugLog('[Scene3D]', debugInfo)
      return debugInfo
    }

    const onContainerPointerMove = (event) => {
      navigation.navigationPointer.move(event)
      navigation.onPointerHoverMove(event)
    }

    const onContainerPointerLeave = () => {
      navigation.onPointerHoverLeave()
    }

    const stepGoalAltitude = (delta) => {
      const next = Math.max(0, Math.min(30, Number((navigation.goalAltitude.value + delta).toFixed(2))))
      navigation.setGoalAltitude(next)
      emit('goal-altitude-change', next)
    }

    const cursorChipStyle = computed(() => {
      const c = navigation.hoverCursor.value
      const hudRightPx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-right')) || 376
      const canvasW = containerRef.value?.clientWidth || window.innerWidth
      const nearRight = c.screenX > canvasW - hudRightPx - 190
      const x = nearRight ? Math.max(78, Math.round(c.screenX - 18)) : Math.round(c.screenX + 18)
      const y = Math.round(c.screenY + 18)
      return {
        transform: nearRight ? `translate(calc(${x}px - 100%), ${y}px)` : `translate(${x}px, ${y}px)`
      }
    })

    const getPerformanceStats = () => performanceStats.value
    let lastTime = 0
    let frameCount = 0
    let fpsTime = 0
    function animate(currentTime = 0) {
      animationId = requestAnimationFrame(animate)
      const elapsed = lastTime > 0 ? Math.max(0, currentTime - lastTime) : 0
      lastTime = currentTime
      const clampedDt = Math.min(elapsed, 100)
      robot.updateRobotPoseAnimation(clampedDt)
      view.updateCameraTransition(clampedDt)
      view.controls.update()
      navigation.updateSelection(clampedDt)
      view.renderer.render(scene, view.camera)

      frameCount++
      fpsTime += elapsed
      if (fpsTime < 1000) return
      performanceStats.value.fps = Math.round(frameCount * 1000 / fpsTime)
      frameCount = 0
      fpsTime = 0
      let objects = 0
      let vertices = 0
      scene.traverse(object => {
        if (!object.isMesh) return
        objects++
        vertices += object.geometry?.getAttribute('position')?.count || 0
      })
      performanceStats.value.objects = objects
      performanceStats.value.vertices = vertices
    }

    watch([sceneReady, () => connectionStore.isConnected], ([ready, connected]) => {
      if (ready) subscriptions.onConnectionChange(connected)
    })

    async function initialize() {
      if (disposed || !containerRef.value) return
      try {
        if (!await view.initialize() || disposed) return
        robot.createRobotModel()
        window.addEventListener('keydown', navigation.onKeyDown)
        navigation.setNavigationTool('move')
        animate()
        sceneReady.value = true
      } catch (error) {
        console.error('Failed to initialize 3D scene:', error)
      } finally {
        loading.value = false
      }
    }

    onMounted(async () => {
      await nextTick()
      if (disposed || !containerRef.value) return
      if (containerRef.value.clientWidth && containerRef.value.clientHeight) await initialize()
      else initRetry = setTimeout(initialize, 100)
    })

    onUnmounted(() => {
      disposed = true
      clearTimeout(initRetry)
      if (animationId !== null) cancelAnimationFrame(animationId)
      subscriptions.dispose()
      navigation.dispose()
      capture.dispose()
      frames.dispose()
      clouds.dispose()
      markers.dispose()
      maps.dispose()
      paths.clear()
      disposeSceneObject(scene)
      scene.clear()
      visualizationObjects.clear()
      displayConfigs.clear()
      view.dispose()
    })

    return {
      containerRef,
      loading,
      activeTool: navigation.activeTool,
      activeToolLabel: navigation.activeToolLabel,
      toolHint: navigation.toolHint,
      goalAltitude: navigation.goalAltitude,
      hoverCursor: navigation.hoverCursor,
      hasGoalPreview: navigation.hasGoalPreview,
      onContainerPointerMove,
      onContainerPointerLeave,
      cursorChipStyle,
      stepGoalAltitude,
      setGoalAltitude: navigation.setGoalAltitude,
      clearGoalPreview: navigation.clearGoalPreview,
      followFrameHint,
      navigationPointer: navigation.navigationPointer,
      cancelNavigationSelection: navigation.cancelNavigationSelection,
      handleResize: view.onWindowResize,
      // 暴露给父组件的方法
      resetCamera: view.resetCamera,
      setGridVisible: view.setGridVisible,
      setAxesVisible: view.setAxesVisible,
      getCameraState: view.getCameraState,
      getCameraQuaternion: view.getCameraQuaternion,
      flyToAxis: view.flyToAxis,
      applyCameraState: view.applyCameraState,
      captureScreenshot: capture.captureScreenshot,
      startRecording: capture.startRecording,
      stopRecording: capture.stopRecording,
      setBackgroundColor: view.setBackgroundColor,
      updateRenderSettings: view.updateRenderSettings,
      // ROS集成方法
      subscribeToRosTopic: subscriptions.subscribeToRosTopic,
      subscribeToDefaultVisualizationTopics: subscriptions.subscribeToDefaultVisualizationTopics,
      refreshPointClouds: clouds.refreshPointClouds,
      clearPointCloud: clouds.clearPointCloud,
      unsubscribeFromRosTopic: subscriptions.unsubscribeFromRosTopic,
      updateVisualization,
      removeVisualization,
      setVisualizationVisible,
      configureDisplay,
      getPerformanceStats,
      updateSettings,
      setViewPreset: view.setViewPreset,
      setNavigationTool: navigation.setNavigationTool,
      setGoalTopic: navigation.setGoalTopic,
      setPositionOdomTopic: robot.setPositionOdomTopic,
      setRobotModelVisible: robot.setRobotModelVisible,
      focusSelection: navigation.focusSelection,
      previewGoalPoseFromInput: navigation.previewGoalPoseFromInput,
      publishGoalPoseFromInput: navigation.publishGoalPoseFromInput,
      setFixedFrame,
      setFollowFrame: frames.setFollowFrame,
      focusScene: navigation.focusScene,
      focusSceneCanvas: navigation.focusSceneCanvas,
      loadMapFile: maps.loadMapFile,
      loadMapFiles: maps.loadMapFiles,
      fitCameraToPointCloud: view.fitCameraToPointCloud,
      fitCameraToMap: view.fitCameraToMap,
      addDebugInfo,
      checkSubscriptionStatus: subscriptions.checkSubscriptionStatus,
      // 位置信息处理
      updateOdometry: robot.updateOdometry,
      updatePoseStamped: robot.updatePoseStamped,
      updatePoseWithCovarianceStamped: robot.updatePoseWithCovarianceStamped,
      // 清理方法
      clearAllVisualizations,
      unsubscribeAllTopics
    }
  }
}
</script>

<style scoped>
.scene3d-container {
  touch-action: none;
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  background: transparent;
  outline: none;
}

.scene3d-container:focus {
  box-shadow: inset 0 0 0 2px var(--accent-strong-50);
}

.loading-overlay {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 15px;
  color: var(--text-primary);
  font-size: 14px;
  z-index: 1000;
}

.loading-spinner {
  display: flex;
  justify-content: center;
  align-items: center;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid var(--text-inverse-faint);
  border-top: 3px solid var(--accent);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.active-tool-banner-wrap {
  position: absolute;
  top: 62px;
  left: var(--hud-left, 76px);
  right: calc(var(--hud-right, 376px) + 96px);
  z-index: 48;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.active-tool-banner {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 7px 5px 12px;
  border-radius: 999px;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(18px) saturate(155%);
  -webkit-backdrop-filter: blur(18px) saturate(155%);
  border: 1px solid color-mix(in srgb, var(--warning) 48%, transparent);
  box-shadow: var(--shadow-lg), 0 0 0 1px var(--warning-soft);
  color: var(--text-primary);
  font-size: 11.5px;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
}

.active-tool-banner.tool-2d_pose {
  border-color: color-mix(in srgb, var(--info) 48%, transparent);
  box-shadow: var(--shadow-lg), 0 0 0 1px color-mix(in srgb, var(--info) 18%, transparent);
}

.active-tool-banner .banner-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
  box-shadow: 0 0 0 3px var(--warning-soft);
  flex: 0 0 auto;
  animation: beaconPulse 1.4s ease-in-out infinite;
}

.active-tool-banner.tool-2d_pose .banner-dot {
  background: var(--info);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--info) 20%, transparent);
}

@keyframes beaconPulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.25); opacity: 0.72; }
}

.active-tool-banner strong {
  color: var(--warning);
  font-weight: 650;
  flex: 0 0 auto;
}

.active-tool-banner.tool-2d_pose strong {
  color: var(--info);
}

.banner-divider {
  width: 1px;
  height: 14px;
  background: var(--border);
  flex: 0 0 auto;
}

.banner-coords {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  color: var(--text-primary);
  flex: 0 0 auto;
}

.active-tool-banner small {
  color: var(--text-secondary);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.banner-alt-control {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 4px 2px 7px;
  border-radius: 999px;
  background: var(--bg-input);
  border: 1px solid var(--border);
  flex: 0 0 auto;
}

.alt-label {
  font-size: 10.5px;
  color: var(--text-muted);
  margin-right: 2px;
}

.alt-btn {
  width: 19px;
  height: 19px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--bg-elevated);
  color: var(--text-primary);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}

.alt-btn:hover {
  background: var(--warning-soft);
  color: var(--warning);
}

.alt-val {
  min-width: 34px;
  text-align: center;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-primary);
}

.cursor-coord-pill {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 46;
  pointer-events: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(12px);
  border: 1px solid color-mix(in srgb, var(--warning) 48%, transparent);
  box-shadow: var(--shadow-md);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.cursor-coord-pill.is-pose {
  border-color: color-mix(in srgb, var(--info) 48%, transparent);
}

.cursor-coord-pill.dragging {
  box-shadow: var(--shadow-lg), 0 0 0 1px var(--warning-soft);
}

.coord-alt {
  color: var(--warning);
  font-weight: 600;
}

.coord-yaw {
  color: var(--accent);
  font-weight: 650;
}

.tool-hint {
  position: absolute;
  bottom: var(--viewport-bottom, 12px);
  right: var(--hud-right, 376px);
  z-index: 35;
  opacity: 0.84;
  transition: opacity 0.2s ease, bottom 0.18s ease;
  max-width: min(420px, calc(100% - 100px));
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.tool-hint:hover {
  opacity: 1;
}

.hint-content {
  background: var(--surface-glass);
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  color: var(--text-secondary);
  padding: 5px 11px;
  border-radius: 999px;
  font-family: var(--font-sans);
  font-size: 11px;
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}

@media (max-width: 1220px) {
  .tool-hint {
    display: none;
  }
  .active-tool-banner small {
    display: none;
  }
}

.follow-frame-hint {
  padding: 4px 10px;
  color: var(--text-primary);
  background: var(--surface-glass);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: 11px;
  overflow-wrap: anywhere;
  width: fit-content;
}

.hint-content strong {
  color: var(--accent);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.cancel-navigation {
  pointer-events: auto;
  height: 26px;
  padding: 0 11px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: var(--bg-elevated);
  color: var(--text-primary);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.cancel-navigation:hover {
  border-color: var(--danger);
  color: var(--danger);
  background: var(--danger-soft);
}

@media (pointer: coarse) {
  .hint-content { font-size: 12px; }
  .cancel-navigation { min-height: 34px; }
}
</style>
