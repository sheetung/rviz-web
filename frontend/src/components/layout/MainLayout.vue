<template>
  <div class="main-layout">
    <div class="main-content" :class="{ 'sidebar-collapsed': sidebarCollapsed, 'tools-expanded': showMoreTools }" :style="{ '--tablet-sidebar-width': `${tabletSidebarWidth}px`, '--drawer-height': drawerHeight === null ? 'min(40%, 420px)' : `${drawerHeight}px`, gridTemplateColumns: sidebarCollapsed ? 'minmax(0, 1fr) 16px' : `minmax(0, ${sceneWidth}fr) 16px minmax(320px, ${100 - sceneWidth}fr)` }">
      <section class="scene-section">
        <div class="scene-panel">
          <div class="scene-header">
            <h3>点云视图</h3>
            <div class="scene-controls">
              <div class="tool-group">
                <el-button size="small" :type="activeSceneTool === 'move' ? 'primary' : 'default'" title="移动相机 (M)" @click="activateSceneTool('move')" class="tool-btn">
                  <el-icon :size="14"><VideoCamera /></el-icon>
                  <span class="tool-label">移动</span><kbd>M</kbd>
                </el-button>
                <el-button size="small" :type="activeSceneTool === '2d_goal' ? 'primary' : 'default'" title="2D 目标 (G)" :disabled="readOnlyBackend" @click="activateSceneTool('2d_goal')" class="tool-btn">
                  <el-icon :size="14"><Flag /></el-icon>
                  <span class="tool-label">目标</span><kbd>G</kbd>
                </el-button>
                <el-button size="small" :type="activeSceneTool === '2d_pose' ? 'primary' : 'default'" title="2D 初始位姿" :disabled="readOnlyBackend" @click="activateSceneTool('2d_pose')" class="tool-btn">
                  <el-icon :size="14"><Location /></el-icon>
                  <span class="tool-label">位姿</span>
                </el-button>
              </div>
              <span class="tool-separator"></span>
              <div class="tool-group view-tool-group">
                <el-button size="small" title="刷新点云 (R)" @click="refreshPointClouds" class="tool-btn joined-tool-first">
                  <el-icon :size="14"><Refresh /></el-icon>
                  <kbd>R</kbd>
                </el-button>
                <el-button size="small" @click="toggleGrid" :type="sceneShowGrid ? 'primary' : 'default'" class="tool-btn joined-tool-middle" title="切换网格">
                  <el-icon :size="14"><Grid /></el-icon>
                </el-button>
                <el-button size="small" @click="toggleAxes" :type="sceneShowAxes ? 'primary' : 'default'" class="tool-btn joined-tool-middle" title="切换坐标轴">
                  <el-icon :size="14"><Connection /></el-icon>
                </el-button>
                <el-dropdown trigger="click" @command="setSceneViewPreset">
                  <el-button size="small" class="tool-btn joined-tool-last" title="视角预设">
                    <el-icon :size="14"><View /></el-icon>
                    <el-icon class="dropdown-caret"><ArrowDown /></el-icon>
                  </el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="top">俯视图</el-dropdown-item>
                      <el-dropdown-item command="side">侧视图</el-dropdown-item>
                      <el-dropdown-item command="iso">等距图</el-dropdown-item>
                      <el-dropdown-item command="configured" divided>恢复配置视角</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
                <el-button size="small" class="tool-btn" title="重置相机：停止跟随、回到原点等距视角、显示网格与坐标轴" @click="resetSceneCamera">
                  <el-icon :size="14"><RefreshLeft /></el-icon>
                </el-button>
              </div>
              <el-button class="more-tools-control more-tools-btn" :class="{ 'is-open': showMoreTools }" title="更多工具" aria-label="更多工具" :aria-expanded="showMoreTools" aria-controls="extra-scene-tools" @click="showMoreTools = !showMoreTools">
                <el-icon :size="16"><MoreFilled /></el-icon>
              </el-button>
              <div id="extra-scene-tools" class="extra-scene-tools">
                <span class="tool-separator"></span>
                <div class="tool-group">
                  <el-button-group>
                    <el-button size="small" class="tool-btn" title="截图并下载" @click="captureSceneScreenshot">
                      <el-icon :size="14"><Camera /></el-icon>
                    </el-button>
                    <el-button
                      size="small"
                      class="tool-btn"
                      :class="{ 'recording-active': isSceneRecording }"
                      :type="isSceneRecording ? 'danger' : 'default'"
                      :title="isSceneRecording ? '结束录像并下载' : '开始录像'"
                      @click="toggleSceneRecording"
                    >
                      <el-icon :size="14">
                        <VideoPause v-if="isSceneRecording" />
                        <VideoCamera v-else />
                      </el-icon>
                    </el-button>
                  </el-button-group>
                </div>
                <span class="tool-separator"></span>
                <div class="tool-group">
                  <el-popover
                    v-model:visible="showRtspConnection"
                    placement="bottom-end"
                    :width="340"
                    :hide-after="0"
                    trigger="click"
                    popper-class="rtsp-connection-popper"
                  >
                    <template #reference>
                      <el-button
                        size="small"
                        :type="showRtspVideo ? 'primary' : 'default'"
                        :loading="rtspConnecting"
                        class="tool-btn"
                        title="RTSP 视频连接"
                      >
                        <el-icon :size="14"><Monitor /></el-icon>
                        <el-icon class="dropdown-caret" :class="{ open: showRtspConnection }"><ArrowDown /></el-icon>
                      </el-button>
                    </template>

                    <div class="rtsp-connection-panel">
                      <div class="rtsp-connection-header">
                        <div>
                          <strong>RTSP 视频连接</strong>
                          <small>{{ rtspReady ? '视频流已连接' : showRtspVideo ? '正在连接视频流' : '输入网络流地址后连接' }}</small>
                        </div>
                        <span class="rtsp-status-dot" :class="{ connected: rtspReady, connecting: rtspConnecting || (showRtspVideo && !rtspReady) }"></span>
                      </div>

                      <label for="rtsp-toolbar-source">网络流地址</label>
                      <el-input
                        id="rtsp-toolbar-source"
                        v-model="rtspInputUrl"
                        size="small"
                        placeholder="rtsp://127.0.0.1:8554/1"
                        clearable
                        @keyup.enter="connectRtspVideo()"
                      />
                      <small class="rtsp-config-note">连接成功后，地址和视频窗口布局会随工作区保存。</small>

                      <div class="rtsp-connection-actions">
                        <el-button
                          size="small"
                          type="primary"
                          :loading="rtspConnecting"
                          @click="connectRtspVideo()"
                        >
                          {{ showRtspVideo ? '切换视频流' : '连接' }}
                        </el-button>
                        <el-button
                          v-if="showRtspVideo"
                          size="small"
                          type="danger"
                          plain
                          @click="disconnectRtspVideo()"
                        >
                          关闭视频
                        </el-button>
                      </div>
                    </div>
                  </el-popover>
                  <el-button size="small" :type="showChartDock ? 'primary' : 'default'" @click="toggleChartDock" class="tool-btn" title="数据图表">
                    <el-icon :size="14"><DataAnalysis /></el-icon>
                  </el-button>
                </div>
              </div>
            </div>
          </div>
          <div class="scene-content">
            <Scene3D
              ref="scene3dRef"
              @camera-moved="onCameraMoved"
              @display-status="onDisplayStatus"
              @tool-change="onSceneToolChange"
              @recording-change="isSceneRecording = $event"
              @frame-list-change="onFrameListChange"
            />
            <RtspVideoOverlay
              v-if="showRtspVideo && rtspStreamUrl"
              :key="rtspSessionId"
              ref="rtspVideoRef"
              :stream-url="rtspStreamUrl"
              :layout-config="settingsSnapshot.video.layout"
              @layout-change="onRtspLayoutChange"
              @edit="openRtspConnection"
              @reconnect="connectRtspVideo(rtspRuntimeSourceUrl)"
              @ready="rtspReady = true"
              @reconnecting="rtspReady = false"
              @stream-error="handleRtspStreamError"
              @close="disconnectRtspVideo()"
            />
          </div>
        </div>

          <button
            type="button"
            class="chart-dock-resize-handle"
            :class="{ 'chart-dock-collapsed': !showChartDock }"
            :title="showChartDock ? '点击收起数据图表，拖动调整高度' : '展开数据图表'"
            :aria-label="showChartDock ? '收起数据图表' : '展开数据图表'"
            :aria-expanded="showChartDock"
            aria-controls="chart-dock-content"
            @pointerdown="startChartDockResize"
            @pointermove="handleChartDockMove"
            @pointerup="stopChartDockResize"
            @pointercancel="cancelChartDockResize"
            @lostpointercapture="cancelChartDockResize"
            @click="onChartDockClick"
          >
            <span class="splitter-grip" aria-hidden="true">
              <svg class="splitter-chevron" viewBox="0 0 16 16" focusable="false">
                <path :d="showChartDock ? 'M4 6 L8 10 L12 6' : 'M4 10 L8 6 L12 10'" />
              </svg>
            </span>
          </button>
          <div v-show="showChartDock" id="chart-dock-content" class="chart-dock-panel">
          <WorkbenchPanel
            id="chart"
            title="数据图表"
            panel-class="chart-dock-panel"
            :style="getChartDockStyle()"
          >
            <ChartPanel :compact="true" :active="showChartDock" />
          </WorkbenchPanel>
          </div>
      </section>

      <button
        type="button"
        class="resize-handle"
        :title="sidebarCollapsed ? '展开功能栏' : '点击收起功能栏，拖动调整大小'"
        :aria-label="sidebarCollapsed ? '展开功能栏' : '收起功能栏'"
        :aria-expanded="!sidebarCollapsed"
        aria-controls="workbench-sidebar"
        @pointerdown="startSplitterResize"
        @pointermove="handleSplitterMove"
        @pointerup="stopSplitterResize"
        @pointercancel="cancelSplitterResize"
        @lostpointercapture="cancelSplitterResize"
        @click="onSplitterClick"
      >
        <span class="resize-line splitter-grip" aria-hidden="true">
          <svg class="splitter-chevron" viewBox="0 0 16 16" focusable="false">
            <path :d="sidebarCollapsed ? 'M10 4 L6 8 L10 12' : 'M6 4 L10 8 L6 12'" />
          </svg>
        </span>
      </button>

      <aside v-show="!sidebarCollapsed" id="workbench-sidebar" class="side-section">
        <nav class="panel-navigation" aria-label="功能面板">
          <button v-for="tab in panelTabs" :key="tab.id" type="button" :aria-pressed="activePanel === tab.id" @click="selectPanel(tab.id)">{{ tab.label }}</button>
        </nav>
        <div class="side-panels-container" :class="`active-panel-${activePanel}`">
          <div class="pose-goal-row">
          <div class="pose-goal-cell">
          <WorkbenchPanel
            id="gps"
            title="位姿信息"
            panel-class="gps-mini-panel"
            :style="getSidePanelStyle('gps')"
          >
            <PosePanel
              :current-odom-topic="settingsSnapshot.position.odomTopic"
            />
          </WorkbenchPanel>
          </div>
          <div class="pose-goal-cell">
          <WorkbenchPanel
            id="goal"
            title="期望目标"
            panel-class="goal-mini-panel"
            :style="getSidePanelStyle('goal')"
          >
            <ExpectedGoalPanel
              :read-only="readOnlyBackend"
              :publishing="connectionStore.publishingTopics.includes(settingsSnapshot.goal.topic)"
              :goal="settingsSnapshot.goal"
              :fixed-frame="settingsSnapshot.fixedFrame"
              @goal-update="onGoalUpdate"
              @goal-preview="onGoalPreview"
              @goal-publish="onGoalPublish"
            />
          </WorkbenchPanel>
          </div>
          </div>
          <div
            class="side-panel-resize-handle"
            title="调整位姿信息与期望目标高度"
            @mousedown="startSidePanelResize($event, 'poseGoal')"
            @touchstart="startSidePanelResize($event, 'poseGoal')"
          >
            <span></span>
          </div>

          <WorkbenchPanel
            id="topics"
            title="Displays"
            panel-class="topic-config-mini-panel"
            :style="getSidePanelStyle('topics')"
          >
            <TopicConfigPanel
              ref="topicConfigRef"
              :displays="displaySnapshot"
              :frame-ids="availableFrameIds"
              :position-settings="settingsSnapshot.position"
              @display-topic-change="onDisplayTopicChange"
              @fixed-frame-change="onFixedFrameChange"
              @follow-frame-change="onFollowFrameChange"
              @odom-topic-change="onOdomTopicChange"
              @position-settings-change="onPositionSettingsChange"
            />
          </WorkbenchPanel>
          <div
            class="side-panel-resize-handle"
            @mousedown="startSidePanelResize($event, 'topics')"
            @touchstart="startSidePanelResize($event, 'topics')"
          >
            <span></span>
          </div>

          <WorkbenchPanel
            id="settings"
            title="设置"
            panel-class="settings-mini-panel"
            :style="getSidePanelStyle('settings')"
            collapsible
            :collapsed="settingsCollapsed"
            @update:collapsed="setPanelCollapsed('settings', $event)"
          >
            <AsyncSettingsPanel
              :settings-snapshot="settingsSnapshot"
              :display-snapshot="displaySnapshot"
              @odom-topic-change="onOdomTopicChange"
              @settings-update="onSettingsUpdate"
              @capture-scene-state="captureSceneState"
              @config-saved="onConfigSaved"
              @display-config-apply="onDisplayConfigApply"
              @fixed-frame-change="onConfigFixedFrameChange"
              @follow-frame-change="onConfigFollowFrameChange"
            />
          </WorkbenchPanel>
        </div>
      </aside>
    </div>
  </div>
