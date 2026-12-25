<template>
  <div class="topic-config-panel rviz-displays">
    <section class="displays-tree">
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
        </template>

        <template v-for="display in displayTopics" :key="display.id">
          <div
            class="tree-row display-row"
            :class="{ selected: selectedDisplayId === display.id, disabled: !display.visible }"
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
            <el-select
              v-model="display.config.accumulate"
              aria-label="点云显示模式"
              size="small"
              @change="updateDisplayTopic(display)"
            >
              <el-option label="单帧覆盖" :value="false" />
              <el-option label="增量累积" :value="true" />
            </el-select>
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
              <el-select
                v-model="display.config.colorMode"
                aria-label="点云着色方式"
                size="small"
                @change="updateDisplayTopic(display)"
              >
                <el-option label="自动 · 原色优先" value="auto" />
                <el-option label="高度" value="height" />
                <el-option label="反射强度" value="intensity" />
                <el-option v-if="display.config.accumulate" label="时间进度" value="time" />
                <el-option label="固定颜色" value="flat" />
              </el-select>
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
            <el-select
              v-model="display.config.renderStyle"
              size="small"
              @change="updateDisplayTopic(display)"
            >
              <el-option label="Points" value="points" />
              <el-option label="Boxes" value="boxes" />
            </el-select>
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
        <el-button size="small" @click="openCreateDialog">
          <el-icon><Plus /></el-icon>
          Add
        </el-button>
        <el-button size="small" :disabled="!selectedDisplay" @click="duplicateSelectedDisplay">
          <el-icon><CopyDocument /></el-icon>
          Duplicate
        </el-button>
        <el-button size="small" :disabled="!selectedDisplay" @click="removeSelectedDisplay">
          <el-icon><Delete /></el-icon>
          Remove
        </el-button>
      </div>
    </section>

    <el-dialog
      v-model="isCreateOpen"
      width="min(520px, calc(100vw - 32px))"
      append-to-body
      :show-close="false"
      class="rviz-create-dialog"
    >
      <el-tabs v-model="createMode" class="create-tabs">
        <el-tab-pane label="By topic" name="topic">
          <div class="topic-browser">
            <div class="topic-browser-toolbar">
              <span>{{ availableTopics.length }} topics</span>
              <el-button size="small" text :loading="isLoadingTopics" @click="loadAvailableTopics">
                Refresh
              </el-button>
            </div>
            <button
              v-for="topic in availableTopics"
              :key="topic.name"
              type="button"
              class="topic-choice"
              :class="{ active: newDisplayTopic === topic.name }"
              @click="selectTopic(topic)"
            >
              <span>{{ topic.name }}</span>
              <small>{{ topic.messageType }}</small>
            </button>
            <div v-if="!isLoadingTopics && availableTopics.length === 0" class="empty-topics">
              未读取到 ROS2 话题
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="By display type" name="type">
          <div class="display-type-browser">
            <button
              v-for="type in availableMessageTypes"
              :key="type"
              type="button"
              class="type-choice"
              :class="{ active: newDisplayType === type }"
              @click="selectDisplayType(type)"
            >
              <span>{{ displayTypeLabel(type) }}</span>
              <small>{{ type }}</small>
            </button>
          </div>
        </el-tab-pane>
      </el-tabs>

      <div v-if="createMode === 'type'" class="create-form create-form-single">
        <label>
          Topic
          <el-select
            v-model="newDisplayTopic"
            :filterable="allowSelectFiltering"
            allow-create
            default-first-option
            placeholder="选择或输入话题"
            size="small"
            @visible-change="onTopicSelectVisibleChange"
            @change="onNewDisplayTopicChange"
          >
            <el-option
              v-for="topic in topicsForSelectedType"
              :key="topic.name"
              :label="`${topic.name} (${topic.messageType})`"
              :value="topic.name"
            />
          </el-select>
        </label>
      </div>

      <template #footer>
        <el-button size="small" @click="isCreateOpen = false">Cancel</el-button>
        <el-button size="small" type="primary" @click="addDisplayTopic">OK</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script>
