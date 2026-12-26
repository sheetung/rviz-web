<template>
  <div class="goal-panel">
    <div class="goal-header">
      <div class="goal-title-group">
        <span class="section-title">目标航点发布</span>
        <span class="frame-pill">{{ fixedFrame || 'map' }}</span>
      </div>
      <div class="goal-quick-links">
        <button
          type="button"
          class="mini-link-btn"
          :disabled="!currentPose"
          title="将无人机当前位置与航向填入目标"
          @click="fillCurrentPose"
        >填入当前</button>
        <button
          type="button"
          class="mini-link-btn accent"
          :class="{ 'is-picking': activeTool === '2d_goal' }"
          :disabled="readOnly"
          title="在 3D 画布中悬停选点并拖拽设置航向 (G)"
          @click="$emit('activate-goal-tool')"
        >{{ activeTool === '2d_goal' ? '选点中… (Esc)' : '画布选点 (G)' }}</button>
      </div>
    </div>

    <!-- Compact 3-Column XYZ Axis Cards -->
    <div class="axis-grid">
      <div v-for="axis in axes" :key="axis.key" class="axis-card" :class="`axis-${axis.key}`">
        <div class="axis-top">
          <span class="axis-label">{{ axis.label }}</span>
          <span class="axis-unit">m</span>
        </div>
        <input
          v-model="axisDrafts[axis.key]"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          spellcheck="false"
          class="axis-input"
          :aria-label="`${axis.label} 目标坐标`"
          @focus="onFieldFocus(axis.key)"
          @input="onAxisInput(axis.key)"
          @blur="onAxisBlur(axis.key)"
          @keydown.enter.prevent="commitAxis(axis.key, $event)"
          @keydown.up.prevent="nudge(axis.key, stepSize)"
          @keydown.down.prevent="nudge(axis.key, -stepSize)"
        />
        <div class="axis-steppers">
          <button type="button" class="step-btn" :aria-label="`${axis.label} 减少 ${stepSize}`" @click="nudge(axis.key, -stepSize)">−</button>
          <button type="button" class="step-btn" :aria-label="`${axis.label} 增加 ${stepSize}`" @click="nudge(axis.key, stepSize)">+</button>
        </div>
      </div>
    </div>

    <!-- Yaw Heading Presets + Numeric Input -->
    <div class="yaw-bar">
      <span class="step-label">航向 Yaw</span>
      <div class="step-pills" role="radiogroup" aria-label="快捷航向">
        <button
          v-for="ang in yawPresets"
          :key="ang"
          type="button"
          class="step-pill"
          :class="{ active: Math.round(normalizedGoal.yaw) === ang }"
          @click="updateYaw(ang)"
        >{{ ang }}°</button>
      </div>
      <div class="yaw-input-wrap">
        <input
          v-model="yawDraft"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          spellcheck="false"
          class="yaw-input"
          aria-label="目标航向角"
          @focus="onFieldFocus('yaw')"
          @input="onYawInput"
          @blur="onYawBlur"
          @keydown.enter.prevent="commitYaw($event)"
          @keydown.up.prevent="updateYaw(normalizedGoal.yaw + 5)"
          @keydown.down.prevent="updateYaw(normalizedGoal.yaw - 5)"
        />
        <span>°</span>
      </div>
    </div>

    <!-- Step Size Pills -->
    <div class="step-bar">
      <span class="step-label">微调步长</span>
      <div class="step-pills" role="radiogroup" aria-label="微调步长">
        <button
          v-for="s in stepOptions"
          :key="s"
          type="button"
          class="step-pill"
          :class="{ active: stepSize === s }"
          @click="stepSize = s"
        >{{ s }}m</button>
      </div>
    </div>

    <!-- Goal Topic Selector -->
    <div class="topic-row">
      <span class="topic-label">目标话题</span>
      <el-select
        :model-value="effectiveTopic"
        size="small"
        filterable
        allow-create
        default-first-option
        clearable
        placeholder="选择或输入 PoseStamped 话题…"
        @update:model-value="updateTopic"
      >
        <el-option
          v-for="topic in availableGoalTopics"
          :key="topic.name"
          :label="topic.name"
          :value="topic.name"
        />
      </el-select>
    </div>

    <!-- Footer Actions -->
    <div class="goal-actions">
      <div class="goal-actions-left">
        <el-button size="small" @click="resetGoal">重置</el-button>
        <el-button v-if="hasPreview" size="small" @click="clearPreview">清除信标</el-button>
      </div>
      <div class="goal-actions-right">
        <el-button
          size="small"
          :class="{ 'is-preview-on': hasPreview }"
          @click="previewGoal"
        >{{ hasPreview ? '更新信标' : '3D 预览' }}</el-button>
        <el-button
          size="small"
          type="primary"
          :disabled="readOnly"
          :loading="publishing"
          :title="readOnly ? '当前后端为只读模式，不支持发布目标' : '向目标话题发布 PoseStamped'"
          @click="publishGoal"
        >发布目标</el-button>
      </div>
    </div>
  </div>
