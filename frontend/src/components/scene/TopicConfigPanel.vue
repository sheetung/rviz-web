<template>
  <div class="layers-panel">
    <!-- A. Coordinate Frame Card (always compact and legible) -->
    <div class="frame-card">
      <div class="frame-field">
        <span class="frame-label">参考坐标系</span>
        <el-select
          v-model="fixedFrame"
          :filterable="allowSelectFiltering"
          allow-create
          default-first-option
          placeholder="map"
          size="small"
          @change="updateFixedFrame"
        >
          <el-option
            v-for="frameId in selectableFrameIds"
            :key="frameId"
            :label="frameId"
            :value="frameId"
          />
        </el-select>
      </div>
      <div class="frame-field">
        <span class="frame-label">相机跟随</span>
        <el-select
          :model-value="followFrame"
          :empty-values="[null, undefined]"
          :filterable="allowSelectFiltering"
          placeholder="不跟随"
          size="small"
          @update:model-value="updateFollowFrame"
        >
          <el-option label="不跟随" value="" />
          <el-option
            v-for="frameId in selectableFrameIds"
            :key="frameId"
            :label="frameId"
            :value="frameId"
          />
        </el-select>
      </div>
    </div>

    <!-- B. Collapsible Vehicle & Trajectory Micro-Card -->
    <div class="vehicle-card" :class="{ expanded: vehicleExpanded }">
      <button
        type="button"
        class="vehicle-summary"
        :aria-expanded="vehicleExpanded"
        @click="vehicleExpanded = !vehicleExpanded"
      >
        <span class="card-caret">{{ vehicleExpanded ? '▾' : '▸' }}</span>
        <span class="vehicle-title">载体与轨迹</span>
        <span class="vehicle-odom-tag" :title="odomTopic || '未绑定 Odom'">
          {{ odomShortName || '未绑定' }}
        </span>
        <span class="mini-flags">
          <span class="flag-dot" :class="{ on: showRobotModel && !!odomTopic }" :title="odomTopic && showRobotModel ? '无人机模型已开启' : '无人机模型未开启'"></span>
          <span class="flag-dot traj" :class="{ on: showTrajectory && !!odomTopic }" :title="odomTopic && showTrajectory ? '飞行轨迹已开启' : '飞行轨迹未绑定'"></span>
        </span>
      </button>

      <div v-if="vehicleExpanded" class="vehicle-body">
        <div class="prop-row">
          <span class="prop-label">Odom 话题</span>
          <el-select
            v-model="odomTopic"
            :filterable="allowSelectFiltering"
            clearable
            placeholder="选择 Odometry 话题"
            size="small"
            @visible-change="onTopicSelectVisibleChange"
            @change="updateOdomTopic"
          >
            <el-option
              v-for="topic in availableOdomTopics"
              :key="topic.name"
              :label="topic.name"
              :value="topic.name"
            />
          </el-select>
        </div>
        <div class="prop-row prop-row--toggles">
          <label class="inline-switch">
            <span>无人机模型</span>
            <el-switch
              v-model="showRobotModel"
              size="small"
              :disabled="!odomTopic"
              @change="updatePositionSettings"
            />
          </label>
          <label class="inline-switch">
            <span>飞行轨迹</span>
            <el-switch
              v-model="showTrajectory"
              size="small"
              @change="updatePositionSettings"
            />
          </label>
        </div>
        <div class="prop-row" v-if="showTrajectory">
          <span class="prop-label">轨迹长度</span>
          <div class="slim-slider">
            <el-slider
              v-model="trajectoryLength"
              :min="10"
              :max="100"
              :step="1"
              @input="updatePositionSettings"
            />
            <span class="slider-val">{{ trajectoryLength }} 点</span>
          </div>
        </div>
      </div>
    </div>

    <!-- C. Layers Toolbar + Search -->
    <div class="layers-toolbar">
      <el-input
        v-model="displayFilter"
        size="small"
        class="layer-search"
        placeholder="筛选图层或类型…"
        clearable
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
      <div class="display-actions">
        <el-button size="small" type="primary" title="添加可视化图层" @click="createDialog.open()">
          <el-icon><Plus /></el-icon>
          <span>添加</span>
        </el-button>
        <el-button size="small" :disabled="!selectedDisplay" title="复制选中图层配置到其他同类型话题" @click="createDialog.open(selectedDisplay)">
          <el-icon><CopyDocument /></el-icon>
        </el-button>
        <el-button size="small" :disabled="!selectedDisplay" title="移除选中图层" @click="removeSelectedDisplay">
          <el-icon><Delete /></el-icon>
        </el-button>
      </div>
    </div>

    <!-- D. Layer Cards List -->
    <div class="tree-list">
      <div
        v-for="display in filteredDisplayTopics"
        :key="display.id"
        class="layer-card"
        :class="{
          selected: selectedDisplayId === display.id,
          expanded: display.expanded,
          hidden: !display.visible,
          'has-error': !!display.error && !isSoftWarning(display.error),
          'has-warning': !!display.error && isSoftWarning(display.error)
        }"
      >
        <div
          class="layer-head"
          @click="toggleDisplayExpanded(display)"
        >
          <span class="layer-caret">{{ display.expanded ? '▾' : '▸' }}</span>
          <span class="layer-badge" :class="typeBadgeClass(display.messageType)">
            {{ typeShortLabel(display.messageType) }}
          </span>
          <div class="layer-title-stack" :title="display.name">
            <span class="layer-leaf">{{ topicLeaf(display.name) }}</span>
            <span class="layer-ns">{{ topicNamespace(display.name) }}</span>
          </div>

          <span
            v-if="isPointCloudDisplay(display) && display.visible && display.pointCount"
            class="layer-pts-pill"
            :title="`${display.pointCount.toLocaleString()} 点`"
          >{{ formatPointCount(display.pointCount) }}</span>
          <span
            v-else-if="isPointCloudDisplay(display) && display.visible && display.legend?.palette"
            class="layer-mini-swatch"
            :style="{ background: paletteGradient(display.legend.palette) }"
          ></span>
          <span
            v-if="display.error"
            class="layer-alert-dot"
            :class="{ warning: isSoftWarning(display.error) }"
            :title="display.error"
          ></span>

          <div class="layer-quick-actions" @click.stop>
            <el-button
              class="visibility-button"
              size="small"
              text
              :title="display.visible ? '隐藏图层' : '显示图层'"
              @click.stop="toggleDisplayVisible(display)"
            >
              <el-icon :size="14">
                <View v-if="display.visible" />
                <Hide v-else />
              </el-icon>
            </el-button>
          </div>
        </div>

        <!-- Expanded Property Drawer (100% Chinese) -->
        <div v-if="display.expanded" class="layer-drawer" @click.stop>
          <div v-if="display.error" class="layer-notice" :class="{ warning: isSoftWarning(display.error) }">
            <span>{{ display.error }}</span>
            <el-button
              v-if="missingTfSourceFrame(display)"
              size="small"
              text
              type="primary"
              @click.stop="useDisplaySourceFrame(display)"
            >切换到 {{ missingTfSourceFrame(display) }}</el-button>
          </div>

          <div class="prop-row">
            <span class="prop-label">数据话题</span>
            <el-select
              v-model="display.name"
              :filterable="allowSelectFiltering"
              default-first-option
              size="small"
              @focus="rememberDisplayName(display)"
              @visible-change="onTopicSelectVisibleChange"
              @change="updateDisplayTopic(display)"
            >
              <el-option
                v-for="topic in topicsForDisplay(display)"
                :key="topic.name"
                :label="topic.name"
                :value="topic.name"
              />
            </el-select>
          </div>

          <template v-if="isPointCloudDisplay(display)">
            <div class="prop-row">
              <span class="prop-label">显示模式</span>
              <div class="seg-pills" role="radiogroup" aria-label="点云显示模式">
                <button
                  type="button"
                  class="seg-pill"
                  :class="{ active: !display.config.accumulate }"
                  @click="display.config.accumulate = false; updateDisplayTopic(display)"
                >单帧覆盖</button>
                <button
                  type="button"
                  class="seg-pill"
                  :class="{ active: display.config.accumulate }"
                  @click="display.config.accumulate = true; updateDisplayTopic(display)"
                >增量累积</button>
              </div>
            </div>

            <div v-if="display.config.accumulate" class="prop-row">
              <span class="prop-label">已累积</span>
              <div class="cloud-count-row">
                <span class="mono-num">{{ display.pointCount.toLocaleString() }} 点</span>
                <button
                  type="button"
                  class="mini-action-btn"
                  :disabled="!display.pointCount"
                  @click="emitDisplayTopicChange('clear', display)"
                >清空缓存</button>
              </div>
            </div>

            <div class="prop-row">
              <span class="prop-label">着色方式</span>
              <div class="seg-pills" role="radiogroup" aria-label="点云着色方式">
                <button
                  v-for="mode in colorModeOptions(display)"
                  :key="mode.value"
                  type="button"
                  class="seg-pill"
                  :class="{ active: display.config.colorMode === mode.value }"
                  @click="display.config.colorMode = mode.value; updateDisplayTopic(display)"
                >{{ mode.label }}</button>
              </div>
            </div>

            <div v-if="display.config.colorMode === 'flat'" class="prop-row">
              <span class="prop-label">纯色选取</span>
              <div class="color-picker-row">
                <el-color-picker
                  v-model="display.config.flatColor"
                  size="small"
                  :clearable="false"
                  @change="updateDisplayTopic(display)"
                />
                <span class="mono-hex">{{ display.config.flatColor }}</span>
              </div>
            </div>

            <div v-else-if="display.legend?.palette" class="prop-row">
              <span class="prop-label">色带方案</span>
              <div class="palette-swatches" role="radiogroup" aria-label="点云色带">
                <button
                  type="button"
                  class="palette-chip auto-chip"
                  :class="{ active: !display.config.palette || display.config.palette === 'auto' }"
                  :title="`自动 (${palettes[display.legend.palette]?.label || ''})`"
                  @click="display.config.palette = 'auto'; updateDisplayTopic(display)"
                >自动</button>
                <button
                  v-for="(item, key) in palettes"
                  :key="key"
                  type="button"
                  class="palette-chip"
                  :class="{ active: display.config.palette === key }"
                  :title="item.label"
                  :aria-label="item.label"
                  @click="display.config.palette = key; updateDisplayTopic(display)"
                >
                  <span class="palette-chip-bar" :style="{ background: paletteGradient(key) }"></span>
                </button>
              </div>
            </div>

            <div v-if="display.legend?.reason && display.config.colorMode !== 'flat'" class="cloud-hint">
              {{ display.legend.reason }}，已自动回退为{{ display.legend.label }}
            </div>

            <div v-if="!display.config.accumulate" class="prop-row">
              <span class="prop-label">渲染样式</span>
              <div class="seg-pills" role="radiogroup" aria-label="渲染样式">
                <button
                  type="button"
                  class="seg-pill"
                  :class="{ active: display.config.renderStyle !== 'boxes' }"
                  @click="display.config.renderStyle = 'points'; updateDisplayTopic(display)"
                >散点</button>
                <button
                  type="button"
                  class="seg-pill"
                  :class="{ active: display.config.renderStyle === 'boxes' }"
                  @click="display.config.renderStyle = 'boxes'; updateDisplayTopic(display)"
                >体素方块</button>
              </div>
            </div>

            <div v-if="display.config.accumulate || display.config.renderStyle !== 'boxes'" class="prop-row">
              <span class="prop-label">点尺寸</span>
              <div class="slim-slider">
                <el-slider
                  v-model="display.config.pointSize"
                  :min="0.01"
                  :max="1"
                  :step="0.01"
                  @input="updateDisplayTopic(display)"
                />
                <span class="slider-val">{{ Number(display.config.pointSize || 0.03).toFixed(2) }}</span>
              </div>
            </div>

            <div v-else class="prop-row">
              <span class="prop-label">体素尺寸</span>
              <div class="slim-slider">
                <el-slider
                  v-model="display.config.boxSize"
                  :min="0.01"
                  :max="1"
                  :step="0.01"
                  @input="updateDisplayTopic(display)"
                />
                <span class="slider-val">{{ Number(display.config.boxSize || 0.05).toFixed(2) }}</span>
              </div>
            </div>

            <div class="prop-row prop-row--toggles">
              <label class="inline-switch">
                <span>稀疏采样</span>
                <el-switch
                  v-model="display.config.sparse"
                  size="small"
                  @change="updateDisplayTopic(display)"
                />
              </label>
              <div v-if="display.config.sparse" class="inline-step">
                <span>隔</span>
                <el-input-number
                  v-model="display.config.sampleStep"
                  :min="2"
                  :max="32"
                  :step="1"
                  controls-position="right"
                  size="small"
                  @change="updateDisplayTopic(display)"
                />
                <span>点</span>
              </div>
            </div>
          </template>

          <template v-if="isPathDisplay(display)">
            <div class="prop-row">
              <span class="prop-label">线宽</span>
              <div class="slim-slider">
                <el-slider
                  v-model="display.config.lineWidth"
                  :min="1"
                  :max="20"
                  :step="1"
                  @input="updateDisplayTopic(display)"
                />
                <span class="slider-val">{{ display.config.lineWidth }} px</span>
              </div>
            </div>
            <div class="prop-row">
              <span class="prop-label">线条颜色</span>
              <div class="color-picker-row">
                <el-color-picker
                  v-model="display.config.color"
                  size="small"
                  @change="updateDisplayTopic(display)"
                />
                <span class="mono-hex">{{ display.config.color || '默认' }}</span>
              </div>
            </div>
          </template>

          <template v-if="isMarkerArrayDisplay(display)">
            <div class="prop-row">
              <span class="prop-label">覆盖颜色</span>
              <div class="color-picker-row">
                <el-color-picker
                  v-model="display.config.color"
                  clearable
                  size="small"
                  @change="updateDisplayTopic(display)"
                />
                <span class="mono-hex">{{ display.config.color || '保持原色' }}</span>
              </div>
            </div>
            <div class="prop-row">
              <span class="prop-label">不透明度</span>
              <div class="slim-slider">
                <el-slider
                  v-model="display.config.opacity"
                  :min="0"
                  :max="1"
                  :step="0.05"
                  @input="updateDisplayTopic(display)"
                />
                <span class="slider-val">{{ Math.round((display.config.opacity ?? 1) * 100) }}%</span>
              </div>
            </div>
          </template>

          <div class="drawer-footer">
            <button type="button" class="drawer-link-btn" @click.stop="createDialog.open(display)">
              <el-icon :size="12"><CopyDocument /></el-icon>
              <span>复制到其他话题</span>
            </button>
            <button type="button" class="drawer-link-btn danger" @click.stop="removeDisplayTopic(display)">
              <el-icon :size="12"><Delete /></el-icon>
              <span>移除图层</span>
            </button>
          </div>
        </div>
      </div>

      <div v-if="displayTopics.length === 0" class="empty-displays">
        <div class="empty-icon">◇</div>
        <strong>尚未添加可视化图层</strong>
        <span>点击上方「添加」或按 <kbd>Ctrl+K</kbd> 搜索话题</span>
      </div>
      <div v-else-if="filteredDisplayTopics.length === 0" class="empty-displays">
        <span>未找到匹配「{{ displayFilter }}」的图层</span>
      </div>
    </div>

    <DisplayDialog
      ref="createDialog"
      :used-topics="usedTopicNames"
      :available-topics="availableTopics"
      :is-loading-topics="isLoadingTopics"
      :allow-select-filtering="allowSelectFiltering"
      :refresh="loadAvailableTopics"
      @add="addDisplayTopic"
    />
  </div>