</template>

<script>
import { ref, computed, nextTick, defineAsyncComponent } from 'vue'
import {
  MoreFilled, ArrowDown, Refresh, RefreshLeft, View, VideoCamera, VideoPause, Camera, Flag, Location, DataAnalysis, Grid, Connection, Monitor
} from '@element-plus/icons-vue'

// 引入面板组件
import Scene3D from '../scene/Scene3D.vue'
import RtspVideoOverlay from '../scene/RtspVideoOverlay.vue'
import PosePanel from '../panels/PosePanel.vue'
import TopicConfigPanel from '../scene/TopicConfigPanel.vue'
import WorkbenchPanel from './WorkbenchPanel.vue'
import ChartPanel from '../panels/ChartPanel.vue'
const AsyncSettingsPanel = defineAsyncComponent(() => import('../panels/SettingsPanel.vue'))
import ExpectedGoalPanel from '../panels/ExpectedGoalPanel.vue'
import { getThemeColor } from '../../utils/theme'
import { useRtspSession } from '../../composables/useRtspSession.js'
import { useDisplaySync } from '../../composables/useDisplaySync.js'
import { systemMessage } from '../../composables/useSystemMessage'
import { cloneCameraState } from '../../utils/cameraState'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { DEFAULT_SIDE_PANEL_HEIGHTS, useWorkbenchLayout } from '../../composables/useWorkbenchLayout.js'