</template>

<script>
import { computed, reactive, ref, watch } from 'vue'

const createDefaultGoal = () => ({ topic: '', x: 0, y: 0, z: 1.5, yaw: 0 })
const normalizeGoal = (goal) => ({
  topic: typeof goal?.topic === 'string' ? goal.topic.trim() : '',
  x: Number(goal?.x) || 0,
  y: Number(goal?.y) || 0,
  z: Number.isFinite(Number(goal?.z)) ? Number(goal.z) : 0,
  yaw: Number(goal?.yaw) || 0
})

export default {
  name: 'ExpectedGoalPanel',
  props: {
    readOnly: { type: Boolean, default: false },
    publishing: { type: Boolean, default: false },
    goal: { type: Object, default: () => createDefaultGoal() },
    fixedFrame: { type: String, default: 'map' },
    availableGoalTopics: { type: Array, default: () => [] },
    currentPose: { type: Object, default: null },
    activeTool: { type: String, default: 'move' },
    hasPreview: { type: Boolean, default: false }
  },
  emits: ['goal-update', 'goal-preview', 'goal-publish', 'goal-clear-preview', 'activate-goal-tool'],
  setup(props, { emit }) {
    const normalizedGoal = computed(() => normalizeGoal(props.goal))
    const stepSize = ref(0.5)
    const stepOptions = [0.1, 0.5, 1, 5]
    const yawPresets = [0, 90, 180, -90]
    const axes = [
      { key: 'x', label: 'X' },
      { key: 'y', label: 'Y' },
      { key: 'z', label: 'Z' }
    ]

    // Prefer configured topic; fall back to /goal_pose purely for UI/publish without dirtying workspace on load
    const preferredGoalTopic = computed(() => {
      const list = props.availableGoalTopics || []
      if (!list.length) return ''
      return (list.find(t => t.name === '/goal_pose') || list[0])?.name || ''
    })
    const effectiveTopic = computed(() => normalizedGoal.value.topic || preferredGoalTopic.value)
    const goalWithTopic = () => ({ ...normalizedGoal.value, topic: effectiveTopic.value })

    const formatAxis = (val) => {
      const n = Number(val) || 0
      return Number(n.toFixed(2))
    }

    const formatYaw = (val) => {
      const n = Number(val) || 0
      return Number(n.toFixed(1))
    }

    const isCompleteNumberString = (raw) => {
      const s = String(raw ?? '').trim()
      return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)
    }

    const axisDrafts = reactive({
      x: String(formatAxis(normalizedGoal.value.x)),
      y: String(formatAxis(normalizedGoal.value.y)),
      z: String(formatAxis(normalizedGoal.value.z))
    })
    const yawDraft = ref(String(formatYaw(normalizedGoal.value.yaw)))
    const focusedField = ref(null)

    const syncDraftFromGoal = (axis, value) => {
      axisDrafts[axis] = String(formatAxis(value))
    }

    const syncYawDraftFromGoal = (value) => {
      yawDraft.value = String(formatYaw(value))
    }

    watch(
      [
        () => normalizedGoal.value.x,
        () => normalizedGoal.value.y,
        () => normalizedGoal.value.z,
        () => normalizedGoal.value.yaw
      ],
      ([x, y, z, yaw]) => {
        if (focusedField.value !== 'x') syncDraftFromGoal('x', x)
        if (focusedField.value !== 'y') syncDraftFromGoal('y', y)
        if (focusedField.value !== 'z') syncDraftFromGoal('z', z)
        if (focusedField.value !== 'yaw') syncYawDraftFromGoal(yaw)
      }
    )

    const normalizeYaw = (value) => {
      let deg = Number(value)
      if (!Number.isFinite(deg)) deg = 0
      deg = ((deg + 180) % 360 + 360) % 360 - 180
      return Number(deg.toFixed(1))
    }

    const updateCoordinate = (axis, value, { syncDraft = true } = {}) => {
      const num = Number(value)
      const sanitized = Number.isFinite(num) ? Number(num.toFixed(3)) : 0
      if (syncDraft) syncDraftFromGoal(axis, sanitized)
      if (sanitized === normalizedGoal.value[axis]) return normalizedGoal.value
      const next = {
        ...normalizedGoal.value,
        [axis]: sanitized
      }
      emit('goal-update', next)
      if (props.hasPreview) emit('goal-preview', next)
      return next
    }

    const updateYaw = (value, { syncDraft = true } = {}) => {
      const deg = normalizeYaw(value)
      if (syncDraft) syncYawDraftFromGoal(deg)
      if (deg === normalizedGoal.value.yaw) return normalizedGoal.value
      const next = { ...normalizedGoal.value, yaw: deg }
      emit('goal-update', next)
      if (props.hasPreview) emit('goal-preview', next)
      return next
    }

    const onFieldFocus = (field) => {
      focusedField.value = field
    }

    const onAxisInput = (axis) => {
      const raw = axisDrafts[axis]
      if (!isCompleteNumberString(raw)) return
      const num = Number(raw.trim())
      if (!Number.isFinite(num)) return
      updateCoordinate(axis, num, { syncDraft: false })
    }

    const commitAxis = (axis, keyEvent = null) => {
      const raw = String(axisDrafts[axis] ?? '').trim()
      const num = Number(raw)
      if (raw !== '' && Number.isFinite(num)) {
        updateCoordinate(axis, num, { syncDraft: true })
      } else {
        syncDraftFromGoal(axis, normalizedGoal.value[axis])
      }
      if (keyEvent?.target?.blur) keyEvent.target.blur()
    }

    const onAxisBlur = (axis) => {
      commitAxis(axis)
      if (focusedField.value === axis) focusedField.value = null
    }

    const onYawInput = () => {
      const raw = yawDraft.value
      if (!isCompleteNumberString(raw)) return
      const num = Number(raw.trim())
      if (!Number.isFinite(num)) return
      updateYaw(num, { syncDraft: false })
    }

    const commitYaw = (keyEvent = null) => {
      const raw = String(yawDraft.value ?? '').trim()
      const num = Number(raw)
      if (raw !== '' && Number.isFinite(num)) {
        updateYaw(num, { syncDraft: true })
      } else {
        syncYawDraftFromGoal(normalizedGoal.value.yaw)
      }
      if (keyEvent?.target?.blur) keyEvent.target.blur()
    }

    const onYawBlur = () => {
      commitYaw()
      if (focusedField.value === 'yaw') focusedField.value = null
    }

    const buildCommittedGoal = () => {
      const committed = { ...goalWithTopic() }
      for (const axis of ['x', 'y', 'z']) {
        const raw = String(axisDrafts[axis] ?? '').trim()
        const num = Number(raw)
        if (raw !== '' && Number.isFinite(num)) {
          committed[axis] = Number(num.toFixed(3))
          syncDraftFromGoal(axis, committed[axis])
        } else {
          syncDraftFromGoal(axis, committed[axis])
        }
      }
      const rawYaw = String(yawDraft.value ?? '').trim()
      const numYaw = Number(rawYaw)
      if (rawYaw !== '' && Number.isFinite(numYaw)) {
        committed.yaw = normalizeYaw(numYaw)
        syncYawDraftFromGoal(committed.yaw)
      } else {
        syncYawDraftFromGoal(committed.yaw)
      }
      return committed
    }

    const nudge = (axis, delta) => updateCoordinate(axis, (Number(normalizedGoal.value[axis]) || 0) + delta)

    const fillCurrentPose = () => {
      if (!props.currentPose) return
      const next = {
        ...normalizedGoal.value,
        x: Number((Number(props.currentPose.x) || 0).toFixed(2)),
        y: Number((Number(props.currentPose.y) || 0).toFixed(2)),
        z: Number((Number(props.currentPose.z) || 0).toFixed(2)),
        yaw: normalizeYaw(Number(props.currentPose.yaw) || 0)
      }
      syncDraftFromGoal('x', next.x)
      syncDraftFromGoal('y', next.y)
      syncDraftFromGoal('z', next.z)
      syncYawDraftFromGoal(next.yaw)
      emit('goal-update', next)
      if (props.hasPreview) emit('goal-preview', next)
    }

    const updateTopic = (topic) => {
      emit('goal-update', { ...normalizedGoal.value, topic: topic || '' })
    }

    const previewGoal = () => emit('goal-preview', buildCommittedGoal())
    const clearPreview = () => emit('goal-clear-preview')

    const publishGoal = () => {
      if (props.readOnly || props.publishing) return
      emit('goal-publish', buildCommittedGoal())
    }

    const resetGoal = () => {
      const next = { ...createDefaultGoal(), topic: normalizedGoal.value.topic }
      syncDraftFromGoal('x', next.x)
      syncDraftFromGoal('y', next.y)
      syncDraftFromGoal('z', next.z)
      syncYawDraftFromGoal(next.yaw)
      emit('goal-clear-preview')
      emit('goal-update', next)
    }

    return {
      axes,
      axisDrafts,
      yawDraft,
      normalizedGoal,
      effectiveTopic,
      stepSize,
      stepOptions,
      yawPresets,
      onFieldFocus,
      onAxisInput,
      onAxisBlur,
      commitAxis,
      onYawInput,
      onYawBlur,
      commitYaw,
      nudge,
      updateYaw,
      fillCurrentPose,
      updateTopic,
      previewGoal,
      clearPreview,
      publishGoal,
      resetGoal
    }
  }
}
</script>