</template>

<script>
import { computed, ref, watch } from 'vue'
import { Plus, CopyDocument, Delete, View, Hide, Search } from '@element-plus/icons-vue'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { flightIndicators, flightTopics, setFlightTopic } from '../../composables/flightTelemetryTopics'
import DisplayDialog from './DisplayDialog.vue'
import { useDisplayEditor } from '../../composables/useDisplayEditor.js'
import { shouldUseNonTypingSelect } from '../../utils/inputCapabilities'
import { paletteGradient, palettes } from '../../utils/pointCloudColors.js'
import {
  sourceFrameFromMissingTfError,
  sourceFramesFromDisplayErrors,
  topicsMatchingMessageType
} from '../../utils/topicCompatibility'

export default {
  name: 'TopicConfigPanel',
  components: {
    DisplayDialog,
    Plus,
    CopyDocument,
    Delete,
    View,
    Hide,
    Search
  },
  props: {
    displays: { type: Array, default: () => [] },
    frameIds: { type: Array, default: () => [] },
    positionSettings: {
      type: Object,
      default: () => ({
        odomTopic: '',
        showRobotModel: false,
        showTrajectory: true,
        trajectoryLength: 100
      })
    }
  },
  emits: [
    'display-topic-change',
    'fixed-frame-change',
    'follow-frame-change',
    'odom-topic-change',
    'position-settings-change',
    'active-legend-change',
    'topics-loaded'
  ],
  setup(props, { emit, expose }) {
    const connection = useConnectionStore()
    const allowSelectFiltering = !shouldUseNonTypingSelect()
    const availableTopics = ref([])
    const displayFilter = ref('')
    const isLoadingTopics = ref(false)
    const fixedFrame = ref('map')
    const followFrame = ref('')
    const vehicleExpanded = ref(false)
    const odomTopic = ref('')
    const showRobotModel = ref(false)
    const showTrajectory = ref(true)
    const trajectoryLength = ref(100)
    const createDialog = ref(null)

    const editor = useDisplayEditor(props, emit, availableTopics)
    const { displayTopics, applyDisplays, getDisplays, setDisplayStatus } = editor

    const formatPointCount = (count) => {
      if (!count) return ''
      if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`
      if (count >= 1000) return `${(count / 1000).toFixed(1)}k`
      return String(count)
    }

    const topicLeaf = (name = '') => {
      const parts = String(name).split('/').filter(Boolean)
      return parts.length ? parts[parts.length - 1] : name
    }

    const topicNamespace = (name = '') => {
      const parts = String(name).split('/').filter(Boolean)
      if (parts.length <= 1) return '/'
      return '/' + parts.slice(0, -1).join('/')
    }

    const typeShortLabel = (messageType = '') => {
      if (messageType.includes('PointCloud')) return '点云'
      if (messageType.includes('Marker')) return '标记'
      if (messageType.includes('PositionCommand')) return '指令'
      if (messageType.includes('Path')) return '路径'
      if (messageType.includes('LaserScan')) return '雷达'
      if (messageType.includes('Odometry')) return '里程'
      if (messageType.includes('Pose')) return '位姿'
      return (messageType.split('/').pop() || '图层').slice(0, 4)
    }

    const typeBadgeClass = (messageType = '') => {
      if (messageType.includes('PointCloud')) return 'kind-cloud'
      if (messageType.includes('Marker')) return 'kind-marker'
      if (messageType.includes('Path') || messageType.includes('PositionCommand')) return 'kind-path'
      if (messageType.includes('LaserScan')) return 'kind-scan'
      if (messageType.includes('Odometry') || messageType.includes('Pose')) return 'kind-pose'
      return 'kind-other'
    }

    const isSoftWarning = (error = '') => String(error).includes('暂不支持')

    const colorModeOptions = (display) => [
      { value: 'auto', label: '自动' },
      { value: 'height', label: '高度' },
      { value: 'intensity', label: '强度' },
      ...(display.config.accumulate ? [{ value: 'time', label: '时间' }] : []),
      { value: 'flat', label: '纯色' }
    ]

    const odomShortName = computed(() => odomTopic.value ? topicLeaf(odomTopic.value) : '')

    const filteredDisplayTopics = computed(() => {
      const q = displayFilter.value.trim().toLowerCase()
      if (!q) return displayTopics.value
      return displayTopics.value.filter(d =>
        d.name.toLowerCase().includes(q) ||
        d.messageType.toLowerCase().includes(q) ||
        typeShortLabel(d.messageType).includes(q)
      )
    })

    const usedTopicNames = computed(() => new Set(displayTopics.value.map(display => display.name)))
    const topicsForDisplay = display =>
      topicsMatchingMessageType(availableTopics.value, display?.messageType)
        .filter(topic => topic.name === display.name || !usedTopicNames.value.has(topic.name))
    const availableOdomTopics = computed(() =>
      topicsMatchingMessageType(availableTopics.value, 'nav_msgs/msg/Odometry')
    )
    const selectableFrameIds = computed(() => [...new Set([
      fixedFrame.value,
      ...props.frameIds,
      ...sourceFramesFromDisplayErrors(displayTopics.value)
    ].filter(Boolean))].sort((left, right) => left.localeCompare(right)))

    const loadAvailableTopics = async () => {
      if (!connection.isConnected || isLoadingTopics.value) return
      isLoadingTopics.value = true
      try {
        const topics = await connection.getTopics()
        if (!connection.isConnected) return
        availableTopics.value = topics.filter(topic => topic.name).map(topic => ({
          name: topic.name,
          messageType: topic.message_type || topic.messageType || 'unknown'
        })).sort((a, b) => a.name.localeCompare(b.name))
        emit('topics-loaded', availableTopics.value)
        for (const item of flightIndicators) {
          const name = flightTopics[item.key]
          if (name) setFlightTopic(item, name, availableTopics.value)
        }
      } finally {
        isLoadingTopics.value = false
      }
    }

    const updateFixedFrame = () => emit('fixed-frame-change', fixedFrame.value || 'map')
    const updateFollowFrame = (frameId) => {
      followFrame.value = typeof frameId === 'string' ? frameId : ''
      emit('follow-frame-change', followFrame.value)
    }

    const normalizeTrajectoryLength = (value) => {
      const numericValue = Number(value)
      return Math.max(10, Math.min(100, Number.isFinite(numericValue) ? Math.round(numericValue) : 100))
    }

    const updatePositionSettings = () => {
      trajectoryLength.value = normalizeTrajectoryLength(trajectoryLength.value)
      emit('position-settings-change', {
        showRobotModel: Boolean(odomTopic.value && showRobotModel.value),
        showTrajectory: showTrajectory.value === true,
        trajectoryLength: trajectoryLength.value
      })
    }

    const updateOdomTopic = () => {
      odomTopic.value = typeof odomTopic.value === 'string' ? odomTopic.value.trim() : ''
      if (!odomTopic.value) showRobotModel.value = false
      emit('odom-topic-change', odomTopic.value)
      updatePositionSettings()
    }

    const onTopicSelectVisibleChange = (visible) => {
      if (visible) loadAvailableTopics()
    }

    const setFixedFrameSilently = (frameId) => { fixedFrame.value = frameId || 'map' }
    const setFixedFrame = (frameId) => {
      fixedFrame.value = frameId || 'map'
      updateFixedFrame()
    }
    const missingTfSourceFrame = display => sourceFrameFromMissingTfError(display?.error)
    const useDisplaySourceFrame = display => {
      const sourceFrame = missingTfSourceFrame(display)
      if (sourceFrame) setFixedFrame(sourceFrame)
    }
    const setFollowFrameSilently = (frameId) => { followFrame.value = frameId || '' }

    watch(
      () => props.positionSettings,
      (settings = {}) => {
        odomTopic.value = typeof settings.odomTopic === 'string' ? settings.odomTopic : ''
        showRobotModel.value = settings.showRobotModel === true && Boolean(odomTopic.value)
        showTrajectory.value = settings.showTrajectory !== false
        trajectoryLength.value = normalizeTrajectoryLength(settings.trajectoryLength)
      },
      { deep: true, immediate: true }
    )

    expose({
      applyDisplays,
      getDisplays,
      setFixedFrame,
      setFixedFrameSilently,
      setFollowFrameSilently,
      setDisplayStatus,
      addDisplayTopic: editor.addDisplayTopic,
      openCreateDialog: () => createDialog.value?.open?.(),
      getAvailableTopics: () => availableTopics.value
    })

    const activeCloudLegend = computed(() => {
      const hit = displayTopics.value.find(d => d.visible && d.messageType?.includes('PointCloud2') && d.legend?.palette)
      if (!hit) return null
      return {
        topic: hit.name,
        label: hit.legend.label,
        left: hit.legend.left,
        right: hit.legend.right,
        palette: hit.legend.palette,
        gradient: paletteGradient(hit.legend.palette),
        pointCount: hit.pointCount || 0
      }
    })
    watch(activeCloudLegend, (legend) => emit('active-legend-change', legend), { immediate: true, deep: true })

    watch(() => connection.isConnected, connected => {
      if (connected) loadAvailableTopics()
      else {
        availableTopics.value = []
        emit('topics-loaded', [])
      }
    }, { immediate: true })

    return {
      allowSelectFiltering,
      availableTopics,
      displayFilter,
      filteredDisplayTopics,
      ...editor,
      createDialog,
      availableOdomTopics,
      fixedFrame,
      followFrame,
      vehicleExpanded,
      odomTopic,
      odomShortName,
      showRobotModel,
      showTrajectory,
      trajectoryLength,
      selectableFrameIds,
      usedTopicNames,
      topicsForDisplay,
      isLoadingTopics,
      formatPointCount,
      topicLeaf,
      topicNamespace,
      typeShortLabel,
      typeBadgeClass,
      isSoftWarning,
      colorModeOptions,
      palettes,
      paletteGradient,
      updateFixedFrame,
      updateFollowFrame,
      updateOdomTopic,
      updatePositionSettings,
      loadAvailableTopics,
      onTopicSelectVisibleChange,
      missingTfSourceFrame,
      useDisplaySourceFrame
    }
  }
}
</script>

<style scoped>
.layers-panel {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 2px 0;
  color: var(--text-primary);
}

/* A. Frame Card */
.frame-card {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 9px 10px;
  border-radius: 12px;
  background: var(--surface-card);
  border: 1px solid var(--border-muted);
  flex: 0 0 auto;
}

.frame-field {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.frame-label {
  font-size: 10.5px;
  font-weight: 500;
  color: var(--text-muted);
  letter-spacing: 0.02em;
}

/* B. Vehicle & Trajectory Micro-Card */
.vehicle-card {
  flex: 0 0 auto;
  border-radius: 12px;
  background: var(--surface-card);
  border: 1px solid var(--border-muted);
  overflow: hidden;
}

.vehicle-summary {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  gap: 7px;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.14s ease;
}

.vehicle-summary:hover {
  background: var(--bg-hover);
}

.card-caret {
  font-size: 10px;
  color: var(--text-muted);
  width: 10px;
}

.vehicle-title {
  flex: 0 0 auto;
}

.vehicle-odom-tag {
  margin-left: auto;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--neutral-05);
  border: 1px solid var(--border-muted);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 10px;
}

.mini-flags {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.flag-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--neutral-20);
}

.flag-dot.on {
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.flag-dot.traj.on {
  background: var(--success);
  box-shadow: 0 0 0 2px var(--success-soft);
}

.vehicle-body {
  display: grid;
  gap: 8px;
  padding: 8px 10px 10px;
  border-top: 1px solid var(--border-muted);
  background: var(--surface-field);
}

/* C. Layers Toolbar */
.layers-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}

.layer-search {
  flex: 1;
  min-width: 0;
}

.display-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.display-actions :deep(.el-button) {
  min-height: 30px;
  height: 30px;
  padding: 0 8px;
  margin-left: 0 !important;
}

.display-actions :deep(.el-button--primary .el-icon) {
  margin-right: 3px;
}

/* D. Layer Cards */
.tree-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 2px;
}

.layer-card {
  border-radius: 12px;
  background: var(--surface-card);
  border: 1px solid var(--border-muted);
  overflow: hidden;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.layer-card:hover {
  border-color: var(--border-strong);
}

.layer-card.selected {
  border-color: var(--accent-strong-30);
}

.layer-card.hidden {
  opacity: 0.6;
}

.layer-card.has-error {
  border-color: color-mix(in srgb, var(--danger) 42%, transparent);
}

.layer-card.has-warning {
  border-color: color-mix(in srgb, var(--warning) 36%, transparent);
}

.layer-head {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 46px;
  padding: 6px 6px 6px 11px;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.layer-head:hover {
  background: var(--bg-hover);
}

.layer-card.selected .layer-head {
  background: color-mix(in srgb, var(--accent-soft) 55%, transparent);
}

.layer-caret {
  font-size: 10px;
  color: var(--text-muted);
  width: 10px;
  flex: 0 0 10px;
  text-align: center;
}

.layer-badge {
  flex: 0 0 auto;
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  background: var(--neutral-10);
  color: var(--text-secondary);
}

.layer-badge.kind-cloud {
  background: var(--viz-cyan-20);
  color: var(--viz-cyan);
}

.layer-badge.kind-marker {
  background: var(--viz-purple-20);
  color: var(--viz-purple);
}

.layer-badge.kind-path {
  background: var(--viz-green-20);
  color: var(--viz-green);
}

.layer-badge.kind-scan {
  background: var(--viz-pink-20);
  color: var(--viz-pink);
}

.layer-badge.kind-pose {
  background: var(--viz-orange-20);
  color: var(--viz-orange);
}

.layer-title-stack {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.layer-leaf {
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.layer-ns {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.layer-pts-pill {
  flex: 0 0 auto;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 1px 6px;
  border-radius: 999px;
}

.layer-mini-swatch {
  flex: 0 0 auto;
  width: 22px;
  height: 6px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.25);
}

.layer-alert-dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--danger);
}

.layer-alert-dot.warning {
  background: var(--warning);
}

.layer-quick-actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
}

.visibility-button {
  width: 28px;
  height: 28px;
  min-width: 28px;
  min-height: 28px;
  padding: 0;
  border-radius: 7px;
  border: 0 !important;
  background: transparent !important;
  color: var(--text-secondary);
}

.visibility-button:hover {
  background: var(--bg-active) !important;
  color: var(--text-primary);
}

/* Expanded Property Drawer */
.layer-drawer {
  display: grid;
  gap: 8px;
  padding: 10px 11px 9px;
  border-top: 1px solid var(--border-muted);
  background: var(--surface-field);
}

.layer-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
  padding: 6px 9px;
  border-radius: 8px;
  background: var(--danger-surface);
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  color: var(--danger);
  font-size: 11px;
  line-height: 1.4;
}

.layer-notice.warning {
  background: var(--warning-soft);
  border-color: color-mix(in srgb, var(--warning) 30%, transparent);
  color: var(--warning);
}

.prop-row {
  display: grid;
  grid-template-columns: 60px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  min-height: 28px;
}

.prop-row--toggles {
  grid-template-columns: 1fr auto;
  gap: 10px;
}

.prop-label {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
}

.inline-switch {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: var(--text-secondary);
  cursor: pointer;
}

.inline-step {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-secondary);
}

.inline-step :deep(.el-input-number) {
  width: 66px;
}

.seg-pills {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--surface-field);
  border: 1px solid var(--border);
  overflow-x: auto;
}

.seg-pill {
  flex: 1 1 0;
  min-height: 24px;
  padding: 2px 5px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.seg-pill:hover {
  color: var(--text-primary);
}

.seg-pill.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.palette-swatches {
  display: grid;
  grid-template-columns: auto repeat(5, minmax(0, 1fr));
  gap: 4px;
  align-items: center;
}

.palette-chip {
  height: 22px;
  padding: 2px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-field);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.palette-chip.auto-chip {
  padding: 0 7px;
  font-size: 10.5px;
  color: var(--text-secondary);
  font-weight: 500;
}

.palette-chip.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
  color: var(--accent);
}

.palette-chip-bar {
  width: 100%;
  height: 100%;
  border-radius: 3px;
}

.slim-slider {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 50px;
  align-items: center;
  gap: 10px;
}

.slider-val {
  text-align: right;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  color: var(--text-primary);
  padding: 2px 5px;
  border-radius: 6px;
  background: var(--surface-field);
  border: 1px solid var(--border-muted);
  white-space: nowrap;
}

.color-picker-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mono-hex {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-secondary);
}

.cloud-count-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mono-num {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text-primary);
}

.mini-action-btn {
  height: 24px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  color: var(--text-secondary);
  font-size: 11px;
  cursor: pointer;
}

.mini-action-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.mini-action-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.cloud-hint {
  font-size: 10.5px;
  color: var(--text-muted);
  padding-left: 68px;
}

.drawer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 6px;
  border-top: 1px solid var(--border-muted);
}

.drawer-link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font-size: 11px;
  padding: 3px 6px;
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.14s ease, background-color 0.14s ease;
}

.drawer-link-btn:hover {
  color: var(--accent);
  background: var(--accent-soft);
}

.drawer-link-btn.danger:hover {
  color: var(--danger);
  background: var(--danger-soft);
}

.empty-displays {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 32px 16px;
  color: var(--text-muted);
  font-size: 11.5px;
  text-align: center;
  background: var(--surface-card);
  border: 1px dashed var(--border);
  border-radius: 12px;
}

.empty-displays strong {
  color: var(--text-secondary);
  font-size: 12.5px;
}

.empty-icon {
  font-size: 20px;
  color: var(--accent);
  opacity: 0.65;
}

.empty-displays kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--neutral-10);
}
</style>