export default {
  name: 'MainLayout',
  components: {
    MoreFilled,
    ArrowDown,
    Refresh,
    RefreshLeft,
    View,
    VideoCamera,
    VideoPause,
    Camera,
    Flag,
    Location,
    DataAnalysis,
    Grid,
    Connection,
    Monitor,
    Scene3D,
    RtspVideoOverlay,
    PosePanel,
    TopicConfigPanel,
    WorkbenchPanel,
    ChartPanel,
    AsyncSettingsPanel,
    ExpectedGoalPanel
  },
  setup() {
    const connectionStore = useConnectionStore()
    const readOnlyBackend = computed(() => connectionStore.capabilities?.read_only !== false)
    const scene3dRef = ref(null)
    const activeSceneTool = ref('move')
    const showMoreTools = ref(false)
    const activePanel = ref('topics')
    const panelTabs = [{ id: 'topics', label: '显示' }, { id: 'poseGoal', label: '位姿 / 目标' }, { id: 'settings', label: '设置' }]
    const selectPanel = (id) => {
      activePanel.value = id
      if (id === 'settings') layout.settingsCollapsed.value = false
    }
    const isSceneRecording = ref(false)
    let configuredCameraState = null
    let configuredViewPreset = 'iso'

    const sceneShowGrid = ref(true)
    const sceneShowAxes = ref(true)
    const settingsSnapshot = ref({
      fixedFrame: 'map',
      followFrame: '',
      scene: {
        showGrid: true,
        showAxes: true,
        viewPreset: 'iso',
        camera: null
      },
      layout: {
        sceneWidth: 68,
        panelHeights: { ...DEFAULT_SIDE_PANEL_HEIGHTS },
        collapsedPanels: {
          settings: true,
          chart: true
        }
      },
      appearance: {
        theme: 'dark'
      },
      video: {
        sourceUrl: '',
        visible: false,
        layout: {
          x: null,
          y: null,
          width: 360,
          height: 240
        }
      },
      goal: {
        topic: '',
        x: 0,
        y: 0,
        z: 0
      },
      position: {
        odomTopic: '',
        showRobotModel: false,
        showTrajectory: true,
        trajectoryLength: 100
      }
    })

    const layout = useWorkbenchLayout(settingsSnapshot, scene3dRef)
    const video = useRtspSession(settingsSnapshot)
    const displays = useDisplaySync(settingsSnapshot, scene3dRef)

    const normalizeTheme = (theme) => theme === 'light' ? 'light' : 'dark'

    const applyTheme = (theme) => {
      const nextTheme = normalizeTheme(theme)
      settingsSnapshot.value.appearance.theme = nextTheme
      document.documentElement.dataset.theme = nextTheme
      nextTick(() => {
        scene3dRef.value?.updateSettings?.({
          type: 'scene',
          backgroundColor: getThemeColor('--scene-background')
        })
      })
    }

    // 3D场景控制方法
    
    const rememberConfiguredView = (sceneConfig = {}) => {
      configuredCameraState = cloneCameraState(sceneConfig.camera)
      configuredViewPreset = ['top', 'side', 'iso'].includes(sceneConfig.viewPreset)
        ? sceneConfig.viewPreset
        : 'iso'
    }

    const resetViewFromConfig = () => {
      const cameraState = cloneCameraState(configuredCameraState)
      if (cameraState && scene3dRef.value?.applyCameraState) {
        scene3dRef.value.applyCameraState(cameraState)
        settingsSnapshot.value.scene.camera = cloneCameraState(cameraState)
        settingsSnapshot.value.scene.viewPreset = configuredViewPreset
        systemMessage.info('已恢复配置文件中的相机视角')
        return
      }

      settingsSnapshot.value.scene.camera = null
      settingsSnapshot.value.scene.viewPreset = configuredViewPreset
      scene3dRef.value?.setViewPreset?.(configuredViewPreset)
      systemMessage.info(`配置未保存相机位置，已恢复${configuredViewPreset}预设`)
    }

    const refreshPointClouds = () => {
      scene3dRef.value?.refreshPointClouds?.()
    }

    const captureSceneScreenshot = () => {
      scene3dRef.value?.captureScreenshot?.()
    }

    const toggleSceneRecording = () => {
      if (isSceneRecording.value) {
        scene3dRef.value?.stopRecording?.()
      } else {
        scene3dRef.value?.startRecording?.()
      }
    }

    const activateSceneTool = (tool) => {
      scene3dRef.value?.setGoalTopic?.(settingsSnapshot.value.goal.topic)
      scene3dRef.value?.setNavigationTool?.(tool)
    }

    const onSceneToolChange = (tool) => {
      activeSceneTool.value = tool || 'move'
    }

    const onCameraMoved = (cameraState) => {
      if (cameraState) {
        settingsSnapshot.value.scene.camera = cameraState
      }
    }

    const toggleGrid = () => {
      sceneShowGrid.value = !sceneShowGrid.value
      settingsSnapshot.value.scene.showGrid = sceneShowGrid.value
      if (scene3dRef.value?.setGridVisible) {
        scene3dRef.value.setGridVisible(sceneShowGrid.value)
      }
    }
    
    const toggleAxes = () => {
      sceneShowAxes.value = !sceneShowAxes.value
      settingsSnapshot.value.scene.showAxes = sceneShowAxes.value
      if (scene3dRef.value?.setAxesVisible) {
        scene3dRef.value.setAxesVisible(sceneShowAxes.value)
      }
    }

    const resetSceneCamera = () => {
      const scene = scene3dRef.value
      if (!scene) return
      displays.topicConfigRef.value?.setFollowFrameSilently?.('')
      displays.onFollowFrameChange('')
      scene.setNavigationTool?.('move')
      scene.resetCamera?.()
      sceneShowGrid.value = true
      sceneShowAxes.value = true
      scene.setGridVisible?.(true)
      scene.setAxesVisible?.(true)
      Object.assign(settingsSnapshot.value.scene, {
        showGrid: true, showAxes: true, viewPreset: 'iso', camera: scene.getCameraState?.() || null
      })
      systemMessage.info('相机已重置并停止跟随；原配置文件未修改，需要保留时请保存配置')
    }

    const setSceneViewPreset = (preset) => {
      if (preset === 'configured') {
        resetViewFromConfig()
        return
      }
      settingsSnapshot.value.scene.viewPreset = preset
      settingsSnapshot.value.scene.camera = null
      if (scene3dRef.value?.setViewPreset) {
        scene3dRef.value.setViewPreset(preset)
      }
    }
    
    const setExpectedTargetTool = (tool) => {
      if (tool === '3d_goal') {
        systemMessage.info('3D期望功能稍后开放')
        return
      }

      if (scene3dRef.value?.setNavigationTool) {
        scene3dRef.value.setNavigationTool(tool)
        systemMessage.info('左键按下选择目标点，移动鼠标设置方向，松开发送；按 X 取消')
      } else {
        systemMessage.warning('3D场景未就绪')
      }
    }
    
    const onPositionSettingsChange = (settings) => {
      onSettingsUpdate({
        type: 'position',
        ...settings
      })
    }

    const onSettingsUpdate = (settings) => {
      let sceneSettings = settings
      if (settings.type === 'position') {
        if (settings.showTrajectory !== undefined) {
          settingsSnapshot.value.position.showTrajectory = settings.showTrajectory
        }
        if (settings.trajectoryLength !== undefined) {
          settingsSnapshot.value.position.trajectoryLength = settings.trajectoryLength
        }
        if (settings.showRobotModel !== undefined) {
          const showRobotModel = settings.showRobotModel === true &&
            Boolean(settingsSnapshot.value.position.odomTopic)
          settingsSnapshot.value.position.showRobotModel = showRobotModel
          sceneSettings = { ...settings, showRobotModel }
        }
      } else if (settings.type === 'scene') {
        if (settings.source === 'config') {
          rememberConfiguredView(settings)
        }
        if (settings.showGrid !== undefined) {
          sceneShowGrid.value = settings.showGrid
          settingsSnapshot.value.scene.showGrid = settings.showGrid
        }
        if (settings.showAxes !== undefined) {
          sceneShowAxes.value = settings.showAxes
          settingsSnapshot.value.scene.showAxes = settings.showAxes
        }
        if (settings.viewPreset) {
          settingsSnapshot.value.scene.viewPreset = settings.viewPreset
        }
        if (Object.prototype.hasOwnProperty.call(settings, 'camera')) {
          settingsSnapshot.value.scene.camera = settings.camera
        }
      } else if (settings.type === 'appearance') {
        applyTheme(settings.theme)
      } else if (settings.type === 'video') {
        video.restoreVideo(settings.video || settings)
      } else if (settings.type === 'layout') {
        layout.restoreLayout(settings)
      } else if (settings.type === 'goal') {
        onGoalUpdate(settings.goal || settings)
      }
      if (scene3dRef.value && scene3dRef.value.updateSettings) {
        scene3dRef.value.updateSettings(sceneSettings)
      }
    }

    const onConfigSaved = (config) => {
      rememberConfiguredView(config?.scene)
    }

    const normalizeGoal = (goal) => ({
      topic: typeof goal?.topic === 'string' ? goal.topic.trim() : '',
      x: Number(goal?.x) || 0,
      y: Number(goal?.y) || 0,
      z: Number(goal?.z) || 0
    })

    const onGoalUpdate = (goal) => {
      const nextGoal = normalizeGoal(goal)
      settingsSnapshot.value.goal = nextGoal
      scene3dRef.value?.setGoalTopic?.(nextGoal.topic)
    }

    const onGoalPreview = (goal) => {
      const nextGoal = normalizeGoal(goal)
      settingsSnapshot.value.goal = nextGoal
      scene3dRef.value?.previewGoalPoseFromInput?.(nextGoal)
    }

    const onGoalPublish = async (goal) => {
      const nextGoal = normalizeGoal(goal)
      settingsSnapshot.value.goal = nextGoal
      const publishGoal = scene3dRef.value?.publishGoalPoseFromInput
      if (!publishGoal) {
        systemMessage.warning('3D场景未就绪')
        return
      }
      await publishGoal(nextGoal, nextGoal.topic)
    }

    const captureSceneState = () => {
      const camera = scene3dRef.value?.getCameraState?.()
      if (camera) {
        settingsSnapshot.value.scene.camera = camera
      }
      layout.captureLayout()
      video.captureVideo()
    }

    return {
      connectionStore,
      readOnlyBackend,
      scene3dRef,
      showMoreTools,
      activePanel,
      panelTabs,
      selectPanel,
      ...layout,
      ...video,
      ...displays,
      activeSceneTool,
      isSceneRecording,
      settingsSnapshot,
      refreshPointClouds,
      captureSceneScreenshot,
      toggleSceneRecording,
      activateSceneTool,
      onSceneToolChange,
      toggleGrid,
      toggleAxes,
      setSceneViewPreset,
      resetSceneCamera,
      setExpectedTargetTool,
      sceneShowGrid,
      sceneShowAxes,
      onPositionSettingsChange,
      onSettingsUpdate,
      onConfigSaved,
      onGoalUpdate,
      onGoalPreview,
      onGoalPublish,
      onCameraMoved,
      captureSceneState
    }
  }
}
</script>