<style scoped>
.goal-panel {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px 12px;
  border-radius: 12px;
  background: var(--surface-card);
  border: 1px solid var(--border-muted);
}

.goal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}

.goal-title-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.section-title {
  font-size: 12px;
  font-weight: 650;
  color: var(--text-primary);
}

.frame-pill {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--neutral-10);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 10px;
}

.goal-quick-links {
  display: flex;
  align-items: center;
  gap: 5px;
}

.mini-link-btn {
  height: 23px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-field);
  color: var(--text-secondary);
  font-size: 10.5px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.mini-link-btn:hover:not(:disabled) {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.mini-link-btn.accent {
  background: var(--accent-soft);
  border-color: var(--accent-strong-30);
  color: var(--accent);
  font-weight: 550;
}

.mini-link-btn.accent.is-picking {
  background: var(--warning-soft);
  border-color: color-mix(in srgb, var(--warning) 55%, transparent);
  color: var(--warning);
  font-weight: 600;
}

.mini-link-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.axis-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.axis-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 6px 5px;
  border-radius: 10px;
  background: var(--surface-field);
  border: 1px solid var(--border-muted);
  border-top: 2px solid var(--accent);
  min-width: 0;
}

.axis-card.axis-x { border-top-color: var(--axis-x); }
.axis-card.axis-y { border-top-color: var(--axis-y); }
.axis-card.axis-z { border-top-color: var(--axis-z); }

