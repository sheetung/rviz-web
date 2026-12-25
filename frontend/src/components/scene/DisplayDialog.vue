<template>
  <el-dialog
    v-model="isCreateOpen"
    width="min(560px, calc(100vw - 28px))"
    append-to-body
    :show-close="false"
    class="display-create-dialog"
  >
    <div class="dialog-header">
      <div>
        <strong>{{ copyFrom ? '复制图层配置' : '添加可视化图层' }}</strong>
        <small>{{ copyFrom ? `从 ${copyFrom.name} 克隆样式到其他同类型话题` : '从 ROS 话题中选择可渲染数据，支持双击直接添加' }}</small>
      </div>
      <button type="button" class="dialog-close" aria-label="关闭" @click="isCreateOpen = false">
        <el-icon :size="15"><Close /></el-icon>
      </button>
    </div>

    <div v-if="copyFrom" class="copy-source">
      <span>源图层</span>
      <strong>{{ copyFrom.name }}</strong>
      <small>{{ copyFrom.messageType }}</small>
    </div>

    <el-tabs v-else v-model="createMode" class="create-tabs">
      <el-tab-pane label="按话题添加" name="topic">
        <div class="browser-toolbar">
          <el-input
            v-model="searchQuery"
            size="small"
            placeholder="搜索话题名或消息类型…"
            clearable
            class="browser-search"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <label class="filter-toggle" title="隐藏 /rosout、/tf、ParameterEvent 等非 3D 可视化话题">
            <el-switch v-model="onlyRenderable" size="small" />
            <span>仅可视</span>
          </label>
          <button
            type="button"
            class="refresh-chip"
            :disabled="isLoadingTopics"
            title="刷新话题列表"
            @click="refresh()"
          >
            <el-icon :size="13" :class="{ spinning: isLoadingTopics }"><Refresh /></el-icon>
            <span>刷新</span>
          </button>
        </div>

        <div class="topic-browser">
          <button
            v-for="topic in filteredTopics"
            :key="topic.name"
            type="button"
            class="topic-choice"
            :class="{ active: newDisplayTopic === topic.name, added: usedTopics.has(topic.name) }"
            @click="selectTopic(topic)"
            @dblclick="quickAddTopic(topic)"
          >
            <div class="choice-top">
              <span class="choice-name">{{ topic.name }}</span>
              <span v-if="usedTopics.has(topic.name)" class="added-pill">已添加</span>
              <span v-else class="type-pill">{{ shortType(topic.messageType) }}</span>
            </div>
            <small>{{ topic.messageType }}</small>
          </button>
          <div v-if="!isLoadingTopics && filteredTopics.length === 0" class="empty-topics">
            {{ availableTopics.length === 0 ? '未读取到 ROS 话题，请确认后端连接正常' : '当前筛选条件下没有匹配的话题' }}
          </div>
        </div>
        <div class="browser-meta">
          <span>显示 {{ filteredTopics.length }} / {{ availableTopics.length }} 个话题</span>
          <span>双击可快速添加</span>
        </div>
      </el-tab-pane>

      <el-tab-pane label="按类型添加" name="type">
        <div class="display-type-browser">
          <button
            v-for="type in availableMessageTypes"
            :key="type"
            type="button"
            class="type-choice"
            :class="{ active: newDisplayType === type }"
            @click="selectDisplayType(type)"
          >
            <span class="choice-name">{{ shortType(type) }}</span>
            <small>{{ type }}</small>
          </button>
        </div>
      </el-tab-pane>
    </el-tabs>

    <div v-if="copyFrom || createMode === 'type'" class="create-form create-form-single">
      <label>
        目标话题
        <el-select
          v-model="newDisplayTopic"
          :filterable="allowSelectFiltering"
          allow-create
          default-first-option
          :placeholder="copyFrom ? '选择未使用的话题或输入新名称' : '选择或输入话题名称'"
          size="small"
          @visible-change="visible => visible && refresh()"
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
      <el-button size="small" @click="isCreateOpen = false">取消</el-button>
      <el-button size="small" type="primary" :disabled="!canConfirm" @click="addDisplayTopic">确认添加</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { Close, Refresh, Search } from '@element-plus/icons-vue'