<style scoped>
.main-layout {
  height: 100%;
  min-height: 0;
  background: var(--bg-app);
}

.main-content {
  height: 100%;
  min-height: 0;
  display: grid;
  gap: 0;
  padding: 8px;
  min-width: 0;
}

.scene-section {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.scene-panel {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  background: var(--scene-background);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
}

.chart-dock-panel {
  flex: 0 0 auto;
  min-width: 0;
}

.chart-dock-resize-handle {
  flex: 0 0 18px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: row-resize;
  user-select: none;
  touch-action: none;
}

/* Both dividers share the same grip; only the orientation changes. */
.splitter-grip {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--grip-width, 8px);
  height: var(--grip-height, 44px);
  line-height: 1;
  overflow: hidden;
  border-radius: 999px;
  background: var(--neutral-10);
  color: var(--text-muted);
  transition: background-color 0.16s ease, color 0.16s ease, transform 0.16s ease;
}

.chart-dock-resize-handle {
  --grip-width: 44px;
  --grip-height: 8px;
}

.resize-handle:is(:hover, :active, :focus-visible) .splitter-grip,
.chart-dock-resize-handle:is(:hover, :active, :focus-visible) .splitter-grip {
  background: var(--accent-soft);
  color: var(--accent);
}

.chart-dock-resize-handle.chart-dock-collapsed {
  cursor: pointer;
}

