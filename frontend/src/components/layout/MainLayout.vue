<template>
  <div class="main-layout">
    <div
      class="main-content"
      :class="{
        'sidebar-collapsed': sidebarCollapsed,
        'chart-open': showChartDock,
        'zen-mode': zenMode
      }"
      :style="layoutVars"
    >
      <!-- Full-bleed 3D WebGL stage -->
      <section class="scene-section">
        <div class="scene-panel">
          <div class="scene-content">
            <Scene3D
              ref="scene3dRef"
              @camera-moved="onCameraMoved"
              @display-status="onDisplayStatus"
              @tool-change="onSceneToolChange"
              @recording-change="isSceneRecording = $event"
              @frame-list-change="onFrameListChange"
              @goal-selected="onGoalSelectedFromScene"
              @goal-altitude-change="onGoalAltitudeChange"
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
      </section>

      <!-- Interactive 3D Orientation Gizmo -->
      <OrientationGizmo
        v-show="!zenMode"
        :get-quaternion="getCameraQuaternion"
        @select-axis="flyToAxis"
      />

      <!-- Floating On-Canvas PointCloud Colorbar (visible in Zen Mode too!) -->
      <div v-if="activeCloudLegend" class="canvas-colorbar glass-surface" aria-label="点云色带标尺">
        <span class="cb-label">{{ activeCloudLegend.label }}</span>
        <span class="cb-val">{{ activeCloudLegend.left }}</span>
        <span class="cb-strip" :style="{ background: activeCloudLegend.gradient }"></span>
        <span class="cb-val">{{ activeCloudLegend.right }}</span>
      </div>

      <!-- Exit Zen Mode Pill -->
      <button
        v-if="zenMode"
        type="button"
        class="zen-exit-pill glass-surface"
        @click="toggleZenMode"
      >退出禅模式 <kbd>Z</kbd></button>

      <!-- Global Command Palette (Ctrl+K / Cmd+K) -->
      <CommandPalette
        v-model:open="commandOpen"
        :actions="paletteActions"
        :topics="paletteTopics"
        :frames="availableFrameIds"
        @run-action="runPaletteAction"
        @add-topic="addTopicFromPalette"
        @select-frame="onConfigFixedFrameChange"
      />

      <!-- Floating Left Icon Rail -->
      <nav class="left-rail glass-surface" aria-label="主导航">
        <button
          type="button"
          class="rail-btn rail-brand"
          title="CloudTrace · 切换右侧面板"
          aria-label="切换右侧面板"
          @click="toggleSidebar"
        >
          <img src="/cloudtrace.svg" width="22" height="22" alt="" />
        </button>

        <div class="rail-sep" aria-hidden="true"></div>

        <button
          type="button"
          class="rail-btn"
          :class="{ active: !sidebarCollapsed && activePanel === 'topics' }"
          title="Displays 显示图层"
          aria-label="Displays 显示图层"
          @click="openRailPanel('topics')"
        >
          <el-icon :size="18"><Menu /></el-icon>
        </button>

        <button
          type="button"
          class="rail-btn"
          :class="{ active: !sidebarCollapsed && activePanel === 'poseGoal' }"
          title="位姿与目标"
          aria-label="位姿与目标"
          @click="openRailPanel('poseGoal')"
        >
          <el-icon :size="18"><Aim /></el-icon>
        </button>

        <button
          type="button"
          class="rail-btn"
          :class="{ active: showChartDock }"
          title="实时数据曲线"
          aria-label="实时数据曲线"
          @click="toggleChartDock"
        >
          <el-icon :size="18"><DataAnalysis /></el-icon>
        </button>

        <el-popover
          v-model:visible="showRtspConnection"
          placement="right-start"
          :width="320"
          :hide-after="0"
          trigger="click"
          popper-class="rtsp-connection-popper"
        >
          <template #reference>
            <button
              type="button"
              class="rail-btn rail-video-btn"
              :class="{ active: showRtspVideo || showRtspConnection }"
              title="RTSP 视频"
              aria-label="RTSP 视频"
            >
              <el-icon :size="18"><Monitor /></el-icon>
              <span
                v-if="showRtspVideo"
                class="rail-live-dot"
                :class="{ connected: rtspReady }"
                aria-hidden="true"
              ></span>
            </button>
          </template>

          <div class="rtsp-connection-panel" role="dialog" aria-label="RTSP 视频连接">
            <div class="rtsp-connection-header">
              <div>
                <strong>RTSP 视频连接</strong>
                <small>实时低延迟 MJPEG 转发窗口</small>
              </div>
              <div class="rtsp-header-right">
                <span class="rtsp-state-pill" :class="{ connected: rtspReady, connecting: rtspConnecting || (showRtspVideo && !rtspReady) }">
                  <span class="rtsp-status-dot" :class="{ connected: rtspReady, connecting: rtspConnecting || (showRtspVideo && !rtspReady) }"></span>
                  {{ rtspReady ? '已连接' : rtspConnecting || showRtspVideo ? '连接中' : '未连接' }}
                </span>
                <button type="button" class="rtsp-close-btn" aria-label="关闭弹窗" @click="showRtspConnection = false">
                  <el-icon :size="13"><Close /></el-icon>
                </button>
              </div>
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

        <button
          type="button"
          class="rail-btn"
          :class="{ active: !sidebarCollapsed && activePanel === 'settings' }"
          title="工作区与设置"
          aria-label="工作区与设置"
          @click="openRailPanel('settings')"
        >
          <el-icon :size="18"><Setting /></el-icon>
        </button>

        <div class="rail-spacer"></div>

        <button
          type="button"
          class="rail-btn"
          title="命令面板 (Ctrl+K)"
          aria-label="命令面板"
          @click="openCommandPalette"
        >
          <el-icon :size="17"><Search /></el-icon>
        </button>

        <button
          type="button"
          class="rail-btn"
          :class="{ active: zenMode }"
          title="禅模式 / 演示模式 (Z)"
          aria-label="禅模式"
          @click="toggleZenMode"
        >
          <el-icon :size="17"><FullScreen /></el-icon>
        </button>

        <button
          type="button"
          class="rail-btn"
          :title="isLightTheme ? '切换到深色主题' : '切换到浅色主题'"
          :aria-label="isLightTheme ? '切换到深色主题' : '切换到浅色主题'"
          @click="toggleThemeQuick"
        >
          <el-icon :size="18">
            <Moon v-if="isLightTheme" />
            <Sunny v-else />
          </el-icon>
        </button>

        <button
          type="button"
          class="rail-btn rail-collapse"
          :title="sidebarCollapsed ? '展开右侧面板' : '收起右侧面板'"
          :aria-label="sidebarCollapsed ? '展开右侧面板' : '收起右侧面板'"
          @click="toggleSidebar"
        >
          <el-icon :size="16">
            <ArrowLeft v-if="sidebarCollapsed" />
            <ArrowRight v-else />
          </el-icon>
        </button>
      </nav>

      <!-- Floating Vertical Interaction Tool Palette -->
      <div class="tool-palette glass-surface" role="toolbar" aria-label="交互工具">
        <button
          type="button"
          class="float-tool-btn"
          :class="{ active: activeSceneTool === 'move' }"
          title="移动相机 (M)"
          aria-label="移动相机"
          @click="activateSceneTool('move')"
        >
          <el-icon :size="16"><VideoCamera /></el-icon>
          <span class="float-tool-kbd">M</span>
        </button>
        <button
          type="button"
          class="float-tool-btn"
          :class="{ active: activeSceneTool === '2d_goal' }"
          :disabled="readOnlyBackend"
          title="2D 目标 (G)"
          aria-label="2D 目标"
          @click="activateSceneTool('2d_goal')"
        >
          <el-icon :size="16"><Flag /></el-icon>
          <span class="float-tool-kbd">G</span>
        </button>
        <button
          type="button"
          class="float-tool-btn"
          :class="{ active: activeSceneTool === '2d_pose' }"
          :disabled="readOnlyBackend"
          title="2D 初始位姿 (P)"
          aria-label="2D 初始位姿"
          @click="activateSceneTool('2d_pose')"
        >
          <el-icon :size="16"><Location /></el-icon>
          <span class="float-tool-kbd">P</span>
        </button>
      </div>

      <!-- Floating Bottom-Left Viewport Controls (1-click, no hidden menu) -->
      <div class="viewport-controls glass-surface" role="toolbar" aria-label="视图控制">
        <button
          type="button"
          class="vp-btn"
          title="刷新点云 (R)"
          aria-label="刷新点云"
          @click="refreshPointClouds"
        >
          <el-icon :size="15"><Refresh /></el-icon>
        </button>
        <button
          type="button"
          class="vp-btn"
          :class="{ active: sceneShowGrid }"
          title="切换网格"
          aria-label="切换网格"
          @click="toggleGrid"
        >
          <el-icon :size="15"><Grid /></el-icon>
        </button>
        <button
          type="button"
          class="vp-btn"
          :class="{ active: sceneShowAxes }"
          title="切换坐标轴"
          aria-label="切换坐标轴"
          @click="toggleAxes"
        >
          <el-icon :size="15"><Connection /></el-icon>
        </button>
        <el-dropdown trigger="click" placement="top-start" popper-class="compact-view-popper" @command="setSceneViewPreset">
          <button type="button" class="vp-btn vp-dropdown-btn" title="视角预设" aria-label="视角预设">
            <el-icon :size="15"><View /></el-icon>
            <el-icon :size="10" class="dropdown-caret"><ArrowDown /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="top" :class="{ 'is-active-preset': settingsSnapshot.scene.viewPreset === 'top' }">
                <span>俯视图 (+Z)</span>
                <span class="preset-check">{{ settingsSnapshot.scene.viewPreset === 'top' ? '✓' : '' }}</span>
              </el-dropdown-item>
              <el-dropdown-item command="side" :class="{ 'is-active-preset': settingsSnapshot.scene.viewPreset === 'side' }">
                <span>侧视图 (-Y)</span>
                <span class="preset-check">{{ settingsSnapshot.scene.viewPreset === 'side' ? '✓' : '' }}</span>
              </el-dropdown-item>
              <el-dropdown-item command="iso" :class="{ 'is-active-preset': settingsSnapshot.scene.viewPreset === 'iso' }">
                <span>等距视图</span>
                <span class="preset-check">{{ settingsSnapshot.scene.viewPreset === 'iso' ? '✓' : '' }}</span>
              </el-dropdown-item>
              <el-dropdown-item command="configured" divided>
                <span>恢复配置视角</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <button
          type="button"
          class="vp-btn"
          title="重置相机：停止跟随、回到原点等距视角、显示网格与坐标轴"
          aria-label="重置相机"
          @click="resetSceneCamera"
        >
          <el-icon :size="15"><RefreshLeft /></el-icon>
        </button>
        <span class="vp-sep" aria-hidden="true"></span>
        <button
          type="button"
          class="vp-btn"
          title="截图并下载 PNG"
          aria-label="截图"
          @click="captureSceneScreenshot"
        >
          <el-icon :size="15"><Camera /></el-icon>
        </button>
        <button
          type="button"
          class="vp-btn vp-rec-btn"
          :class="{ 'recording-active': isSceneRecording }"
          :title="isSceneRecording ? '结束录像并下载' : '开始录像'"
          aria-label="录像"
          @click="toggleSceneRecording"
        >
          <span v-if="!isSceneRecording" class="rec-ring" aria-hidden="true"></span>
          <el-icon v-else :size="14"><VideoPause /></el-icon>
        </button>
        <span class="vp-sep vp-frame-sep" aria-hidden="true"></span>
        <el-dropdown
          trigger="click"
          placement="top-start"
          popper-class="compact-view-popper"
          @command="onConfigFixedFrameChange"
        >
          <button
            type="button"
            class="vp-frame-chip"
            :title="`切换参考坐标系 (当前: ${settingsSnapshot.fixedFrame || 'map'})`"
          >
            <span>{{ settingsSnapshot.fixedFrame || 'map' }}</span>
            <template v-if="settingsSnapshot.followFrame">
              <span class="vp-frame-arrow">→</span>
              <span>{{ settingsSnapshot.followFrame }}</span>
            </template>
            <el-icon :size="10" class="dropdown-caret"><ArrowDown /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="frameId in quickFrameOptions"
                :key="frameId"
                :command="frameId"
                :class="{ 'is-active-preset': settingsSnapshot.fixedFrame === frameId }"
              >
                <span class="preset-mono">{{ frameId }}</span>
                <span class="preset-check">{{ settingsSnapshot.fixedFrame === frameId ? '✓' : '' }}</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>

      <!-- Floating Bottom Chart Dock -->
      <div
        v-show="showChartDock"
        id="chart-dock-content"
        class="chart-dock-shell glass-surface"
        :style="getChartDockStyle()"
      >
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
        <WorkbenchPanel
          id="chart"
          title="实时曲线"
          panel-class="chart-dock-panel"
          hide-header
        >
          <ChartPanel :compact="true" :active="showChartDock" @close="toggleChartDock" />
        </WorkbenchPanel>
      </div>

      <!-- Inspector Resize / Collapse Handle -->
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

      <!-- Floating Right Glass Inspector (bottom sheet on mobile) -->
      <aside v-show="!sidebarCollapsed" id="workbench-sidebar" class="side-section glass-surface">
        <nav class="panel-navigation" aria-label="功能面板">
          <button
            v-for="tab in panelTabs"
            :key="tab.id"
            type="button"
            :aria-pressed="activePanel === tab.id"
            @click="selectPanel(tab.id)"
          >{{ tab.label }}</button>
        </nav>
        <div class="side-panels-container" :class="`active-panel-${activePanel}`">
          <div class="pose-goal-row">
            <div class="pose-goal-cell">
              <WorkbenchPanel
                id="gps"
                title="位姿信息"
                panel-class="gps-mini-panel"
                hide-header
                :style="getSidePanelStyle('gps')"
              >
                <PosePanel
                  :current-odom-topic="settingsSnapshot.position.odomTopic"
                  :available-odom-topics="availableOdomTopics"
                  :show-robot-model="settingsSnapshot.position.showRobotModel"
                  :follow-frame="settingsSnapshot.followFrame"
                  :frame-ids="availableFrameIds"
                  @odom-topic-change="onOdomTopicChange"
                  @toggle-robot-model="onPositionSettingsChange({ showRobotModel: $event })"
                  @toggle-follow="onToggleQuickFollow"
                  @pose-update="currentUavPose = $event"
                />
              </WorkbenchPanel>
            </div>
            <div class="pose-goal-cell">
              <WorkbenchPanel
                id="goal"
                title="期望目标"
                panel-class="goal-mini-panel"
                hide-header
                :style="getSidePanelStyle('goal')"
              >
                <ExpectedGoalPanel
                  :read-only="readOnlyBackend"
                  :publishing="connectionStore.publishingTopics.includes(settingsSnapshot.goal.topic)"
                  :goal="settingsSnapshot.goal"
                  :fixed-frame="settingsSnapshot.fixedFrame"
                  :available-goal-topics="availableGoalTopics"
                  :current-pose="currentUavPose"
                  :active-tool="activeSceneTool"
                  :has-preview="Boolean(scene3dRef?.hasGoalPreview)"
                  @goal-update="onGoalUpdate"
                  @goal-preview="onGoalPreview"
                  @goal-publish="onGoalPublish"
                  @goal-clear-preview="onGoalClearPreview"
                  @activate-goal-tool="toggleGoalToolFromPanel"
                />
              </WorkbenchPanel>
            </div>
          </div>

          <WorkbenchPanel
            id="topics"
            title="Displays"
            panel-class="topic-config-mini-panel"
            hide-header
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
              @active-legend-change="activeCloudLegend = $event"
              @topics-loaded="allKnownTopics = $event"
            />
          </WorkbenchPanel>

          <WorkbenchPanel
            id="settings"
            title="设置"
            panel-class="settings-mini-panel"
            hide-header
            :style="getSidePanelStyle('settings')"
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
import { ref, computed, nextTick, defineAsyncComponent, watchEffect, onBeforeUnmount } from 'vue'
import {
  Aim, ArrowDown, ArrowLeft, ArrowRight, Camera, Close, Connection, DataAnalysis, Flag, FullScreen, Grid,
  Location, Menu, Monitor, Moon, Refresh, RefreshLeft, Search, Setting, Sunny, VideoCamera, VideoPause, View
} from '@element-plus/icons-vue'