import { systemMessage } from '../../composables/useSystemMessage.js'
import { messageTypesAreCompatible, normalizeRosMessageType, topicsMatchingMessageType } from '../../utils/topicCompatibility.js'

const RENDERABLE_TYPES = new Set([
  'sensor_msgs/msg/PointCloud2',
  'sensor_msgs/msg/LaserScan',
  'visualization_msgs/msg/Marker',
  'visualization_msgs/msg/MarkerArray',
  'nav_msgs/msg/Path',
  'nav_msgs/msg/Odometry',
  'geometry_msgs/msg/PoseStamped',
  'geometry_msgs/msg/PoseWithCovarianceStamped',
  'mars_quadrotor_msgs/msg/PositionCommand'
])

const isRenderableType = (messageType = '') => {
  const norm = normalizeRosMessageType(messageType)
  return RENDERABLE_TYPES.has(norm) || norm.endsWith('/PositionCommand')
}

const props = defineProps({
  usedTopics: { type: Set, required: true },
  availableTopics: { type: Array, required: true },
  isLoadingTopics: Boolean,
  allowSelectFiltering: Boolean,
  refresh: { type: Function, required: true }
})
const emit = defineEmits(['add'])

const isCreateOpen = ref(false)
const copyFrom = ref(null)
const newDisplayTopic = ref('')
const newDisplayType = ref('')
const createMode = ref('topic')
const searchQuery = ref('')
const onlyRenderable = ref(true)

const shortType = (type = '') => type.split('/').pop() || type

const filteredTopics = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return props.availableTopics.filter(topic => {
    if (onlyRenderable.value && !isRenderableType(topic.messageType)) return false
    if (!q) return true
    return topic.name.toLowerCase().includes(q) || topic.messageType.toLowerCase().includes(q)
  })
})

const topicsForSelectedType = computed(() => {
  const matches = topicsMatchingMessageType(props.availableTopics, newDisplayType.value)
  if (!copyFrom.value) return matches
  return matches.filter(topic => !props.usedTopics.has(topic.name))
})

const availableMessageTypes = computed(() => {
  return [...new Set(
    props.availableTopics
      .map(topic => topic.messageType)
      .filter(messageType => messageType && messageType !== 'unknown')
  )].sort((a, b) => a.localeCompare(b))
})

const canConfirm = computed(() => Boolean(newDisplayTopic.value?.trim() && newDisplayType.value))

watch(availableMessageTypes, types => {
  if (!copyFrom.value && !types.includes(newDisplayType.value)) {
    newDisplayType.value = types[0] || ''
    newDisplayTopic.value = ''
  }
}, { immediate: true })

async function open(source = null) {
  copyFrom.value = source
  searchQuery.value = ''
  onlyRenderable.value = true
  if (source) newDisplayType.value = source.messageType
  else if (!availableMessageTypes.value.includes(newDisplayType.value)) {
    newDisplayType.value = availableMessageTypes.value[0] || ''
  }
  isCreateOpen.value = true
  newDisplayTopic.value = ''
  await props.refresh()
  createMode.value = props.availableTopics.length ? 'topic' : 'type'
}

const onNewDisplayTopicChange = (topicName) => {
  if (copyFrom.value) return
  const found = props.availableTopics.find(topic => topic.name === topicName)
  if (found && found.messageType && found.messageType !== 'unknown') {
    newDisplayType.value = found.messageType
  }
}

const selectTopic = (topic) => {
  newDisplayTopic.value = topic.name
  onNewDisplayTopicChange(topic.name)
}

const quickAddTopic = (topic) => {
  selectTopic(topic)
  addDisplayTopic()
}

const selectDisplayType = (type) => {
  newDisplayType.value = type
  const selectedTopic = props.availableTopics.find(topic => topic.name === newDisplayTopic.value)
  if (selectedTopic && selectedTopic.messageType !== type) {
    newDisplayTopic.value = ''
  }
}

