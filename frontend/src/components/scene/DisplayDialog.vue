<template>
  <el-dialog
    v-model="isCreateOpen"
    width="min(520px, calc(100vw - 32px))"
    append-to-body
    :show-close="false"
    class="display-create-dialog"
  >
    <el-tabs v-model="createMode" class="create-tabs">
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
import { topicsMatchingMessageType } from '../../utils/topicCompatibility.js'

const props = defineProps({
  availableTopics: { type: Array, required: true },
  isLoadingTopics: Boolean,
  allowSelectFiltering: Boolean,
  refresh: { type: Function, required: true }
})
const emit = defineEmits(['add'])
const isCreateOpen = ref(false)
const newDisplayTopic = ref('')
const newDisplayType = ref('')
const createMode = ref('topic')
const topicsForSelectedType = computed(() => {
  return topicsMatchingMessageType(props.availableTopics, newDisplayType.value)
})
const availableMessageTypes = computed(() => {
  return [...new Set(
    props.availableTopics
      .map(topic => topic.messageType)
      .filter(messageType => messageType && messageType !== 'unknown')
  )].sort((a, b) => a.localeCompare(b))
})

watch(availableMessageTypes, types => {
  if (!types.includes(newDisplayType.value)) {
    newDisplayType.value = types[0] || ''
    newDisplayTopic.value = ''
  }
}, { immediate: true })

async function open() {
  isCreateOpen.value = true
  newDisplayTopic.value = ''
  await props.refresh()
  createMode.value = props.availableTopics.length ? 'topic' : 'type'
}

const onNewDisplayTopicChange = (topicName) => {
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
  if (createMode.value === 'topic') onNewDisplayTopicChange(newDisplayTopic.value)
  if (!newDisplayTopic.value || !newDisplayType.value) {
    systemMessage.warning('请选择话题和消息类型')
    return
  }
  emit('add', newDisplayTopic.value, newDisplayType.value)
  isCreateOpen.value = false
}

defineExpose({ open })
</script>

<style scoped>
:global(.display-create-dialog) {
  --el-dialog-bg-color: var(--bg-panel);
  --el-dialog-title-font-size: 14px;
  border: 1px solid var(--border);
}

:global(.display-create-dialog .el-dialog__header) {
  display: none;
}

:global(.display-create-dialog .el-dialog__body) {
  padding: 10px 12px;
  color: var(--text-primary);
}

:global(.display-create-dialog .el-dialog__footer) {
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