import Scene3D from '../scene/Scene3D.vue'
import OrientationGizmo from '../scene/OrientationGizmo.vue'
import CommandPalette from '../common/CommandPalette.vue'
import RtspVideoOverlay from '../scene/RtspVideoOverlay.vue'
import PosePanel from '../panels/PosePanel.vue'
import TopicConfigPanel from '../scene/TopicConfigPanel.vue'
import WorkbenchPanel from './WorkbenchPanel.vue'
import ChartPanel from '../panels/ChartPanel.vue'
const AsyncSettingsPanel = defineAsyncComponent(() => import('../panels/SettingsPanel.vue'))
import ExpectedGoalPanel from '../panels/ExpectedGoalPanel.vue'
import { getThemeColor } from '../../utils/theme'
import { applyAccent, getSavedAccent } from '../../utils/accentTheme.js'
import { useRtspSession } from '../../composables/useRtspSession.js'
import { useDisplaySync } from '../../composables/useDisplaySync.js'
import { systemMessage } from '../../composables/useSystemMessage'
import { cloneCameraState } from '../../utils/cameraState'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { DEFAULT_SIDE_PANEL_HEIGHTS, useWorkbenchLayout } from '../../composables/useWorkbenchLayout.js'

export default {
  name: 'MainLayout',
  components: {
    Aim,
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    Camera,
    Close,
    Connection,
    DataAnalysis,
    Flag,
    FullScreen,
    Grid,
    Location,
    Menu,
    Monitor,
    Moon,
    Refresh,
    RefreshLeft,
    Search,
    Setting,
    Sunny,
    VideoCamera,
    VideoPause,
    View,
    Scene3D,
    OrientationGizmo,
    CommandPalette,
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
    const activePanel = ref('topics')
    const panelTabs = [
      { id: 'topics', label: '图层' },
      { id: 'poseGoal', label: '位姿 · 目标' },
      { id: 'settings', label: '工作区' }
    ]
    const selectPanel = (id) => {
      activePanel.value = id
      if (id === 'settings') layout.settingsCollapsed.value = false
    }
    const openRailPanel = (id) => {
      if (!layout.sidebarCollapsed.value && activePanel.value === id) {
        layout.toggleSidebar()
        return
      }
      if (layout.sidebarCollapsed.value) layout.toggleSidebar()
      selectPanel(id)
    }
    const isSceneRecording = ref(false)
    const zenMode = ref(false)
    const commandOpen = ref(false)
    const activeCloudLegend = ref(null)
    const paletteTopics = ref([])
    const allKnownTopics = ref([])
    const currentUavPose = ref(null)
    let configuredCameraState = null
    let configuredViewPreset = 'iso'

    const availableOdomTopics = computed(() =>
      allKnownTopics.value.filter(t => String(t?.messageType || '').endsWith('Odometry'))
    )
    const availableGoalTopics = computed(() =>
      allKnownTopics.value.filter(t => String(t?.messageType || '').endsWith('PoseStamped'))
    )
    const quickFrameOptions = computed(() =>
      [...new Set([settingsSnapshot.value.fixedFrame || 'map', ...(displays.availableFrameIds.value || [])].filter(Boolean))].sort((a, b) => a.localeCompare(b))
    )
    const onToggleQuickFollow = () => {
      if (settingsSnapshot.value.followFrame) {
        displays.topicConfigRef.value?.setFollowFrameSilently?.('')
        displays.onFollowFrameChange('')
      } else {
        const frames = displays.availableFrameIds.value || []
        const candidate = frames.includes('base_link') ? 'base_link' : frames[0] || ''
        if (candidate) {
          displays.topicConfigRef.value?.setFollowFrameSilently?.(candidate)
          displays.onFollowFrameChange(candidate)
        }
      }
    }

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
        z: 1.5,
        yaw: 0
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

    const isLightTheme = computed(() => settingsSnapshot.value.appearance?.theme === 'light')
    const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1440)
    const onResizeWindow = () => { windowWidth.value = window.innerWidth }
    if (typeof window !== 'undefined') window.addEventListener('resize', onResizeWindow)

    const sidebarPx = computed(() => {
      const vw = windowWidth.value
      if (vw <= 1100) {
        return Math.round(Math.min(layout.tabletSidebarWidth.value || 320, vw * 0.42))
      }
      const ratio = Math.max(22, Math.min(44, 100 - layout.sceneWidth.value))
      return Math.round(Math.max(308, Math.min(440, vw * (ratio / 100))))
    })

    const chartDockHeight = computed(() => (
      Math.max(210, Math.min(460, layout.sidePanelHeights.value.chart || 260))
    ))

    const layoutVars = computed(() => ({
      '--sidebar-px': `${sidebarPx.value}px`,
      '--tablet-sidebar-width': `${layout.tabletSidebarWidth.value}px`,
      '--drawer-height': layout.drawerHeight.value === null ? 'min(44dvh, 380px)' : `${layout.drawerHeight.value}px`,
      '--chart-dock-h': `${chartDockHeight.value}px`
    }))

    // Keep global floating HUD & Scene3D tool-hint synchronized with inspector/chart offsets.
    watchEffect(() => {
      if (typeof document === 'undefined') return
      const root = document.documentElement
      const collapsed = layout.sidebarCollapsed.value
      const hudRight = collapsed ? '12px' : `${sidebarPx.value + 24}px`
      const vpBottom = layout.showChartDock.value ? `${chartDockHeight.value + 24}px` : '12px'
      root.style.setProperty('--hud-left', '76px')
      root.style.setProperty('--hud-right', hudRight)
      root.style.setProperty('--viewport-bottom', vpBottom)
    })

    const toggleZenMode = () => {
      zenMode.value = !zenMode.value
      document.documentElement.classList.toggle('zen-mode', zenMode.value)
    }

    const openCommandPalette = async () => {
      paletteTopics.value = displays.topicConfigRef.value?.getAvailableTopics?.() || []
      if (!paletteTopics.value.length && connectionStore.isConnected) {
        try {
          const list = await connectionStore.getTopics()
          paletteTopics.value = list.filter(t => t.name).map(t => ({
            name: t.name,
            messageType: t.message_type || t.messageType || 'unknown'
          }))
        } catch { /* ignore */ }
      }
      commandOpen.value = true
    }

    const getCameraQuaternion = () => scene3dRef.value?.getCameraQuaternion?.() || [0, 0, 0, 1]
    const flyToAxis = (axis) => scene3dRef.value?.flyToAxis?.(axis)

    const paletteActions = computed(() => [
      { id: 'theme', label: isLightTheme.value ? '切换到深色主题' : '切换到浅色主题', shortcut: '' },
      { id: 'zen', label: zenMode.value ? '退出禅模式 / 演示视图' : '进入禅模式 / 演示视图', shortcut: 'Z' },
      { id: 'chart', label: layout.showChartDock.value ? '收起实时曲线' : '展开实时曲线', shortcut: '' },
      { id: 'add-display', label: '添加 Display 图层…', shortcut: '' },
      { id: 'panel-topics', label: '打开 Displays 面板', shortcut: '' },
      { id: 'panel-pose', label: '打开位姿与目标面板', shortcut: '' },
      { id: 'panel-settings', label: '打开工作区与设置', shortcut: '' },
      { id: 'grid', label: sceneShowGrid.value ? '隐藏雷达地面网格' : '显示雷达地面网格', shortcut: '' },
      { id: 'axes', label: sceneShowAxes.value ? '隐藏坐标轴' : '显示坐标轴', shortcut: '' },
      { id: 'view-top', label: '俯视图 (+Z)', shortcut: '' },
      { id: 'view-side', label: '侧视图 (-Y)', shortcut: '' },
      { id: 'view-iso', label: '等距视图', shortcut: '' },
      { id: 'reset-cam', label: '重置相机视角', shortcut: '' },
      { id: 'refresh-cloud', label: '刷新点云', shortcut: 'R' },
      { id: 'screenshot', label: '截图下载 PNG', shortcut: '' },
      { id: 'record', label: isSceneRecording.value ? '停止录像' : '开始录像 WebM', shortcut: '' }
    ])

    const runPaletteAction = (id) => {
      if (id === 'theme') toggleThemeQuick()
      else if (id === 'zen') toggleZenMode()
      else if (id === 'chart') layout.toggleChartDock()
      else if (id === 'add-display') displays.topicConfigRef.value?.openCreateDialog?.()
      else if (id === 'panel-topics') openRailPanel('topics')
      else if (id === 'panel-pose') openRailPanel('poseGoal')
      else if (id === 'panel-settings') openRailPanel('settings')
      else if (id === 'grid') toggleGrid()
      else if (id === 'axes') toggleAxes()
      else if (id === 'view-top') setSceneViewPreset('top')
      else if (id === 'view-side') setSceneViewPreset('side')
      else if (id === 'view-iso') setSceneViewPreset('iso')
      else if (id === 'reset-cam') resetSceneCamera()
      else if (id === 'refresh-cloud') refreshPointClouds()
      else if (id === 'screenshot') captureSceneScreenshot()
      else if (id === 'record') toggleSceneRecording()
    }

    const addTopicFromPalette = (topic) => {
      if (!topic?.name) return
      displays.topicConfigRef.value?.addDisplayTopic?.(topic.name, topic.messageType)
    }

    const onGlobalKeydown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key?.toLowerCase() === 'k') {
        event.preventDefault()
        if (commandOpen.value) commandOpen.value = false
        else openCommandPalette()
        return
      }
      if (event.key === 'Escape' && zenMode.value && !commandOpen.value) {
        toggleZenMode()
        return
      }
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      const tag = event.target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable) return
      if (event.key?.toLowerCase() === 'z' && !commandOpen.value) {
        event.preventDefault()
        event.stopPropagation()
        toggleZenMode()
      }
    }
    const onOpenPanelEvent = (event) => {
      const target = event?.detail
      if (['topics', 'poseGoal', 'settings'].includes(target)) {
        if (layout.sidebarCollapsed.value) layout.toggleSidebar()
        selectPanel(target)
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onGlobalKeydown, true)
      window.addEventListener('cloudtrace:open-panel', onOpenPanelEvent)
    }

    onBeforeUnmount(() => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', onResizeWindow)
        window.removeEventListener('keydown', onGlobalKeydown, true)
        window.removeEventListener('cloudtrace:open-panel', onOpenPanelEvent)
      }
      if (typeof document === 'undefined') return
      const root = document.documentElement
      root.classList.remove('zen-mode')
      root.style.removeProperty('--hud-left')
      root.style.removeProperty('--hud-right')
      root.style.removeProperty('--viewport-bottom')
    })

    const normalizeTheme = (theme) => theme === 'light' ? 'light' : 'dark'

    const applyTheme = (theme) => {
      const nextTheme = normalizeTheme(theme)
      settingsSnapshot.value.appearance.theme = nextTheme
      document.documentElement.dataset.theme = nextTheme
      applyAccent(getSavedAccent(), nextTheme)
      nextTick(() => {
        scene3dRef.value?.updateSettings?.({
          type: 'scene',
          backgroundColor: getThemeColor('--scene-background')
        })
      })
    }

    const toggleThemeQuick = () => {
      applyTheme(isLightTheme.value ? 'dark' : 'light')
    }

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
      if (tool === '2d_goal') {
        const z = Number(settingsSnapshot.value.goal.z)
        scene3dRef.value?.setGoalAltitude?.(Number.isFinite(z) && z > 0 ? z : 1.5)
      }
      scene3dRef.value?.setNavigationTool?.(tool)
    }

    const toggleGoalToolFromPanel = () => {
      activateSceneTool(activeSceneTool.value === '2d_goal' ? 'move' : '2d_goal')
    }

    const onGoalSelectedFromScene = (picked) => {
      if (!picked) return
      settingsSnapshot.value.goal = normalizeGoal({
        ...settingsSnapshot.value.goal,
        x: picked.x,
        y: picked.y,
        z: picked.z,
        yaw: picked.yaw
      })
    }

    const onGoalAltitudeChange = (z) => {
      settingsSnapshot.value.goal = normalizeGoal({
        ...settingsSnapshot.value.goal,
        z
      })
    }

    const onGoalClearPreview = () => {
      scene3dRef.value?.clearGoalPreview?.()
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
        scene3dRef.value.setViewPreset(preset, true)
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
      z: Number.isFinite(Number(goal?.z)) ? Number(goal.z) : 0,
      yaw: Number(goal?.yaw) || 0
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
      activePanel,
      panelTabs,
      selectPanel,
      openRailPanel,
      isLightTheme,
      toggleThemeQuick,
      layoutVars,
      ...layout,
      ...video,
      ...displays,
      activeSceneTool,
      isSceneRecording,
      zenMode,
      toggleZenMode,
      commandOpen,
      openCommandPalette,
      paletteActions,
      paletteTopics,
      runPaletteAction,
      addTopicFromPalette,
      activeCloudLegend,
      allKnownTopics,
      currentUavPose,
      availableOdomTopics,
      availableGoalTopics,
      quickFrameOptions,
      onToggleQuickFollow,
      getCameraQuaternion,
      flyToAxis,
      settingsSnapshot,
      refreshPointClouds,
      captureSceneScreenshot,
      toggleSceneRecording,
      activateSceneTool,
      toggleGoalToolFromPanel,
      onGoalSelectedFromScene,
      onGoalAltitudeChange,
      onGoalClearPreview,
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
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
  overflow: hidden;
  background: var(--scene-background);
}

