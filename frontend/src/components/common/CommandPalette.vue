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
              placeholder="搜索快捷操作、坐标系或可视化话题…"
              @keydown.down.prevent="move(1)"
              @keydown.up.prevent="move(-1)"
              @keydown.enter.prevent="runSelected"
              @keydown.esc.prevent="close"
            />
            <kbd class="palette-esc">Esc</kbd>
          </div>

          <div class="palette-list">
            <div v-if="!flatFiltered.length" class="palette-empty">未找到匹配项</div>

            <template v-for="section in groupedSections" :key="section.kind">
              <div class="palette-group-title">{{ section.title }}</div>
              <button
                v-for="item in section.items"
                :key="item.id"
                type="button"
                class="palette-item"
                :class="{ active: item.flatIndex === cursor }"
                @mouseenter="cursor = item.flatIndex"
                @click="execute(item)"
              >
                <span class="palette-dot" :class="`kind-${item.kind}`" aria-hidden="true"></span>
                <span class="palette-label" :class="{ mono: item.kind !== 'action' }">{{ item.label }}</span>
                <span v-if="item.hint" class="palette-hint">{{ item.hint }}</span>
              </button>
            </template>
          </div>

          <div class="palette-footer">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>Enter</kbd> 执行</span>
            <span><kbd>Esc</kbd> 关闭</span>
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

const RENDERABLE_SUFFIXES = ['PointCloud2', 'LaserScan', 'Marker', 'MarkerArray', 'Path', 'Odometry', 'PoseStamped', 'PoseWithCovarianceStamped', 'PositionCommand']
const isRenderable = (msgType = '') => RENDERABLE_SUFFIXES.some(s => String(msgType).endsWith(s))

const allItems = computed(() => {
  const out = props.actions.map(a => ({
    id: `act:${a.id}`,
    kind: 'action',
    label: a.label,
    hint: a.shortcut || '',
    payload: a
  }))
  for (const frame of props.frames) {
    out.push({
      id: `frame:${frame}`,
      kind: 'frame',
      label: frame,
      hint: '切换 Fixed Frame',
      payload: frame
    })
  }
  const sortedTopics = [...props.topics].sort((a, b) => {
    const ar = isRenderable(a.messageType) ? 0 : 1
    const br = isRenderable(b.messageType) ? 0 : 1
    return ar - br || a.name.localeCompare(b.name)
  })
  for (const topic of sortedTopics) {
    out.push({
      id: `topic:${topic.name}`,
      kind: 'topic',
      label: topic.name,
      hint: (topic.messageType || '').split('/').pop(),
      payload: topic
    })
  }
  return out
})

const flatFiltered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = q
    ? allItems.value.filter(i =>
        i.label.toLowerCase().includes(q) ||
        i.hint.toLowerCase().includes(q)
      )
    : allItems.value
  return list.slice(0, 40)
})

const GROUP_META = [
  { kind: 'action', title: '快捷操作' },
  { kind: 'frame', title: 'TF 坐标系' },
  { kind: 'topic', title: '添加可视化话题' }
]

const groupedSections = computed(() => {
  let idx = 0
  return GROUP_META.map(g => {
    const items = flatFiltered.value
      .filter(i => i.kind === g.kind)
      .map(i => ({ ...i, flatIndex: idx++ }))
    return { ...g, items }
  }).filter(s => s.items.length > 0)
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
  const n = flatFiltered.value.length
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

const runSelected = () => {
  for (const s of groupedSections.value) {
    const found = s.items.find(i => i.flatIndex === cursor.value)
    if (found) return execute(found)
  }
}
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
  padding-top: min(15vh, 120px);
}

.palette-card {
  width: min(560px, calc(100vw - 28px));
  max-height: min(460px, 70dvh);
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
  font-size: 13.5px;
  font-family: var(--font-sans);
}

.palette-input::placeholder {
  color: var(--text-muted);
}

.palette-esc {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--border);
  background: var(--neutral-05);
}

.palette-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px 8px 10px;
}

.palette-group-title {
  padding: 8px 10px 4px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.03em;
}

.palette-empty {
  padding: 32px;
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
}

.palette-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: var(--accent);
}

.palette-dot.kind-frame { background: var(--success); }
.palette-dot.kind-topic { background: var(--viz-cyan); }

.palette-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.palette-label.mono {
  font-family: var(--font-mono);
  font-size: 12px;
}

.palette-hint {
  flex: 0 0 auto;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--text-muted);
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--neutral-05);
  border: 1px solid var(--border-muted);
}

.palette-footer {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 14px;
  border-top: 1px solid var(--border-muted);
  background: var(--neutral-05);
  font-size: 11px;
  color: var(--text-muted);
}

.palette-footer span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.palette-footer kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--bg-panel);
  color: var(--text-secondary);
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
