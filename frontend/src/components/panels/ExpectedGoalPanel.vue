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
          title="将无人机当前位置填入目标坐标"
          @click="fillCurrentPose"
        >填入当前</button>
        <button
          type="button"
          class="mini-link-btn accent"
          :disabled="readOnly"
          title="切换到 2D 目标工具，在 3D 画布中点击并拖拽方向"
          @click="$emit('activate-goal-tool')"
        >画布选点 (G)</button>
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
          type="number"
          class="axis-input"
          :step="stepSize"
          :value="formatAxis(goal[axis.key])"
          @change="onManualInput(axis.key, $event)"
        />
        <div class="axis-steppers">
          <button type="button" class="step-btn" :aria-label="`${axis.label} 减少 ${stepSize}`" @click="nudge(axis.key, -stepSize)">−</button>
          <button type="button" class="step-btn" :aria-label="`${axis.label} 增加 ${stepSize}`" @click="nudge(axis.key, stepSize)">+</button>
        </div>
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
        :model-value="goal.topic"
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
      <el-button size="small" @click="resetGoal">重置</el-button>
      <div class="goal-actions-right">
        <el-button
          size="small"
          :class="{ 'is-preview-on': previewActive }"
          @click="previewGoal"
        >{{ previewActive ? '更新预览' : '3D 预览' }}</el-button>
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
import { computed, ref, watch } from 'vue'

const createDefaultGoal = () => ({ topic: '', x: 0, y: 0, z: 0 })
const normalizeGoal = (goal) => ({
  topic: typeof goal?.topic === 'string' ? goal.topic.trim() : '',
  x: Number(goal?.x) || 0,
  y: Number(goal?.y) || 0,
  z: Number(goal?.z) || 0
})

export default {
  name: 'ExpectedGoalPanel',
  props: {
    readOnly: { type: Boolean, default: false },
    publishing: { type: Boolean, default: false },
    goal: { type: Object, default: () => createDefaultGoal() },
    fixedFrame: { type: String, default: 'map' },
    availableGoalTopics: { type: Array, default: () => [] },
    currentPose: { type: Object, default: null }
  },
  emits: ['goal-update', 'goal-preview', 'goal-publish', 'activate-goal-tool'],
  setup(props, { emit }) {
    const normalizedGoal = computed(() => normalizeGoal(props.goal))
    const stepSize = ref(0.5)
    const stepOptions = [0.1, 0.5, 1, 5]
    const previewActive = ref(false)
    const axes = [
      { key: 'x', label: 'X' },
      { key: 'y', label: 'Y' },
      { key: 'z', label: 'Z' }
    ]

    // Auto-select /goal_pose if nothing is chosen yet and it exists live
    watch(
      () => props.availableGoalTopics,
      (list) => {
        if (!normalizedGoal.value.topic && list?.length) {
          const preferred = list.find(t => t.name === '/goal_pose') || list[0]
          if (preferred?.name) emit('goal-update', { ...normalizedGoal.value, topic: preferred.name })
        }
      },
      { immediate: true }
    )

    const formatAxis = (val) => {
      const n = Number(val) || 0
      return Number(n.toFixed(2))
    }

    const updateCoordinate = (axis, value) => {
      const num = Number(value)
      emit('goal-update', {
        ...normalizedGoal.value,
        [axis]: Number.isFinite(num) ? Number(num.toFixed(3)) : 0
      })
    }

    const onManualInput = (axis, event) => {
      updateCoordinate(axis, event.target?.value)
    }

    const nudge = (axis, delta) => {
      updateCoordinate(axis, (Number(normalizedGoal.value[axis]) || 0) + delta)
    }

    const fillCurrentPose = () => {
      if (!props.currentPose) return
      emit('goal-update', {
        ...normalizedGoal.value,
        x: Number((Number(props.currentPose.x) || 0).toFixed(2)),
        y: Number((Number(props.currentPose.y) || 0).toFixed(2)),
        z: Number((Number(props.currentPose.z) || 0).toFixed(2))
      })
    }

    const updateTopic = (topic) => {
      emit('goal-update', { ...normalizedGoal.value, topic: topic || '' })
    }

    const previewGoal = () => {
      previewActive.value = true
      emit('goal-preview', normalizedGoal.value)
    }

    const publishGoal = () => {
      if (props.readOnly || props.publishing) return
      emit('goal-publish', normalizedGoal.value)
    }

    const resetGoal = () => {
      previewActive.value = false
      emit('goal-update', { ...createDefaultGoal(), topic: normalizedGoal.value.topic })
    }

    return {
      axes,
      stepSize,
      stepOptions,
      previewActive,
      formatAxis,
      onManualInput,
      nudge,
      fillCurrentPose,
      updateTopic,
      previewGoal,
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
  padding-top: 8px;
  border-top: 1px solid var(--border-muted);
}

.goal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-elevated);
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
  font-weight: 500;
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
  padding: 7px 7px 6px;
  border-radius: 10px;
  background: var(--bg-elevated);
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
  height: 28px;
  padding: 0 5px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg-input);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 13px;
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
  height: 22px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--bg-header);
  color: var(--text-primary);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.step-btn:hover {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent-strong-30);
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
  gap: 3px;
  padding: 2px;
  border-radius: 7px;
  background: var(--bg-input);
  border: 1px solid var(--border);
}

.step-pill {
  height: 20px;
  padding: 0 7px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  cursor: pointer;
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
  gap: 8px;
  padding-top: 2px;
}

.goal-actions-right {
  display: flex;
  align-items: center;
  gap: 6px;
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