.main-content {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

/* Shared frosted-glass island token with specular top highlight */
.glass-surface {
  background: var(--surface-glass-strong);
  backdrop-filter: blur(20px) saturate(155%);
  -webkit-backdrop-filter: blur(20px) saturate(155%);
  border: 1px solid var(--border-strong);
  box-shadow: var(--shadow-lg), inset 0 1px 0 var(--glass-specular, rgba(255, 255, 255, 0.12));
  transition: opacity 0.22s ease, transform 0.22s ease, bottom 0.18s ease;
}

/* Zen / Demo mode smoothly hides chrome while keeping 3D cloud + colorbar */
.zen-mode .left-rail,
.zen-mode .tool-palette,
.zen-mode .viewport-controls,
.zen-mode .side-section,
.zen-mode .resize-handle,
.zen-mode .chart-dock-shell {
  opacity: 0;
  pointer-events: none;
  transform: scale(0.98);
}

.zen-exit-pill {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 70;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.zen-exit-pill kbd {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--neutral-10);
  border: 1px solid var(--border);
  color: var(--text-secondary);
}

/* Floating on-canvas PointCloud colorbar */
.canvas-colorbar {
  position: absolute;
  left: 76px;
  bottom: calc(var(--viewport-bottom, 12px) + 50px);
  z-index: 36;
  padding: 5px 10px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--text-secondary);
  pointer-events: none;
}