.chart-dock-resize-handle:focus-visible {
  outline: 2px solid var(--handle-hover);
  outline-offset: -2px;
}

.scene-header {
  min-height: 40px;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
    gap: 8px;
    padding: 0 8px 0 10px;
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.scene-controls {
  display: flex;
  align-items: center;
    gap: 6px;
  padding: 3px 0;
}

.scene-content {
  flex: 1;
  min-height: 0;
  position: relative;
}

.resize-handle {
  width: 16px;
  min-width: 16px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: col-resize;
  user-select: none;
  touch-action: none;
}

.splitter-chevron {
  display: block;
  width: 10px;
  height: 10px;
  flex: 0 0 10px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.resize-handle:focus-visible {
  outline: 2px solid var(--handle-hover);
  outline-offset: -2px;
}

.sidebar-collapsed .resize-handle {
  cursor: pointer;
}

.side-section {
  height: 100%;
  overflow: hidden;
  container-type: inline-size;
  container-name: sidebar;
}

.pose-goal-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  gap: 8px;
  flex: 0 0 auto;
  min-width: 0;
}

.pose-goal-cell {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

@container sidebar (max-width: 519px) {
  .pose-goal-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
}

.side-panels-container {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
  overflow-y: auto;
  padding-right: 2px;
}

.gps-mini-panel,
.topic-config-mini-panel,
.goal-mini-panel,
.settings-mini-panel,
.chart-mini-panel {
  flex: 0 0 auto;
  min-width: 0;
}

.side-panel-resize-handle {
    flex: 0 0 8px;
  align-items: center;
  justify-content: center;
  cursor: row-resize;
  user-select: none;
  touch-action: none;
}

.side-panel-resize-handle span {
  width: 56px;
  height: 4px;
  border-radius: 999px;
  background: var(--handle);
  transition: width 0.16s ease, background-color 0.16s ease;
}

.side-panel-resize-handle:hover span,
.side-panel-resize-handle:active span {
  width: 88px;
  background: var(--handle-hover);
}

.side-panels-container::-webkit-scrollbar,
:deep(.workbench-panel-content::-webkit-scrollbar) {
  width: 8px;
  height: 8px;
}

.side-panels-container::-webkit-scrollbar-track,
:deep(.workbench-panel-content::-webkit-scrollbar-track) {
  background: var(--bg-elevated);
}

.side-panels-container::-webkit-scrollbar-thumb,
:deep(.workbench-panel-content::-webkit-scrollbar-thumb) {
  background: var(--scrollbar-thumb);
  border-radius: 999px;
}

:deep(.el-button) {
  border-color: var(--border-strong);
}

/* ---- toolbar ---- */

.tool-group {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
}

.view-tool-group {
  gap: 0;
}

.view-tool-group :deep(.joined-tool-middle),
.view-tool-group :deep(.joined-tool-last) {
  margin-left: -1px;
  border-radius: 0;
}

.view-tool-group :deep(.joined-tool-first) {
  border-radius: var(--radius-sm) 0 0 var(--radius-sm);
}

.view-tool-group :deep(.joined-tool-last) {
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}

.view-tool-group :deep(.el-button:hover),
.view-tool-group :deep(.el-button:focus-visible),
.view-tool-group :deep(.el-button:active) {
  position: relative;
  z-index: 1;
}

.tool-separator {
  flex: 0 0 auto;
  width: 1px;
  height: 20px;
  background: var(--border);
  margin: 0 4px;
  border-radius: 1px;
}

.tool-btn kbd {
  font-size: 9px;
  font-family: inherit;
  padding: 0 3px;
  margin-left: 2px;
  border-radius: 3px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-muted);
  line-height: 1.5;
  opacity: 0.7;
}

.dropdown-caret {
  margin-left: 1px !important;
  font-size: 10px;
  transition: transform 0.16s ease;
}

.dropdown-caret.open {
  transform: rotate(180deg);
}

:global(.rtsp-connection-popper.el-popover) {
  padding: 14px;
  background: var(--bg-panel) !important;
  border-color: var(--border-strong) !important;
  box-shadow: var(--shadow-lg) !important;
}

.rtsp-connection-panel {
  display: grid;
  gap: 9px;
}

.rtsp-connection-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-muted);
}