import { computed, ref, watch } from 'vue'
import { Plus, CopyDocument, Delete, View, Hide } from '@element-plus/icons-vue'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { flightIndicators, flightTopics, flightTopicOptions, setFlightTopic, flightVoiceEnabled, flightVoiceSupported } from '../../composables/flightTelemetryTopics'
import { getThemeColor } from '../../utils/theme'
import { ROS_TOPICS } from '../../config/rosTopics'
import { systemMessage } from '../../composables/useSystemMessage'
import { shouldUseNonTypingSelect } from '../../utils/inputCapabilities'
import { cloudLegend, paletteGradient, palettes } from '../../utils/pointCloudColors'
import { normalizePointCloudConfig } from '../../utils/pointCloudConfig.js'
import {
  sourceFrameFromMissingTfError,
  sourceFramesFromDisplayErrors,
  topicsMatchingMessageType
} from '../../utils/topicCompatibility'

export default {
  name: 'TopicConfigPanel',
  components: {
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
    'position-settings-change'
  ],
  setup(props, { emit, expose }) {
    const connection = useConnectionStore()
    const allowSelectFiltering = !shouldUseNonTypingSelect()
    const availableTopics = ref([])
    const isLoadingTopics = ref(false)
    const fixedFrame = ref('map')
    const followFrame = ref('')
    const globalExpanded = ref(true)
    const odomTopic = ref('')
    const showRobotModel = ref(false)
    const showTrajectory = ref(true)
    const trajectoryLength = ref(100)
    const newDisplayTopic = ref('')
    const newDisplayType = ref('')
    const selectedDisplayId = ref('global')
    const isCreateOpen = ref(false)
    const createMode = ref('topic')
    let displayIdCounter = 0
    const isPathMessageType = (messageType = '') => {
      return messageType.includes('Path') || messageType.includes('PositionCommand')
    }

    const createDefaultDisplayConfig = (messageType) => {
      if (isPathMessageType(messageType || '')) {
        return {
          lineWidth: 2,
          color: getThemeColor('--axis-y')
        }
      }
      if ((messageType || '').includes('MarkerArray')) {
        return {
          color: '',
          opacity: 1
        }
      }
      return {}
    }

    const normalizeDisplayConfig = (messageType, config = {}) => {
      if (messageType?.endsWith('/PointCloud2')) return normalizePointCloudConfig(config)
      return { ...createDefaultDisplayConfig(messageType), ...config }
    }

    const createDisplayTopic = (name, messageType, visible = true, config = {}) => ({
      id: `display_${++displayIdCounter}`,
      name,
      messageType,
      visible,
      previousName: name,
      error: '',
      notice: '',
      pointCount: 0,
      legend: null,
      expanded: false,
      config: normalizeDisplayConfig(messageType, config)
    })
    const createDefaultDisplayTopics = () => [
      createDisplayTopic(ROS_TOPICS.pointCloud, 'sensor_msgs/msg/PointCloud2'),
      createDisplayTopic(ROS_TOPICS.odom, 'nav_msgs/msg/Odometry'),
      createDisplayTopic(ROS_TOPICS.goalMarker, 'visualization_msgs/msg/MarkerArray'),
      createDisplayTopic(ROS_TOPICS.path, 'nav_msgs/msg/Path'),
      createDisplayTopic(ROS_TOPICS.inflatedMap, 'sensor_msgs/msg/PointCloud2')
    ].filter(display => display.name)
    const displayTopics = ref(props.displays.length > 0
      ? props.displays.map(display => createDisplayTopic(display.name, display.messageType, display.visible !== false, display.config))
      : createDefaultDisplayTopics()
    )
    const selectedDisplay = computed(() =>
      displayTopics.value.find(display => display.id === selectedDisplayId.value) || null
    )
    const topicsForSelectedType = computed(() => {
      return topicsMatchingMessageType(availableTopics.value, newDisplayType.value)
    })
    const topicsForDisplay = display =>
      topicsMatchingMessageType(availableTopics.value, display?.messageType)
    const availableMessageTypes = computed(() => {
      return [...new Set(
        availableTopics.value
          .map(topic => topic.messageType)
          .filter(messageType => messageType && messageType !== 'unknown')
      )].sort((a, b) => a.localeCompare(b))
    })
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
        if (!availableMessageTypes.value.includes(newDisplayType.value)) {
          newDisplayType.value = availableMessageTypes.value[0] || ''
          newDisplayTopic.value = ''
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

    const emitDisplayTopicChange = (action, display, extra = {}) => {
      emit('display-topic-change', {
        action,
        display: {
          name: display.name,
          messageType: display.messageType,
          visible: display.visible,
          config: normalizeDisplayConfig(display.messageType, display.config)
        },
        ...extra
      })
    }

    const onNewDisplayTopicChange = (topicName) => {
      const found = availableTopics.value.find(topic => topic.name === topicName)
      if (found && found.messageType && found.messageType !== 'unknown') {
        newDisplayType.value = found.messageType
      }
    }

    const addDisplayTopic = () => {
      if (createMode.value === 'topic') {
        const selectedTopic = availableTopics.value.find(topic => topic.name === newDisplayTopic.value)
        if (selectedTopic?.messageType && selectedTopic.messageType !== 'unknown') {
          newDisplayType.value = selectedTopic.messageType
        }
      }
      if (!newDisplayTopic.value || !newDisplayType.value) {
        systemMessage.warning('请选择话题和消息类型')
        return
      }
      const existing = displayTopics.value.find(display => display.name === newDisplayTopic.value)
      if (existing) {
        existing.visible = true
        existing.messageType = newDisplayType.value
        existing.config = normalizeDisplayConfig(existing.messageType, existing.config)
        emitDisplayTopicChange('update', existing, { oldName: existing.previousName || existing.name })
        existing.previousName = existing.name
        selectedDisplayId.value = existing.id
        isCreateOpen.value = false
        return
      }
      const display = createDisplayTopic(newDisplayTopic.value, newDisplayType.value, true)
      display.expanded = true
      displayTopics.value.push(display)
      emitDisplayTopicChange('add', display)
      selectedDisplayId.value = display.id
      isCreateOpen.value = false
      newDisplayTopic.value = ''
    }

    const openCreateDialog = async () => {
      isCreateOpen.value = true
      await loadAvailableTopics()
      createMode.value = availableTopics.value.length > 0 ? 'topic' : 'type'
      if (!availableMessageTypes.value.includes(newDisplayType.value)) {
        newDisplayType.value = availableMessageTypes.value[0] || ''
      }
    }

    const onTopicSelectVisibleChange = (visible) => {
      if (visible) {
        loadAvailableTopics()
      }
    }

    const selectTopic = (topic) => {
      newDisplayTopic.value = topic.name
      onNewDisplayTopicChange(topic.name)
    }

    const selectDisplayType = (type) => {
      newDisplayType.value = type
      const selectedTopic = availableTopics.value.find(topic => topic.name === newDisplayTopic.value)
      if (selectedTopic && selectedTopic.messageType !== type) {
        newDisplayTopic.value = ''
      }
    }

    const rememberDisplayName = (display) => {
      display.previousName = display.name
    }

    const updateDisplayTopic = (display) => {
      const selectedTopic = availableTopics.value.find(topic => topic.name === display.name)
      if (selectedTopic?.messageType && selectedTopic.messageType !== 'unknown') {
        display.messageType = selectedTopic.messageType
      }
      if (!display.name || !display.messageType) return
      if (display.previousName !== display.name) {
        display.pointCount = 0
        display.legend = null
        display.error = display.notice = ''
      }
      display.config = normalizeDisplayConfig(display.messageType, display.config)
      emitDisplayTopicChange('update', display, { oldName: display.previousName || display.name })
      display.previousName = display.name
    }

    const toggleDisplayTopic = (display) => {
      emitDisplayTopicChange(display.visible ? 'show' : 'hide', display)
    }

    const toggleDisplayVisible = (display) => {
      display.visible = !display.visible
      if (!display.visible) {
        display.pointCount = 0
        display.legend = null
      }
      toggleDisplayTopic(display)
    }

    const removeDisplayTopic = (display) => {
      displayTopics.value = displayTopics.value.filter(item => item.id !== display.id)
      emitDisplayTopicChange('remove', display)
      if (selectedDisplayId.value === display.id) {
        selectedDisplayId.value = 'global'
      }
    }

    const removeSelectedDisplay = () => {
      if (selectedDisplay.value) {
        removeDisplayTopic(selectedDisplay.value)
      }
    }

    const duplicateSelectedDisplay = () => {
      if (!selectedDisplay.value) return
      const source = selectedDisplay.value
      const copy = createDisplayTopic(source.name, source.messageType, source.visible, source.config)
      copy.expanded = true
      displayTopics.value.push(copy)
      emitDisplayTopicChange(copy.visible ? 'add' : 'hide', copy)
      selectedDisplayId.value = copy.id
    }

    const toggleGlobalOptions = () => {
      selectedDisplayId.value = 'global'
      globalExpanded.value = !globalExpanded.value
    }

    const toggleDisplayExpanded = (display) => {
      selectedDisplayId.value = display.id
      display.expanded = !display.expanded
    }

    const displayTypeLabel = (messageType) => {
      const parts = (messageType || '').split('/')
      return parts[parts.length - 1] || 'Display'
    }

    const displayLabel = (display) => {
      return display.name || displayTypeLabel(display.messageType)
    }

    const isPointCloudDisplay = (display) => (display.messageType || '').includes('PointCloud2')

    const isPathDisplay = (display) => isPathMessageType(display.messageType || '')

    const isMarkerArrayDisplay = (display) => (display.messageType || '').includes('MarkerArray')

    const applyDisplayTopics = () => {
      displayTopics.value.forEach(display => {
        emitDisplayTopicChange(display.visible ? 'add' : 'hide', display)
      })
    }

    const applyDisplays = (displays) => {
      displayTopics.value.forEach(display => emitDisplayTopicChange('remove', display))
      const nextDisplays = Array.isArray(displays) && displays.length > 0
        ? displays
        : createDefaultDisplayTopics()
      displayTopics.value = nextDisplays
        .filter(display => display.name && display.messageType)
        .map(display => createDisplayTopic(display.name, display.messageType, display.visible !== false, display.config))
      selectedDisplayId.value = 'global'
      applyDisplayTopics()
    }

    const getDisplays = () => displayTopics.value.map(display => ({
      name: display.name,
      messageType: display.messageType,
      visible: display.visible,
      config: normalizeDisplayConfig(display.messageType, display.config)
    }))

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

    const setDisplayStatus = (topic, error = '', notice = '', pointCount = 0, coloring = null) => {
      const display = displayTopics.value.find(item => item.name === topic)
      if (display) {
        display.error = error
        display.notice = notice
        display.pointCount = pointCount
        const legend = cloudLegend(coloring)
        if (!legend || !display.legend || Object.keys(legend).some(key => legend[key] !== display.legend[key])) {
          display.legend = legend
        }
      }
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

    expose({ applyDisplays, getDisplays, setFixedFrame, setFixedFrameSilently, setFollowFrameSilently, setDisplayStatus })

    watch(() => connection.isConnected, connected => {
      if (connected) loadAvailableTopics()
      else availableTopics.value = []
    }, { immediate: true })

    return {
      allowSelectFiltering,
      availableTopics,
      availableMessageTypes,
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
      odomTopic,
      showRobotModel,
      showTrajectory,
      trajectoryLength,
      selectableFrameIds,
      displayTopics,
      selectedDisplay,
      topicsForSelectedType,
      topicsForDisplay,
      selectedDisplayId,
      isCreateOpen,
      isLoadingTopics,
      createMode,
      newDisplayTopic,
      newDisplayType,
      toggleGlobalOptions,
      toggleDisplayExpanded,
      displayTypeLabel,
      displayLabel,
      isPointCloudDisplay,
      palettes,
      paletteGradient,
      isPathDisplay,
      isMarkerArrayDisplay,
      updateFixedFrame,
      updateFollowFrame,
      updateOdomTopic,
      updatePositionSettings,
      loadAvailableTopics,
      onNewDisplayTopicChange,
      onTopicSelectVisibleChange,
      openCreateDialog,
      selectTopic,
      selectDisplayType,
      addDisplayTopic,
      duplicateSelectedDisplay,
      rememberDisplayName,
      emitDisplayTopicChange,
      updateDisplayTopic,
      missingTfSourceFrame,
      useDisplaySourceFrame,
      toggleDisplayTopic,
      toggleDisplayVisible,
      removeDisplayTopic,
      removeSelectedDisplay
    }
  }
}
</script>

<style scoped>
.rviz-displays {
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

.tree-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 0;
}

.tree-row {
  display: grid;
  grid-template-columns: 14px 10px 72px minmax(0, 1fr) 28px;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 6px 0 8px;
  border-left: 3px solid transparent;
  cursor: default;
  font-size: 12px;
}

.global-row {
  grid-template-columns: 16px 12px minmax(0, 1fr) auto;
  color: var(--text-primary);
}

.tree-row:hover {
  background: var(--bg-hover);
}

.tree-row.selected {
  background: var(--accent-soft);
  border-left-color: var(--accent);
}

.tree-row.disabled {
  color: var(--text-muted);
}

.tree-caret {
  color: var(--text-secondary);
  font-size: 11px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-muted);
}

.status-dot.ok {
  background: var(--success);
}

.status-dot.muted {
  background: var(--text-muted);
}

.status-dot.error {
  background: var(--danger);
  box-shadow: 0 0 0 2px var(--danger-soft);
}

.display-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
  margin: 2px 8px 6px 39px;
  color: var(--danger);
  font-size: 11px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.display-error :deep(.el-button) {
  height: 22px;
  padding: 0 4px;
  background: transparent;
  color: var(--accent);
  flex-shrink: 0;
}

.tree-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-value,
.display-kind {
  color: var(--text-secondary);
  font-size: 11px;
}

.display-kind {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.visibility-button {
  width: 24px;
  height: 24px;
  padding: 0;
}

.property-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 3px 8px 3px 50px;
  color: var(--text-primary);
  font-size: 12px;
  border-left: 3px solid transparent;
}

.display-property {
  background: var(--bg-elevated);
  border-left-color: var(--accent-soft);
}

.global-property {
  background: var(--bg-elevated);
}

.global-toggle {
  justify-self: start;
  margin-right: 0;
}

.display-toggle {
  justify-self: start;
  margin-right: 0;
}

.property-row.read-only {
  color: var(--text-muted);
}

.display-setting-control {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 96px;
  gap: 10px;
  align-items: center;
}

.display-setting-control :deep(.el-input-number) {
  width: 96px;
}

.cloud-legend {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
  min-height: 24px;
}

.cloud-count {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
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
  border-radius: 4px;
  box-shadow: inset 0 0 0 1px #0001;
}

.palette-option .palette-strip {
  max-width: 55%;
}

.cloud-hint {
  grid-column: 1 / -1;
  padding-bottom: 3px;
}

.empty-displays {
  padding: 24px 12px;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
}

.display-actions {
  flex: 0 0 auto;
  display: flex;
  gap: 6px;
  justify-content: flex-start;
  padding: 6px;
  border-top: 1px solid var(--border);
  background: var(--bg-elevated);
}

:deep(.el-select .el-input__wrapper),
:deep(.el-input__wrapper) {
  background-color: var(--bg-input) !important;
  border-color: var(--scrollbar-thumb) !important;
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

:global(.rviz-create-dialog) {
  --el-dialog-bg-color: var(--bg-panel);
  --el-dialog-title-font-size: 14px;
  border: 1px solid var(--border);
}

:global(.rviz-create-dialog .el-dialog__header) {
  display: none;
}

:global(.rviz-create-dialog .el-dialog__body) {
  padding: 10px 12px;
  color: var(--text-primary);
}

:global(.rviz-create-dialog .el-dialog__footer) {
  padding: 8px 12px 12px;
}

.topic-browser,
.display-type-browser {
  height: 210px;
  overflow: auto;
  border: 1px solid var(--border);
  background: var(--bg-app);
}

.topic-browser-toolbar {
  position: sticky;
  top: 0;
  z-index: 1;
  min-height: 30px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-panel);
  color: var(--text-secondary);
  font-size: 12px;
}

.topic-choice,
.type-choice {
  width: 100%;
  min-height: 34px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  padding: 6px 8px;
  border: 0;
  border-bottom: 1px solid var(--border);
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.topic-choice:hover,
.type-choice:hover {
  background: var(--bg-hover);
}

.topic-choice.active,
.type-choice.active {
  background: var(--accent-soft);
}

.topic-choice small,
.type-choice small {
  overflow: hidden;
  color: var(--text-secondary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.empty-topics {
  padding: 22px 8px;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
}

.create-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
  margin-top: 10px;
}

.create-form label {
  display: grid;
  gap: 5px;
  color: var(--text-secondary);
  font-size: 12px;
}

.create-form-single {
  grid-template-columns: 1fr;
}

@media (max-width: 560px) {
  .create-form {
    grid-template-columns: 1fr;
  }
}
</style>