.zen-mode .canvas-colorbar {
  left: 16px;
  bottom: 16px;
}

.cb-label {
  font-weight: 600;
  color: var(--text-primary);
}

.cb-val {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
}

.cb-strip {
  width: 96px;
  height: 7px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.25);
}

/* Full-bleed 3D stage */
.scene-section {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.scene-panel {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  background: var(--scene-background);
}

.scene-content {
  width: 100%;
  height: 100%;
  position: relative;
}

/* Floating Left Icon Rail */
.left-rail {
  position: absolute;
  left: 12px;
  top: 12px;
  bottom: 12px;
  width: 52px;
  z-index: 50;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 10px 0;
  gap: 4px;
}

.rail-btn {
  position: relative;
  width: 36px;
  height: 36px;
  flex: 0 0 36px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.rail-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.rail-btn.active {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent-strong-30);
}

.rail-brand {
  margin-bottom: 4px;
  border-radius: 10px;
}

.rail-brand img {
  display: block;
  border-radius: 6px;
}

.rail-sep {
  width: 24px;
  height: 1px;
  background: var(--border);
  margin: 4px 0;
}

.rail-spacer {
  flex: 1;
}

.rail-live-dot {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
  box-shadow: 0 0 0 2px var(--bg-panel);
}

.rail-live-dot.connected {
  background: var(--success);
}

/* Floating Vertical Interaction Tool Palette */
.tool-palette {
  position: absolute;
  left: 76px;
  top: 64px;
  z-index: 40;
  border-radius: 12px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.float-tool-btn {
  position: relative;
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.float-tool-btn:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.float-tool-btn.active {
  background: var(--accent-soft) !important;
  color: var(--accent) !important;
  border-color: var(--accent-strong-30) !important;
  box-shadow: inset 0 0 0 1px var(--accent-strong-20);
}

.float-tool-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.float-tool-kbd {
  position: absolute;
  right: 2px;
  bottom: 1px;
  font-size: 8.5px;
  font-family: var(--font-mono);
  line-height: 1;
  color: var(--text-muted);
  pointer-events: none;
}

.float-tool-btn.active .float-tool-kbd {
  color: var(--accent);
}

/* Floating Bottom-Left Viewport Controls */
.viewport-controls {
  position: absolute;
  left: 76px;
  bottom: var(--viewport-bottom, 12px);
  z-index: 40;
  border-radius: 12px;
  padding: 4px 6px;
  display: flex;
  align-items: center;
  gap: 2px;
  transition: bottom 0.18s ease;
}

.vp-btn {
  height: 30px;
  min-width: 30px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.vp-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.vp-btn.active {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent-strong-30);
}

.vp-sep {
  width: 1px;
  height: 16px;
  background: var(--border);
  margin: 0 4px;
}

.rec-ring {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--danger) 78%, transparent);
  background: transparent;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.vp-rec-btn:hover .rec-ring {
  border-color: var(--danger);
  background: var(--danger-soft);
}

.vp-rec-btn.recording-active {
  color: #fff;
  background: var(--danger);
  border-color: var(--danger);
  box-shadow: 0 0 0 3px var(--danger-soft);
  animation: recPulse 1.4s ease-in-out infinite;
}

@keyframes recPulse {
  0%, 100% { box-shadow: 0 0 0 2px var(--danger-soft); }
  50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--danger) 12%, transparent); }
}