.rtsp-connection-header > div {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.rtsp-connection-header strong {
  color: var(--text-primary);
  font-size: 13px;
}

.rtsp-connection-header small,
.rtsp-config-note,
.rtsp-connection-panel label {
  color: var(--text-muted);
  font-size: 10px;
}

.rtsp-status-dot {
  width: 8px;
  height: 8px;
  flex: 0 0 auto;
  margin-top: 4px;
  border-radius: 50%;
  background: var(--text-muted);
}

.rtsp-status-dot.connected {
  background: var(--success);
  box-shadow: 0 0 0 3px var(--success-soft);
}

.rtsp-status-dot.connecting {
  background: var(--warning);
  box-shadow: 0 0 0 3px var(--warning-soft);
}

.rtsp-config-note {
  line-height: 1.45;
}

.rtsp-connection-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 2px;
}

:deep(.recording-active),
:deep(.recording-active:hover),
:deep(.recording-active:focus) {
  color: #fff !important;
  background: var(--danger) !important;
  border-color: var(--danger) !important;
  box-shadow: 0 0 0 2px var(--danger-soft);
}


/* Floating glass toolbar over full-bleed 3D viewport */
.extra-scene-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

.scene-section {
  min-width: 0;
}

.scene-header {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  z-index: 30;
  min-height: 0;
  padding: 0;
  margin: 0;
  gap: 8px;
  border-bottom: 0;
  pointer-events: none;
  justify-content: flex-start;
  align-items: flex-start;
}

