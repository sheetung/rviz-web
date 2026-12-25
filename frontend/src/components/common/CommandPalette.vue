<template>
  <teleport to="body">
    <transition name="palette-fade">
      <div v-if="open" class="palette-backdrop" @mousedown.self="close">
        <div class="palette-card" role="dialog" aria-modal="true" aria-label="命令面板">
          <div class="palette-input-row">
            <span class="palette-search-icon" aria-hidden="true">⌘</span>
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              class="palette-input"
              placeholder="搜索动作、话题或坐标系…"
              @keydown.down.prevent="move(1)"
              @keydown.up.prevent="move(-1)"
              @keydown.enter.prevent="runSelected"
              @keydown.esc.prevent="close"
            />
            <kbd class="palette-esc">Esc</kbd>
          </div>

          <div class="palette-list">
            <div v-if="!filtered.length" class="palette-empty">未找到匹配项</div>
            <button
              v-for="(item, idx) in filtered"
              :key="item.id"
              type="button"
              class="palette-item"
              :class="{ active: idx === cursor }"
              @mouseenter="cursor = idx"
              @click="execute(item)"
            >
              <span class="palette-badge" :class="`kind-${item.kind}`">{{ item.group }}</span>
              <span class="palette-label">{{ item.label }}</span>
              <span v-if="item.hint" class="palette-hint">{{ item.hint }}</span>
            </button>
          </div>
        </div>
      </div>
    </transition>
  </teleport>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  open: Boolean,
  actions: { type: Array, default: () => [] },
  topics: { type: Array, default: () => [] },
  frames: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:open', 'run-action', 'add-topic', 'select-frame'])

const query = ref('')
const cursor = ref(0)
const inputRef = ref(null)

const allItems = computed(() => {
  const out = props.actions.map(a => ({
    id: `act:${a.id}`,
    kind: 'action',
    group: '操作',
    label: a.label,
    hint: a.shortcut || '',
    payload: a
  }))
  for (const frame of props.frames) {
    out.push({
      id: `frame:${frame}`,
      kind: 'frame',
      group: 'TF',
      label: `切换到 ${frame}`,
      hint: 'Fixed Frame',
      payload: frame
    })
  }
  for (const topic of props.topics) {
    out.push({
      id: `topic:${topic.name}`,
      kind: 'topic',
      group: '话题',
      label: topic.name,
      hint: (topic.messageType || '').split('/').pop(),
      payload: topic
    })
  }
  return out
})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = q
    ? allItems.value.filter(i =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        i.hint.toLowerCase().includes(q)
      )
    : allItems.value
  return list.slice(0, 40)
})

watch(() => props.open, async (isOpen) => {
  if (!isOpen) return
  query.value = ''
  cursor.value = 0
  await nextTick()
  inputRef.value?.focus()
})

watch(query, () => { cursor.value = 0 })

const close = () => emit('update:open', false)

const move = (delta) => {
  const n = filtered.value.length
  if (!n) return
  cursor.value = (cursor.value + delta + n) % n
}

const execute = (item) => {
  if (!item) return
  if (item.kind === 'action') emit('run-action', item.payload.id)
  else if (item.kind === 'topic') emit('add-topic', item.payload)
  else if (item.kind === 'frame') emit('select-frame', item.payload)
  close()
}

const runSelected = () => execute(filtered.value[cursor.value])
</script>

<style scoped>
.palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 4000;
  background: rgba(5, 8, 14, 0.52);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: min(16vh, 130px);
}

.palette-card {
  width: min(540px, calc(100vw - 28px));
  max-height: min(440px, 68dvh);
  display: flex;
  flex-direction: column;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid var(--border-strong);
  border-radius: 16px;
  box-shadow: 0 24px 64px -12px rgba(0, 0, 0, 0.65), inset 0 1px 0 var(--glass-specular, rgba(255, 255, 255, 0.12));
  overflow: hidden;
}

.palette-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-muted);
}

.palette-search-icon {
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--accent);
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  background: var(--accent-soft);
}

.palette-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 14px;
  font-family: var(--font-sans);
}

.palette-input::placeholder {
  color: var(--text-muted);
}

.palette-esc {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--text-muted);
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--border);
  background: var(--neutral-05);
}

.palette-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}

.palette-empty {
  padding: 28px;
  text-align: center;
  color: var(--text-muted);
  font-size: 12.5px;
}

.palette-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-primary);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.palette-item.active {
  background: var(--accent-soft);
  color: var(--text-primary);
}

.palette-badge {
  flex: 0 0 auto;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--neutral-10);
  color: var(--text-secondary);
}

.palette-badge.kind-action {
  background: var(--accent-soft);
  color: var(--accent);
}

.palette-badge.kind-frame {
  background: var(--success-soft);
  color: var(--success);
}

.palette-badge.kind-topic {
  background: var(--viz-cyan-20);
  color: var(--viz-cyan);
}

.palette-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-sans);
}

.palette-hint {
  flex: 0 0 auto;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-muted);
}

.palette-fade-enter-active,
.palette-fade-leave-active {
  transition: opacity 0.14s ease;
}

.palette-fade-enter-from,
.palette-fade-leave-to {
  opacity: 0;
}
</style>