.vp-frame-chip {
  height: 26px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  color: var(--text-primary);
  padding: 0 8px 0 9px;
  border-radius: 8px;
  background: var(--neutral-05);
  border: 1px solid var(--border);
  white-space: nowrap;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.vp-frame-chip:hover {
  border-color: var(--accent-strong-30);
  background: var(--accent-soft);
  color: var(--accent);
}

.vp-frame-arrow {
  color: var(--text-muted);
}

:global(.compact-view-popper .el-dropdown-menu__item) {
  min-height: 30px !important;
  line-height: 30px !important;
  padding: 0 10px !important;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  font-size: 12px;
}

:global(.compact-view-popper .el-dropdown-menu__item.is-active-preset) {
  color: var(--accent) !important;
  font-weight: 600;
  background: var(--accent-soft);
}

.preset-check {
  color: var(--accent);
  font-size: 11px;
  min-width: 12px;
  text-align: right;
}

.preset-mono {
  font-family: var(--font-mono);
}

.dropdown-caret {
  margin-left: 1px;
}

/* Floating Bottom Chart Dock */
.chart-dock-shell {
  position: absolute;
  left: 76px;
  right: var(--hud-right, 376px);
  bottom: 12px;
  height: var(--chart-dock-h, 260px);
  z-index: 45;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.chart-dock-resize-handle {
  flex: 0 0 14px;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: row-resize;
  user-select: none;
  touch-action: none;
  --grip-width: 44px;
  --grip-height: 6px;
}

.chart-dock-shell :deep(.chart-dock-panel) {
  flex: 1 1 0;
  min-height: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.chart-dock-shell :deep(.workbench-panel-header) {
  height: 28px;
  flex: 0 0 28px;
  background: transparent;
  border-bottom-color: var(--border-muted);
  padding: 0 12px;
}

.chart-dock-shell :deep(.workbench-panel-content) {
  padding: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

/* Floating Inspector Resize Handle */
.resize-handle {
  position: absolute;
  top: 50%;
  right: calc(var(--sidebar-px, 352px) + 12px);
  transform: translateY(-50%);
  width: 14px;
  height: 64px;
  z-index: 55;
  padding: 0;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: col-resize;
  user-select: none;
  touch-action: none;
}

.sidebar-collapsed .resize-handle {
  right: 2px;
  cursor: pointer;
}

.splitter-grip {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--grip-width, 8px);
  height: var(--grip-height, 44px);
  border-radius: 999px;
  background: var(--neutral-15);
  color: var(--text-muted);
  transition: background-color 0.16s ease, color 0.16s ease;
}

.splitter-chevron {
  display: block;
  width: 9px;
  height: 9px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.resize-handle:is(:hover, :active, :focus-visible) .splitter-grip,
.chart-dock-resize-handle:is(:hover, :active, :focus-visible) .splitter-grip {
  background: var(--accent-soft);
  color: var(--accent);
}

/* Floating Right Glass Inspector */
.side-section {
  position: absolute;
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: var(--sidebar-px, 352px);
  z-index: 50;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  container-type: inline-size;
  container-name: sidebar;
}

.panel-navigation {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  flex: 0 0 auto;
  gap: 3px;
  margin: 10px 10px 6px;
  padding: 3px;
  background: var(--neutral-05);
  border: 1px solid var(--border-muted);
  border-radius: 10px;
}

.panel-navigation button {
  min-height: 30px;
  padding: 0 6px;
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
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overscroll-behavior: contain;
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
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  flex: 0 0 auto;
  min-width: 0;
}

.pose-goal-cell {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

@container sidebar (min-width: 620px) {
  .pose-goal-row {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    gap: 12px;
  }
}

/* RTSP Popover */
:global(.rtsp-connection-popper.el-popover) {
  padding: 14px;
  background: var(--bg-panel) !important;
  border-color: var(--border-strong) !important;
  box-shadow: var(--shadow-lg) !important;
  border-radius: 14px !important;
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
  font-size: 11px;
}

.rtsp-header-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}

.rtsp-state-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--neutral-10);
  color: var(--text-secondary);
  font-size: 10.5px;
  font-weight: 600;
}

.rtsp-state-pill.connected {
  background: var(--success-soft);
  color: var(--success);
}

.rtsp-state-pill.connecting {
  background: var(--warning-soft);
  color: var(--warning);
}

.rtsp-close-btn {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.rtsp-close-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.rtsp-status-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--text-muted);
}

.rtsp-status-dot.connected {
  background: var(--success);
}

.rtsp-status-dot.connecting {
  background: var(--warning);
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

:deep(.el-button) {
  border-color: var(--border-strong);
}

/* Tablet */
@media (max-width: 1100px) {
  .side-section {
    width: min(var(--tablet-sidebar-width, 320px), 42vw);
  }

  .vp-frame-chip,
  .vp-frame-sep {
    display: none;
  }
}

/* Mobile / Portrait bottom-sheet workbench */
@media (max-width: 900px), (pointer: coarse) and (orientation: portrait) {
  .left-rail {
    left: 8px;
    right: 8px;
    top: auto;
    bottom: 8px;
    width: auto;
    height: 48px;
    border-radius: 14px;
    flex-direction: row;
    padding: 0 8px;
    justify-content: space-around;
    gap: 2px;
  }

  .rail-brand,
  .rail-sep,
  .rail-spacer,
  .rail-collapse {
    display: none;
  }

  .tool-palette {
    left: 8px;
    top: 102px;
    flex-direction: row;
    padding: 3px;
  }

  .float-tool-btn {
    width: 32px;
    height: 32px;
  }

  .float-tool-kbd {
    display: none;
  }

  .viewport-controls {
    left: auto;
    right: 8px;
    top: 102px;
    bottom: auto;
    padding: 3px 4px;
    gap: 1px;
  }

  .vp-btn {
    height: 32px;
    min-width: 28px;
    padding: 0 4px;
  }

  .vp-sep {
    margin: 0 2px;
  }

  .vp-frame-chip,
  .vp-frame-sep {
    display: none;
  }

  .side-section {
    top: auto;
    left: 8px;
    right: 8px;
    bottom: 64px;
    width: auto;
    height: var(--drawer-height, min(44dvh, 380px));
    border-radius: 16px;
  }

  .resize-handle {
    top: auto;
    left: 50%;
    right: auto;
    bottom: calc(64px + var(--drawer-height, min(44dvh, 380px)) - 4px);
    transform: translateX(-50%);
    width: 64px;
    height: 16px;
    cursor: row-resize;
    --grip-width: 44px;
    --grip-height: 6px;
  }

  .sidebar-collapsed .resize-handle {
    bottom: 62px;
    right: auto;
    cursor: pointer;
  }

  .resize-handle .splitter-chevron {
    transform: rotate(90deg);
  }

  .chart-dock-shell {
    left: 8px;
    right: 8px;
    bottom: 64px;
    height: min(46dvh, 320px);
    z-index: 52;
  }

  .canvas-colorbar {
    display: none;
  }
}
</style>