function addDisplayTopic() {
  newDisplayTopic.value = newDisplayTopic.value?.trim() || ''
  if (createMode.value === 'topic') onNewDisplayTopicChange(newDisplayTopic.value)
  if (!newDisplayTopic.value || !newDisplayType.value) {
    systemMessage.warning('请选择话题和消息类型')
    return
  }
  if (copyFrom.value) {
    const target = props.availableTopics.find(topic => topic.name === newDisplayTopic.value)
    if (props.usedTopics.has(newDisplayTopic.value)) {
      systemMessage.warning('此话题已有显示项，请选择其他话题')
      return
    }
    if (target && !messageTypesAreCompatible(target.messageType, newDisplayType.value)) {
      systemMessage.warning('目标话题与原显示项的消息类型不一致')
      return
    }
  }
  emit('add', newDisplayTopic.value, newDisplayType.value, copyFrom.value)
  isCreateOpen.value = false
}

defineExpose({ open })
</script>

<style scoped>
.dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 10px;
  margin-bottom: 6px;
  border-bottom: 1px solid var(--border-muted);
}

.dialog-header strong {
  display: block;
  font-size: 14.5px;
  font-weight: 650;
  color: var(--text-primary);
}

.dialog-header small {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--text-muted);
}

.dialog-close {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.dialog-close:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.copy-source {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 9px 12px;
  margin-bottom: 10px;
  border-radius: 10px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.copy-source span {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 10.5px;
  font-weight: 600;
}

.copy-source strong {
  color: var(--text-primary);
  font-family: var(--font-mono);
}

.copy-source small {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
}

:global(.display-create-dialog) {
  --el-dialog-bg-color: var(--surface-glass-solid);
  background: var(--surface-glass-solid) !important;
  backdrop-filter: blur(22px) saturate(150%);
  -webkit-backdrop-filter: blur(22px) saturate(150%);
  border: 1px solid var(--border-strong);
  border-radius: 16px !important;
}

:global(.display-create-dialog .el-dialog__header) {
  display: none;
}

:global(.display-create-dialog .el-dialog__body) {
  padding: 16px 18px 12px;
  color: var(--text-primary);
}

:global(.display-create-dialog .el-dialog__footer) {
  padding: 10px 18px 14px;
  border-top: 1px solid var(--border-muted);
}

.browser-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.browser-search {
  flex: 1;
  min-width: 0;
}

.filter-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  font-size: 11.5px;
  color: var(--text-secondary);
  cursor: pointer;
  white-space: nowrap;
}

.refresh-chip {
  height: 30px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  color: var(--text-secondary);
  font-size: 11.5px;
  cursor: pointer;
  flex: 0 0 auto;
}

.refresh-chip:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.topic-browser,
.display-type-browser {
  height: 244px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-input);
  padding: 4px;
}

.topic-choice,
.type-choice {
  width: 100%;
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  margin-bottom: 2px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.choice-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.choice-name {
  font-size: 12.5px;
  font-weight: 550;
  font-family: var(--font-mono);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.type-pill {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--neutral-10);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 10px;
}

.added-pill {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--success-soft);
  color: var(--success);
  font-size: 10px;
  font-weight: 600;
}

.topic-choice:hover,
.type-choice:hover {
  background: var(--bg-hover);
}

.topic-choice.active,
.type-choice.active {
  background: var(--accent-soft);
  border-color: var(--accent-strong-30);
  color: var(--accent);
}

.topic-choice small,
.type-choice small {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.browser-meta {
  display: flex;
  justify-content: space-between;
  padding-top: 6px;
  font-size: 11px;
  color: var(--text-muted);
}

.empty-topics {
  padding: 40px 14px;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
}

.create-form {
  display: grid;
  gap: 10px;
  margin-top: 10px;
}

.create-form label {
  display: grid;
  gap: 5px;
  color: var(--text-secondary);
  font-size: 12px;
}
</style>
