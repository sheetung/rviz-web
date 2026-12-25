<template>
  <el-dialog
    v-model="isCreateOpen"
    width="min(520px, calc(100vw - 32px))"
    append-to-body
    :show-close="false"
    class="display-create-dialog"
  >
    <div v-if="copyFrom" class="copy-source">复制 {{ copyFrom.name }} 的显示配置到其他同类型话题</div>
    <el-tabs v-else v-model="createMode" class="create-tabs">
      <el-tab-pane label="By topic" name="topic">
        <div class="topic-browser">
          <div class="topic-browser-toolbar">
            <span>{{ availableTopics.length }} topics</span>
            <el-button size="small" text :loading="isLoadingTopics" @click="refresh()">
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
            未读取到 ROS 话题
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
            <span>{{ type.split('/').pop() }}</span>
            <small>{{ type }}</small>
          </button>
        </div>
      </el-tab-pane>
    </el-tabs>

    <div v-if="copyFrom || createMode === 'type'" class="create-form create-form-single">
      <label>
        Topic
        <el-select
          v-model="newDisplayTopic"
          :filterable="allowSelectFiltering"
          allow-create
          default-first-option
          :placeholder="copyFrom ? '选择未使用的话题或输入新名称' : '选择或输入话题'"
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
      <el-button size="small" @click="isCreateOpen = false">Cancel</el-button>
      <el-button size="small" type="primary" @click="addDisplayTopic">OK</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { systemMessage } from '../../composables/useSystemMessage.js'
import { messageTypesAreCompatible, topicsMatchingMessageType } from '../../utils/topicCompatibility.js'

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

watch(availableMessageTypes, types => {
  if (!copyFrom.value && !types.includes(newDisplayType.value)) {
    newDisplayType.value = types[0] || ''
    newDisplayTopic.value = ''
  }
}, { immediate: true })

async function open(source = null) {
  copyFrom.value = source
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
.copy-source {
  margin-bottom: 12px;
  overflow-wrap: anywhere;
}

:global(.display-create-dialog) {
  --el-dialog-bg-color: var(--bg-panel);
  --el-dialog-title-font-size: 14px;
  border: 1px solid var(--border-strong);
  border-radius: 14px;
}

:global(.display-create-dialog .el-dialog__header) {
  display: none;
}

:global(.display-create-dialog .el-dialog__body) {
  padding: 14px 16px 10px;
  color: var(--text-primary);
}

:global(.display-create-dialog .el-dialog__footer) {
  padding: 10px 16px 14px;
  border-top: 1px solid var(--border-muted);
}

.topic-browser,
.display-type-browser {
  height: 230px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-input);
}

.topic-browser-toolbar {
  position: sticky;
  top: 0;
  z-index: 1;
  min-height: 34px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--border-muted);
  background: var(--bg-elevated);
  color: var(--text-secondary);
  font-size: 12px;
}

.topic-browser-toolbar :deep(.el-button) {
  flex: 0 0 auto;
  min-height: 26px;
  height: 26px;
  padding: 0 8px;
}

.topic-choice,
.type-choice {
  width: 100%;
  min-height: 40px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  padding: 7px 12px;
  border: 0;
  border-bottom: 1px solid var(--border-muted);
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.topic-choice span,
.type-choice span {
  font-size: 12.5px;
  font-weight: 500;
  font-family: var(--font-mono);
}

.topic-choice:hover,
.type-choice:hover {
  background: var(--bg-hover);
}

.topic-choice.active,
.type-choice.active {
  background: var(--accent-soft);
  color: var(--accent);
}

.topic-choice small,
.type-choice small {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.empty-topics {
  padding: 36px 12px;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
}

.create-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
  margin-top: 12px;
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