.scene-header h3 {
  display: none;
}

.scene-controls {
  flex: 0 1 auto;
  max-width: 100%;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  padding: 4px 6px;
  pointer-events: auto;
  background: var(--surface-glass);
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  box-shadow: var(--shadow-md);
}

.scene-controls :deep(.el-button) {
  height: 30px;
  min-height: 30px;
  min-width: 30px;
  padding: 0 8px;
  margin-left: 0;
  border-color: transparent;
  background: transparent;
  color: var(--text-secondary);
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
}

.scene-controls :deep(.el-button:hover) {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.scene-controls :deep(.el-button--primary),
.scene-controls :deep(.el-button.is-open) {
  background: var(--accent-soft);
  color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent-strong-30);
}

.scene-controls > .tool-group:first-child {
  padding: 2px;
  gap: 2px;
  border-radius: 9px;
  background: var(--neutral-05);
  border: 1px solid var(--border-muted);
}

.scene-controls > .tool-separator {
  height: 16px;
  margin: 0 1px;
  background: var(--border);
}

.more-tools-control {
  display: inline-flex;
}

.more-tools-btn {
  margin-left: 2px !important;
}

.tool-label {
  display: inline;
  margin-left: 4px;
}

.extra-scene-tools {
  display: none;
  flex: 1 0 100%;
  flex-wrap: wrap;
  padding-top: 5px;
  border-top: 1px solid var(--border-muted);
}