.axis-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.axis-label {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--text-secondary);
}

.axis-unit {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
}

.axis-input {
  width: 100%;
  height: 27px;
  padding: 0 5px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-card);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 12.5px;
  font-weight: 600;
  text-align: center;
  outline: none;
  -moz-appearance: textfield;
}

.axis-input::-webkit-inner-spin-button,
.axis-input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.axis-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.axis-steppers {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 3px;
}

.step-btn {
  height: 21px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--surface-card);
  color: var(--text-primary);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.step-btn:hover {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent-strong-30);
}

.yaw-bar {
  display: flex;
  align-items: center;
  gap: 6px;
}

.yaw-bar .step-pills {
  flex: 1;
  justify-content: space-between;
}

.yaw-input-wrap {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 5px 0 4px;
  height: 24px;
  border-radius: 6px;
  background: var(--surface-field);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--text-muted);
}

.yaw-input {
  width: 36px;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  text-align: right;
  -moz-appearance: textfield;
}

.yaw-input::-webkit-inner-spin-button,
.yaw-input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.step-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.step-label,
.topic-label {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
}

.step-pills {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--surface-field);
  border: 1px solid var(--border);
}

.step-pill {
  flex: 1 1 auto;
  height: 20px;
  padding: 0 5px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  cursor: pointer;
  white-space: nowrap;
}

.step-pill.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.topic-row {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}

.goal-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 2px;
}

.goal-actions-left,
.goal-actions-right {
  display: flex;
  align-items: center;
  gap: 5px;
}

.goal-actions :deep(.el-button) {
  margin-left: 0 !important;
}

.goal-actions :deep(.is-preview-on) {
  border-color: var(--warning) !important;
  color: var(--warning) !important;
  background: var(--warning-soft) !important;
}
</style>
