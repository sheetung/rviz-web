<template>
  <div class="topic-config-panel">
    <section class="displays-tree">
      <div class="display-filter">
        <el-input
          v-model="displayFilter"
          size="small"
          placeholder="搜索已添加话题或类型…"
          clearable
        />
      </div>
      <div class="tree-list">
        <div
          class="tree-row global-row"
          :class="{ selected: selectedDisplayId === 'global' }"
          @click="toggleGlobalOptions"
        >
          <span class="tree-caret">{{ globalExpanded ? '▾' : '▸' }}</span>
          <span class="status-dot ok"></span>
          <span class="tree-label">Global Options</span>
          <span class="tree-value">{{ fixedFrame || 'map' }}</span>
        </div>

        <template v-if="globalExpanded">
        <div class="property-row global-property">
          <span>Fixed Frame</span>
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

        <div class="property-row global-property">
          <span>Follow Frame</span>
          <el-select
            :model-value="followFrame"
            :empty-values="[null, undefined]"
            :filterable="allowSelectFiltering"
            placeholder="None"
            size="small"
            @update:model-value="updateFollowFrame"
          >
            <el-option label="None" value="" />
            <el-option
              v-for="frameId in selectableFrameIds"
              :key="frameId"
              :label="frameId"
              :value="frameId"
            />
          </el-select>
        </div>

        <div class="property-row global-property read-only">
          <span>Frame Rate</span>
          <span>30</span>
        </div>

        <div class="property-row global-property">
          <span>Odom Topic</span>
          <el-select
            v-model="odomTopic"
            :filterable="allowSelectFiltering"
            clearable
            placeholder="选择 Odom 话题"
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

        <div class="property-row global-property">
          <span>无人机模型</span>
          <el-checkbox
            v-model="showRobotModel"
            class="global-toggle"
            :disabled="!odomTopic"
            @change="updatePositionSettings"
          >
            显示
          </el-checkbox>
        </div>

        <div class="property-row global-property">
          <span>轨迹</span>
          <el-checkbox
            v-model="showTrajectory"
            class="global-toggle"
            @change="updatePositionSettings"
          >
            显示
          </el-checkbox>
        </div>

        <div class="property-row global-property">
          <span>轨迹长度</span>
          <div class="display-setting-control">
            <el-slider
              v-model="trajectoryLength"
              :min="10"
              :max="100"
              :step="1"
              :disabled="!showTrajectory"
              @input="updatePositionSettings"
            />
            <el-input-number
              v-model="trajectoryLength"
              :min="10"
              :max="100"
              :step="1"
              :disabled="!showTrajectory"
              controls-position="right"
              size="small"
              @change="updatePositionSettings"
            />
          </div>
        </div>

        <button
          type="button"
          class="subgroup-toggle"
          :aria-expanded="telemetryExpanded"
          @click="telemetryExpanded = !telemetryExpanded"
        >
          <span>{{ telemetryExpanded ? '▾' : '▸' }}</span>
          <span>飞控遥测 · 语音</span>
        </button>

        <template v-if="telemetryExpanded">
          <div v-for="item in flightIndicators" :key="item.key" class="property-row global-property">
            <span>{{ item.label }}话题</span>
            <el-select
              :model-value="flightTopics[item.key]"
              @update:model-value="name => setFlightTopic(item, name, availableTopics)"
              :filterable="allowSelectFiltering"
              :aria-label="`${item.label}话题`"
              clearable
              placeholder="选择话题"
              size="small"
              @visible-change="onTopicSelectVisibleChange"
            >
              <el-option v-for="name in flightTopicOptions(item, availableTopics)" :key="name" :value="name" />
            </el-select>
          </div>

          <div class="property-row global-property">
            <span>语音播报</span>
            <div class="display-setting-control">
              <el-switch v-model="flightVoiceEnabled" :disabled="!flightVoiceSupported" aria-label="飞控语音播报" />
              <span v-if="!flightVoiceSupported">浏览器不支持</span>
            </div>
          </div>
        </template>
        </template>

        <template v-for="display in filteredDisplayTopics" :key="display.id">
          <div
            class="tree-row display-row"
            :class="{
              selected: selectedDisplayId === display.id,
              disabled: !display.visible,
              'has-error': !!display.error,
              'is-ok': display.visible && !display.error && !display.notice
            }"
            @click="toggleDisplayExpanded(display)"
          >
            <span class="tree-caret">{{ display.expanded ? '▾' : '▸' }}</span>
            <span
              class="status-dot"
              :class="{ ok: display.visible && !display.error && !display.notice, error: !!display.error, muted: !display.visible }"
              :title="display.visible ? display.error || display.notice || '正常' : '已隐藏'"
            ></span>
            <span class="display-kind">{{ displayTypeLabel(display.messageType) }}</span>
            <span class="tree-label">{{ displayLabel(display) }}</span>
            <span
              v-if="isPointCloudDisplay(display) && display.visible && display.pointCount"
              class="display-pts-badge"
              :title="`${display.pointCount.toLocaleString()} 点`"
            >{{ formatPointCount(display.pointCount) }}</span>
            <span
              v-else-if="isPointCloudDisplay(display) && display.legend?.palette"
              class="display-mini-swatch"
              :style="{ background: paletteGradient(display.legend.palette) }"
            ></span>
            <el-button
              class="visibility-button"
              size="small"
              text
              @click.stop="toggleDisplayVisible(display)"
            >
              <el-icon>
                <View v-if="display.visible" />
                <Hide v-else />
              </el-icon>
            </el-button>
          </div>

          <div
            v-if="display.expanded"
            class="property-row display-property"
            @click.stop
          >
            <span>Topic</span>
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

          <div v-if="display.expanded && display.error" class="display-error">
            <span>{{ display.error }}</span>
            <el-button
              v-if="missingTfSourceFrame(display)"
              size="small"
              text
              type="primary"
              @click.stop="useDisplaySourceFrame(display)"
            >
              切换到 {{ missingTfSourceFrame(display) }}
            </el-button>
          </div>

          <div
            v-if="display.expanded && isPointCloudDisplay(display)"
            class="property-row display-property"
            @click.stop
          >
            <span>显示模式</span>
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

          <div
            v-if="display.expanded && isPointCloudDisplay(display) && display.config.accumulate"
            class="property-row display-property"
            @click.stop
          >
            <span>已累积</span>
            <div class="cloud-count">
              <span>{{ display.pointCount.toLocaleString() }} 点</span>
              <el-button
                size="small"
                :disabled="!display.pointCount"
                @click="emitDisplayTopicChange('clear', display)"
              >清空</el-button>
            </div>
          </div>
          <template v-if="display.expanded && isPointCloudDisplay(display)">
            <div class="property-row display-property">
              <span>着色方式</span>
              <div class="seg-pills seg-pills--wrap" role="radiogroup" aria-label="点云着色方式">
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
            <div v-if="display.config.colorMode === 'flat'" class="property-row display-property">
              <span>颜色</span>
              <el-color-picker
                v-model="display.config.flatColor"
                size="small"
                :clearable="false"
                @change="updateDisplayTopic(display)"
              />
            </div>
            <div v-else-if="display.legend?.palette" class="property-row display-property">
              <span>色带</span>
              <el-select
                v-model="display.config.palette"
                aria-label="点云色带"
                size="small"
                @change="updateDisplayTopic(display)"
              >
                <el-option :label="'自动 · ' + palettes[display.legend.palette].label" value="auto" />
                <el-option v-for="(item, key) in palettes" :key="key" :label="item.label" :value="key">
                  <div class="palette-option">
                    {{ item.label }}
                    <span class="palette-strip" :style="{ background: paletteGradient(key) }"></span>
                  </div>
                </el-option>
              </el-select>
            </div>
            <div
              v-if="display.legend && display.config.colorMode !== 'flat'"
              class="property-row display-property cloud-legend"
            >
              <span>{{ display.legend.label }}</span>
              <div v-if="display.legend.palette" class="palette-scale">
                <span>{{ display.legend.left }}</span>
                <span
                  class="palette-strip"
                  :style="{ background: paletteGradient(display.legend.palette) }"
                  :title="palettes[display.legend.palette].label"
                ></span>
                <span>{{ display.legend.right }}</span>
              </div>
              <span v-else>保留点云颜色</span>
              <span v-if="display.legend.reason" class="cloud-hint">
                {{ display.legend.reason }}，已使用{{ display.legend.label }}
              </span>
            </div>
          </template>
          <div
            v-if="display.expanded && isPointCloudDisplay(display) && !display.config.accumulate"
            class="property-row display-property"
            @click.stop
          >
            <span>Render Style</span>
            <div class="seg-pills" role="radiogroup" aria-label="Render Style">
              <button
                type="button"
                class="seg-pill"
                :class="{ active: display.config.renderStyle !== 'boxes' }"
                @click="display.config.renderStyle = 'points'; updateDisplayTopic(display)"
              >Points</button>
              <button
                type="button"
                class="seg-pill"
                :class="{ active: display.config.renderStyle === 'boxes' }"
                @click="display.config.renderStyle = 'boxes'; updateDisplayTopic(display)"
              >Boxes</button>
            </div>
          </div>

          <div
            v-if="display.expanded && isPointCloudDisplay(display) && (display.config.accumulate || display.config.renderStyle === 'points')"
            class="property-row display-property"
            @click.stop
          >
            <span>Point Size</span>
            <div class="display-setting-control">
              <el-slider
                v-model="display.config.pointSize"
                :min="0.01"
                :max="1"
                :step="0.01"
                @input="updateDisplayTopic(display)"
              />
              <el-input-number
                v-model="display.config.pointSize"
                :min="0.01"
                :max="1"
                :step="0.01"
                :precision="2"
                controls-position="right"
                size="small"
                @change="updateDisplayTopic(display)"
              />
            </div>
          </div>

          <div
            v-if="display.expanded && isPointCloudDisplay(display) && !display.config.accumulate && display.config.renderStyle === 'boxes'"
            class="property-row display-property"
            @click.stop
          >
            <span>Box Size</span>
            <div class="display-setting-control">
              <el-slider
                v-model="display.config.boxSize"
                :min="0.01"
                :max="1"
                :step="0.01"
                @input="updateDisplayTopic(display)"
              />
              <el-input-number
                v-model="display.config.boxSize"
                :min="0.01"
                :max="1"
                :step="0.01"
                :precision="2"
                controls-position="right"
                size="small"
                @change="updateDisplayTopic(display)"
              />
            </div>
          </div>

          <div
            v-if="display.expanded && isPointCloudDisplay(display)"
            class="property-row display-property"
            @click.stop
          >
            <span>稀疏显示</span>
            <el-checkbox
              v-model="display.config.sparse"
              class="display-toggle"
              @change="updateDisplayTopic(display)"
            >
              启用
            </el-checkbox>
          </div>

          <div
            v-if="display.expanded && isPointCloudDisplay(display) && display.config.sparse"
            class="property-row display-property"
            @click.stop
          >
            <span>采样间隔</span>
            <div class="display-setting-control">
              <el-slider
                v-model="display.config.sampleStep"
                :min="2"
                :max="32"
                :step="1"
                @input="updateDisplayTopic(display)"
              />
              <el-input-number
                v-model="display.config.sampleStep"
                :min="2"
                :max="32"
                :step="1"
                controls-position="right"
                size="small"
                @change="updateDisplayTopic(display)"
              />
            </div>
          </div>

          <div
            v-if="display.expanded && isPathDisplay(display)"
            class="property-row display-property"
            @click.stop
          >
            <span>Line Width</span>
            <div class="display-setting-control">
              <el-slider
                v-model="display.config.lineWidth"
                :min="1"
                :max="20"
                :step="1"
                @input="updateDisplayTopic(display)"
              />
              <el-input-number
                v-model="display.config.lineWidth"
                :min="1"
                :max="20"
                :step="1"
                controls-position="right"
                size="small"
                @change="updateDisplayTopic(display)"
              />
            </div>
          </div>

          <div
            v-if="display.expanded && isPathDisplay(display)"
            class="property-row display-property"
            @click.stop
          >
            <span>Color</span>
            <el-color-picker
              v-model="display.config.color"
              size="small"
              @change="updateDisplayTopic(display)"
            />
          </div>

          <div
            v-if="display.expanded && isMarkerArrayDisplay(display)"
            class="property-row display-property"
            @click.stop
          >
            <span>Color</span>
            <el-color-picker
              v-model="display.config.color"
              clearable
              size="small"
              @change="updateDisplayTopic(display)"
            />
          </div>

          <div
            v-if="display.expanded && isMarkerArrayDisplay(display)"
            class="property-row display-property"
            @click.stop
          >
            <span>Opacity</span>
            <div class="display-setting-control">
              <el-slider
                v-model="display.config.opacity"
                :min="0"
                :max="1"
                :step="0.05"
                @input="updateDisplayTopic(display)"
              />
              <el-input-number
                v-model="display.config.opacity"
                :min="0"
                :max="1"
                :step="0.05"
                :precision="2"
                controls-position="right"
                size="small"
                @change="updateDisplayTopic(display)"
              />
            </div>
          </div>
        </template>

        <div v-if="displayTopics.length === 0" class="empty-displays">
          没有显示项
        </div>
      </div>

      <div class="display-actions">
        <el-button size="small" @click="createDialog.open()">
          <el-icon><Plus /></el-icon>
          Add
        </el-button>
        <el-button size="small" :disabled="!selectedDisplay" title="复制显示配置到其他同类型话题" @click="createDialog.open(selectedDisplay)">
          <el-icon><CopyDocument /></el-icon>
          Duplicate
        </el-button>
        <el-button size="small" :disabled="!selectedDisplay" @click="removeSelectedDisplay">
          <el-icon><Delete /></el-icon>
          Remove
        </el-button>
      </div>
    </section>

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
import { Plus, CopyDocument, Delete, View, Hide } from '@element-plus/icons-vue'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { flightIndicators, flightTopics, flightTopicOptions, setFlightTopic, flightVoiceEnabled, flightVoiceSupported } from '../../composables/flightTelemetryTopics'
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
    Hide
  },
  props: {
    displays: {
      type: Array,
      default: () => []
    },
    frameIds: {
      type: Array,
      default: () => []
    },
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
    'active-legend-change'
  ],
  setup(props, { emit, expose }) {
    const connection = useConnectionStore()
    const allowSelectFiltering = !shouldUseNonTypingSelect()
    const availableTopics = ref([])
    const displayFilter = ref('')
    const isLoadingTopics = ref(false)
    const fixedFrame = ref('map')
    const followFrame = ref('')
    const globalExpanded = ref(true)
    const telemetryExpanded = ref(false)
    const formatPointCount = (count) => {
      if (!count) return ''
      if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`
      if (count >= 1000) return `${(count / 1000).toFixed(1)}k`
      return String(count)
    }
    const colorModeOptions = (display) => [
      { value: 'auto', label: '自动' },
      { value: 'height', label: '高度' },
      { value: 'intensity', label: '强度' },
      ...(display.config.accumulate ? [{ value: 'time', label: '时间' }] : []),
      { value: 'flat', label: '固定' }
    ]
    const odomTopic = ref('')
    const showRobotModel = ref(false)
    const showTrajectory = ref(true)
    const trajectoryLength = ref(100)
    const createDialog = ref(null)
    const editor = useDisplayEditor(props, emit, availableTopics)
    const { displayTopics, selectedDisplayId, applyDisplays, getDisplays, setDisplayStatus } = editor
    const filteredDisplayTopics = computed(() => {
      const q = displayFilter.value.trim().toLowerCase()
      if (!q) return displayTopics.value
      return displayTopics.value.filter(d =>
        d.name.toLowerCase().includes(q) || d.messageType.toLowerCase().includes(q)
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
        // Rediscover the actual type if the same name now has a new publisher.
        for (const item of flightIndicators) {
          const name = flightTopics[item.key]
          if (name) setFlightTopic(item, name, availableTopics.value)
        }
      } finally {
        isLoadingTopics.value = false
      }
    }

    const updateFixedFrame = () => {
      emit('fixed-frame-change', fixedFrame.value || 'map')
    }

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
      if (visible) {
        loadAvailableTopics()
      }
    }

    const toggleGlobalOptions = () => {
      selectedDisplayId.value = 'global'
      globalExpanded.value = !globalExpanded.value
    }

    const setFixedFrameSilently = (frameId) => {
      fixedFrame.value = frameId || 'map'
    }

    const setFixedFrame = (frameId) => {
      fixedFrame.value = frameId || 'map'
      updateFixedFrame()
    }

    const missingTfSourceFrame = display =>
      sourceFrameFromMissingTfError(display?.error)

    const useDisplaySourceFrame = display => {
      const sourceFrame = missingTfSourceFrame(display)
      if (sourceFrame) setFixedFrame(sourceFrame)
    }

    const setFollowFrameSilently = (frameId) => {
      followFrame.value = frameId || ''
    }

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
      else availableTopics.value = []
    }, { immediate: true })

    return {
      allowSelectFiltering,
      availableTopics,
      displayFilter,
      filteredDisplayTopics,
      ...editor,
      createDialog,
      availableOdomTopics,
      flightIndicators,
      flightTopics,
      setFlightTopic,
      flightVoiceEnabled,
      flightVoiceSupported,
      flightTopicOptions,
      fixedFrame,
      followFrame,
      globalExpanded,
      telemetryExpanded,
      formatPointCount,
      colorModeOptions,
      odomTopic,
      showRobotModel,
      showTrajectory,
      trajectoryLength,
      selectableFrameIds,
      usedTopicNames,
      topicsForDisplay,
      isLoadingTopics,
      toggleGlobalOptions,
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
.topic-config-panel {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  padding: 0;
  background: transparent;
  color: var(--text-primary);
}

.displays-tree {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 0;
  background: transparent;
}

.display-filter {
  padding: 6px 8px 2px;
  flex: 0 0 auto;
}

.tree-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 6px 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.tree-row {
  display: grid;
  grid-template-columns: 12px 10px auto minmax(0, 1fr) auto 26px;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 7px 0 9px;
  border: 1px solid transparent;
  border-left: 3px solid transparent;
  border-radius: 9px;
  cursor: pointer;
  font-size: 12px;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.display-row.is-ok {
  border-left-color: color-mix(in srgb, var(--success) 75%, transparent);
}

.display-row.has-error {
  border-left-color: var(--danger);
}

.display-pts-badge {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 1px 6px;
  border-radius: 999px;
  white-space: nowrap;
}

.display-mini-swatch {
  width: 22px;
  height: 6px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.2);
}

.subgroup-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 12px 6px 22px;
  border: 0;
  border-radius: 7px;
  background: var(--neutral-05);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  cursor: pointer;
  text-align: left;
}

.subgroup-toggle:hover {
  color: var(--text-primary);
  background: var(--bg-hover);
}

.seg-pills {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--bg-input);
  border: 1px solid var(--border);
}

.seg-pills--wrap {
  flex-wrap: wrap;
}

.seg-pill {
  flex: 1 1 auto;
  min-height: 24px;
  padding: 2px 7px;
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
  box-shadow: inset 0 0 0 1px var(--accent-strong-30);
}

.global-row {
  grid-template-columns: 14px 10px minmax(0, 1fr) auto;
  color: var(--text-primary);
  font-weight: 600;
  background: var(--bg-elevated);
  border-color: var(--border-muted);
}

.tree-row:hover {
  background: var(--bg-hover);
}

.tree-row.selected {
  background: var(--accent-soft);
  border-color: var(--accent-strong-30);
}

.tree-row.disabled {
  color: var(--text-muted);
  opacity: 0.7;
}

.tree-caret {
  color: var(--text-muted);
  font-size: 11px;
  text-align: center;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-muted);
  justify-self: center;
}

.status-dot.ok {
  background: var(--success);
  box-shadow: 0 0 0 3px var(--success-soft);
}

.status-dot.muted {
  background: var(--text-muted);
}

.status-dot.error {
  background: var(--danger);
  box-shadow: 0 0 0 3px var(--danger-soft);
}

.display-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
  margin: 2px 6px 6px 26px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--danger-surface);
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  color: var(--danger);
  font-size: 11px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.display-error :deep(.el-button) {
  height: 22px;
  min-height: 22px;
  padding: 0 6px;
  background: transparent;
  border: 0 !important;
  color: var(--accent);
  flex-shrink: 0;
}

.tree-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 11.5px;
}

.global-row .tree-label {
  font-family: var(--font-sans);
  font-size: 12px;
}

.tree-value,
.display-kind {
  color: var(--text-muted);
  font-size: 10.5px;
}

.tree-value {
  font-family: var(--font-mono);
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--neutral-05);
  border: 1px solid var(--border-muted);
  color: var(--text-secondary);
}

.display-kind {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--neutral-05);
  text-align: center;
}

.visibility-button {
  width: 26px;
  height: 26px;
  min-width: 26px;
  min-height: 26px;
  padding: 0;
  border-radius: 7px;
  border-color: transparent !important;
  background: transparent !important;
  color: var(--text-secondary);
}

.visibility-button:hover {
  background: var(--bg-active) !important;
  color: var(--text-primary);
}

.property-row {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 4px 10px 4px 26px;
  color: var(--text-secondary);
  font-size: 11.5px;
  border-radius: 7px;
}

.display-property {
  background: var(--bg-elevated);
  margin-left: 10px;
  padding-left: 16px;
  border-left: 2px solid var(--accent-strong-30);
  border-radius: 0 7px 7px 0;
}

.global-property {
  background: var(--neutral-05);
  padding-left: 22px;
}

.global-toggle,
.display-toggle {
  justify-self: start;
  margin-right: 0;
}

.property-row.read-only {
  color: var(--text-muted);
}

.property-row.read-only span:last-child {
  font-family: var(--font-mono);
  color: var(--text-primary);
}

.display-setting-control {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 82px;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.display-setting-control :deep(.el-input-number) {
  width: 82px;
}

.cloud-legend {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
  min-height: 26px;
}

.cloud-count {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.cloud-count :deep(.el-button) {
  min-width: 46px;
  padding-inline: 8px;
}

.palette-scale,
.palette-option {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.palette-option {
  justify-content: space-between;
  padding-right: 12px;
}

.palette-strip {
  flex: 1;
  height: 7px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12);
}

.palette-option .palette-strip {
  max-width: 55%;
}

.cloud-hint {
  grid-column: 1 / -1;
  padding-bottom: 3px;
  color: var(--text-muted);
  font-size: 10.5px;
}

.empty-displays {
  padding: 28px 16px;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
  background: var(--neutral-05);
  border: 1px dashed var(--border);
  border-radius: 10px;
  margin: 8px 4px;
}

.display-actions {
  flex: 0 0 auto;
  display: flex;
  gap: 6px;
  justify-content: flex-start;
  padding: 8px 10px;
  border-top: 1px solid var(--border-muted);
  background: var(--bg-elevated);
}

.display-actions :deep(.el-button .el-icon) {
  margin-right: 4px;
}

:deep(.el-select .el-input__wrapper),
:deep(.el-input__wrapper) {
  background-color: var(--bg-input) !important;
  border-color: var(--border) !important;
  box-shadow: none !important;
}

:deep(.el-input__inner) {
  color: var(--text-primary) !important;
}

:deep(.el-button) {
  background: var(--bg-header);
  border-color: var(--border) !important;
  color: var(--text-primary);
}
</style>