.tools-expanded .extra-scene-tools {
  display: flex;
}

.extra-scene-tools > .tool-separator:first-child {
  display: none;
}

.side-section {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--bg-panel);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
}

.panel-navigation {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  flex: 0 0 auto;
  gap: 3px;
  margin: 8px 10px 6px;
  padding: 3px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-muted);
  border-radius: 10px;
}

.panel-navigation button {
  position: relative;
  min-height: 30px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  color: var(--text-muted);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}

.panel-navigation button:hover {
  color: var(--text-primary);
}

.panel-navigation button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.panel-navigation button[aria-pressed="true"] {
  background: var(--bg-panel);
  border-color: var(--border);
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.side-panels-container {
  flex: 1;
  height: auto;
  padding: 0;
  overscroll-behavior: contain;
}

.side-panel-resize-handle {
  display: none;
}

.side-panels-container:not(.active-panel-poseGoal) > .pose-goal-row,
.side-panels-container:not(.active-panel-topics) > .topic-config-mini-panel,
.side-panels-container:not(.active-panel-settings) > .settings-mini-panel {
  display: none;
}

.side-panels-container :deep(.workbench-panel) {
  height: auto !important;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.side-panels-container :deep(.workbench-panel-header) {
  background: transparent;
  border-bottom-color: var(--border-muted);
}

.side-panels-container :deep(.workbench-panel-content) {
  overflow: visible;
}

.pose-goal-row {
  grid-template-columns: minmax(0, 1fr);
}

.chart-dock-resize-handle {
  flex-basis: 16px;
}

.chart-dock-resize-handle.chart-dock-collapsed {
  display: none;
}

.chart-dock-panel :deep(.workbench-panel) {
  max-height: 35dvh;
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
}

@container sidebar (min-width: 620px) {
  .pose-goal-row {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    gap: 12px;
  }
}

@media (max-width: 1100px), (pointer: coarse) {
  .main-content {
    grid-template-columns: minmax(0, 1fr) 20px minmax(280px, var(--tablet-sidebar-width)) !important;
    overflow: hidden;
    position: relative;
  }

  .main-content.sidebar-collapsed {
    grid-template-columns: minmax(0, 1fr) 20px !important;
  }

  .resize-handle {
    width: 20px;
    min-width: 20px;
  }

  .tool-btn kbd {
    display: none;
  }

}

@media (max-width: 900px), (pointer: coarse) and (orientation: portrait) {
  .main-content {
    grid-template-columns: minmax(0, 1fr) !important;
    grid-template-rows: minmax(0, 1fr) 22px minmax(0, var(--drawer-height));
  }

  .main-content.sidebar-collapsed {
    grid-template-columns: minmax(0, 1fr) !important;
    grid-template-rows: minmax(0, 1fr) 22px;
  }

  .main-content > .resize-handle {
    width: 100%;
    height: 22px;
    min-width: 0;
    cursor: row-resize;
  }

  .main-content.sidebar-collapsed > .resize-handle {
    cursor: pointer;
  }

  .main-content > .resize-handle {
    --grip-width: 48px;
    --grip-height: 10px;
  }

  .resize-handle .splitter-chevron {
    transform: rotate(90deg);
  }

  .side-section {
    height: 100%;
    min-height: 0;
  }
}

@media (max-width: 600px) {
  .scene-controls {
    gap: 3px;
    padding: 3px 4px;
  }

  .scene-controls :deep(.el-button) {
    height: 28px;
    min-height: 28px;
    min-width: 28px;
    padding: 0 5px;
    font-size: 11.5px;
  }

  .scene-controls .tool-label {
    margin-left: 3px;
  }

  .scene-controls > .tool-separator {
    display: none;
  }
}
</style>
