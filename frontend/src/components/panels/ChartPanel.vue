<template>
  <div class="chart-panel">
    <!-- Single-row Studio Toolbar -->
    <div class="chart-controls">
      <div class="controls-left">
        <button type="button" class="studio-btn primary" @click="openSignalBrowser">
          <el-icon :size="13"><Plus /></el-icon>
          <span>添加信号</span>
        </button>

        <button
          type="button"
          class="studio-btn live-pill"
          :class="{ paused: isPaused }"
          :title="isPaused ? '点击恢复实时刷新' : '点击暂停当前波形'"
          @click="pauseChart"
        >
          <span class="live-dot" aria-hidden="true"></span>
          <span>{{ isPaused ? '已暂停' : 'LIVE' }}</span>
        </button>

        <button
          type="button"
          class="studio-icon-btn"
          :disabled="dataSeries.length === 0"
          title="清空曲线数据"
          aria-label="清空曲线数据"
          @click="clearChart"
        >
          <el-icon :size="14"><Delete /></el-icon>
        </button>

        <button
          type="button"
          class="studio-icon-btn"
          title="回到实时并重置缩放"
          aria-label="回到实时"
          @click="resetZoom"
        >
          <el-icon :size="14"><Refresh /></el-icon>
        </button>
      </div>

      <div class="window-pills" role="radiogroup" aria-label="时间窗口">
        <button
          v-for="opt in windowOptions"
          :key="opt.value"
          type="button"
          class="window-pill"
          :class="{ active: timeWindow === opt.value }"
          @click="onTimeWindowChange(opt.value)"
        >{{ opt.label }}</button>
      </div>

      <div class="controls-right">
        <span class="series-count-label">{{ dataSeries.length }} 条曲线</span>
        <button
          type="button"
          class="studio-icon-btn"
          title="收起实时曲线"
          aria-label="收起实时曲线"
          @click="$emit('close')"
        >
          <el-icon :size="14"><Close /></el-icon>
        </button>
      </div>
    </div>

    <!-- Compact Legend Strip with Live Readouts -->
    <div v-if="dataSeries.length > 0" class="series-strip">
      <div
        v-for="series in dataSeries"
        :key="series.id"
        class="series-chip"
        :class="{ disabled: !series.visible }"
        :title="`${series.topic} · ${series.fieldPath}`"
      >
        <span class="series-color" :style="{ backgroundColor: series.color }"></span>
        <span class="series-chip-name">{{ series.name }}</span>
        <strong class="series-chip-val">{{ latestValueForSeries(series) }}</strong>
        <button
          type="button"
          class="chip-btn"
          :title="series.visible ? '隐藏' : '显示'"
          @click="toggleSeriesVisibility(series.id)"
        >
          <el-icon :size="12"><View v-if="series.visible" /><Hide v-else /></el-icon>
        </button>
        <button
          type="button"
          class="chip-btn danger"
          title="移除曲线"
          @click="removeDataSeries(series.id)"
        >
          <el-icon :size="12"><Close /></el-icon>
        </button>
      </div>
    </div>

    <!-- Main Oscilloscope Canvas -->
    <div class="chart-container" ref="chartContainer">
      <svg
        v-if="chartReady"
        v-show="dataSeries.length > 0"
        class="chart-svg"
        :width="chartSize.width"
        :height="chartSize.height"
        @mousedown="startPan"
        @mousemove="e => { handlePan(e); onChartHover(e) }"
        @mouseup="endPan"
        @mouseleave="() => { endPan(); onChartLeave() }"
        @wheel="handleZoom"
      >
        <!-- Tick-aligned dashed grid lines -->
        <g class="grid-lines">
          <line
            v-for="(tick, idx) in yTicks"
            :key="`gy-${idx}`"
            :x1="currentMargin.left"
            :y1="tick.y"
            :x2="chartSize.width - currentMargin.right"
            :y2="tick.y"
            class="grid-line"
          />
          <line
            v-for="(tick, idx) in xTicks"
            :key="`gx-${idx}`"
            :x1="tick.x"
            :y1="currentMargin.top"
            :x2="tick.x"
            :y2="chartSize.height - currentMargin.bottom"
            class="grid-line"
          />
        </g>

        <!-- Axes -->
        <g class="y-axis">
          <line
            :x1="currentMargin.left"
            :y1="currentMargin.top"
            :x2="currentMargin.left"
            :y2="chartSize.height - currentMargin.bottom"
            class="axis-line"
          />
          <text
            v-for="(tick, index) in yTicks"
            :key="`y-${index}`"
            :x="currentMargin.left - 8"
            :y="tick.y + 3.5"
            text-anchor="end"
            class="axis-label"
          >{{ formatYAxisTick(tick.value, yTicks) }}</text>
        </g>

        <g class="x-axis">
          <line
            :x1="currentMargin.left"
            :y1="chartSize.height - currentMargin.bottom"
            :x2="chartSize.width - currentMargin.right"
            :y2="chartSize.height - currentMargin.bottom"
            class="axis-line"
          />
          <text
            v-for="(tick, index) in xTicks"
            :key="`x-${index}`"
            :x="tick.x"
            :y="chartSize.height - currentMargin.bottom + 16"
            text-anchor="middle"
            class="axis-label"
          >{{ tick.label }}</text>
        </g>

        <!-- Area gradients -->
        <defs>
          <linearGradient
            v-for="series in visibleDataSeries"
            :key="`grad-${series.id}`"
            :id="`series-grad-${series.id}`"
            x1="0" y1="0" x2="0" y2="1"
          >
            <stop offset="0%" :stop-color="series.color" stop-opacity="0.22" />
            <stop offset="100%" :stop-color="series.color" stop-opacity="0.01" />
          </linearGradient>
        </defs>

        <g class="data-areas">
          <path
            v-for="series in visibleDataSeries"
            :key="`area-${series.id}`"
            :d="getAreaPath(series.data)"
            :fill="`url(#series-grad-${series.id})`"
            :style="{ opacity: series.visible ? 1 : 0 }"
          />
        </g>

        <g class="data-lines">
          <path
            v-for="series in visibleDataSeries"
            :key="`series-${series.id}`"
            :d="getLinePath(series.data)"
            :stroke="series.color"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-linecap="round"
            fill="none"
            class="data-line"
            :style="{ opacity: series.visible ? 0.96 : 0 }"
          />
        </g>

        <!-- Hover crosshair -->
        <line
          v-if="hoverReadout"
          :x1="hoverReadout.x"
          :y1="currentMargin.top"
          :x2="hoverReadout.x"
          :y2="chartSize.height - currentMargin.bottom"
          stroke="var(--accent)"
          stroke-width="1"
          stroke-dasharray="3 3"
          opacity="0.75"
          pointer-events="none"
        />

        <!-- Live head dots -->
        <g class="data-points">
          <g v-for="series in visibleDataSeries" :key="`points-${series.id}`">
            <template v-for="(point, pointIndex) in getVisibleDataPoints(series.data)" :key="`point-${series.id}-${pointIndex}`">
              <circle
                :cx="getX(point.time)"
                :cy="getY(point.value)"
                r="7.5"
                :fill="series.color"
                class="live-pulse"
              />
              <circle
                :cx="getX(point.time)"
                :cy="getY(point.value)"
                r="3.2"
                :fill="series.color"
                stroke="var(--bg-panel)"
                stroke-width="1.5"
              />
            </template>
          </g>
        </g>

        <!-- Non-overlapping right-edge live value badges with leader lines -->
        <g class="live-badges">
          <g v-for="badge in liveBadges" :key="`badge-${badge.id}`">
            <line
              v-if="Math.abs(badge.y - badge.rawY) > 1"
              :x1="chartSize.width - currentMargin.right"
              :y1="badge.rawY"
              :x2="chartSize.width - currentMargin.right + 6"
              :y2="badge.y"
              :stroke="badge.color"
              stroke-width="1"
              opacity="0.6"
            />
            <g :transform="`translate(${(chartSize.width - currentMargin.right + 6).toFixed(1)}, ${badge.y.toFixed(1)})`">
              <rect
                x="0" y="-9" width="64" height="18" rx="5"
                class="live-badge-bg"
                :stroke="badge.color"
                stroke-width="1.25"
              />
              <rect x="0" y="-9" width="4" height="18" rx="2" :fill="badge.color" />
              <text x="35" y="3.5" text-anchor="middle" class="live-badge-text">{{ badge.text }}</text>
            </g>
          </g>
        </g>
      </svg>

      <!-- Hover tooltip -->
      <div v-if="hoverReadout && dataSeries.length > 0" class="chart-hover-tooltip" :style="hoverReadout.style">
        <div class="tooltip-time">{{ hoverReadout.timeLabel }}</div>
        <div v-for="item in hoverReadout.items" :key="item.id" class="tooltip-row">
          <span class="tooltip-dot" :style="{ backgroundColor: item.color }"></span>
          <span class="tooltip-name">{{ item.name }}</span>
          <strong class="tooltip-val">{{ item.value }}</strong>
        </div>
      </div>

      <!-- Empty state -->
      <div v-if="dataSeries.length === 0 && chartReady" class="chart-empty-state">
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none" class="empty-chart-icon">
          <polyline points="6,36 16,26 26,30 36,16 42,12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.7" />
          <circle cx="42" cy="12" r="2.8" fill="currentColor" />
        </svg>
        <strong>实时信号示波器</strong>
        <span>从 ROS 话题中选择数值字段，支持多曲线叠加、滚轮缩放与十字准星</span>
        <el-button type="primary" size="small" @click="openSignalBrowser">
          <el-icon><Plus /></el-icon>
          浏览并添加信号
        </el-button>
      </div>

      <div v-else-if="chartReady && !hoverReadout" class="chart-interaction-hint">
        滚轮缩放 · 拖动回看
      </div>

      <div v-if="!chartReady" class="chart-loading">
        <div class="loading-spinner"></div>
        <span>初始化示波器...</span>
      </div>
    </div>

    <!-- Centered Dual-Pane Signal Browser Modal -->
    <teleport to="body">
      <transition name="sig-modal-fade">
        <div v-if="showTopicSelector" class="signal-backdrop" @mousedown.self="showTopicSelector = false">
          <div class="signal-modal" role="dialog" aria-modal="true" aria-label="添加信号">
            <div class="signal-header">
              <div>
                <strong>信号浏览器</strong>
                <small>左侧选择话题，右侧勾选需要绘制的数值字段</small>
              </div>
              <div class="signal-header-actions">
                <button type="button" class="studio-btn" @click="loadTopics(true)">
                  <el-icon :size="13"><Refresh /></el-icon>
                  <span>刷新话题</span>
                </button>
                <button type="button" class="studio-icon-btn" aria-label="关闭" @click="showTopicSelector = false">
                  <el-icon :size="15"><Close /></el-icon>
                </button>
              </div>
            </div>

            <div class="signal-body">
              <!-- Left Pane: Topics -->
              <div class="signal-topics-pane">
                <div class="pane-search">
                  <el-input
                    v-model="topicSearchText"
                    size="small"
                    placeholder="搜索话题或类型…"
                    clearable
                  >
                    <template #prefix><el-icon><Search /></el-icon></template>
                  </el-input>
                </div>
                <div class="pane-stats">
                  <span>共 {{ availableTopics.length }} 个话题</span>
                  <span class="active-stat">{{ activeTopicCount }} 个活跃</span>
                </div>
                <div class="topics-scroll">
                  <div v-if="filteredAvailableTopics.length === 0" class="pane-empty">
                    <p>未找到可绘图话题</p>
                    <el-button size="small" type="primary" @click="debugRosConnection">诊断连接</el-button>
                  </div>
                  <button
                    v-for="topic in filteredAvailableTopics"
                    :key="topic.value"
                    type="button"
                    class="sig-topic-row"
                    :class="{ active: selectedTopic?.value === topic.value, inactive: !topic.isActive }"
                    @click="selectSignalTopic(topic)"
                  >
                    <div class="sig-topic-top">
                      <span class="sig-topic-name">{{ topic.label }}</span>
                      <span class="sig-hz-pill" :class="{ live: topic.isActive }">{{ topic.status }}</span>
                    </div>
                    <div class="sig-topic-path">{{ topic.fullName }}</div>
                  </button>
                </div>
              </div>

              <!-- Right Pane: Grouped Fields -->
              <div class="signal-fields-pane">
                <template v-if="selectedTopic">
                  <div class="fields-pane-header">
                    <div class="selected-topic-meta">
                      <strong :title="selectedTopic.fullName">{{ selectedTopic.fullName }}</strong>
                      <small>{{ selectedTopic.messageType }}</small>
                    </div>
                    <label class="show-nonplot-toggle">
                      <el-switch v-model="showNonPlottable" size="small" />
                      <span>全部字段</span>
                    </label>
                  </div>

                  <div class="fields-scroll">
                    <div
                      v-for="group in groupedSelectedFields"
                      :key="group.key"
                      class="field-group"
                    >
                      <div class="field-group-header">
                        <span>{{ group.label }}</span>
                        <button
                          v-if="group.plottableFields.length > 1"
                          type="button"
                          class="group-add-all"
                          @click="toggleGroupFields(selectedTopic, group.plottableFields)"
                        >{{ isGroupAllSelected(selectedTopic.value, group.plottableFields) ? '移除整组' : `+ 全选 ${group.plottableFields.length} 项` }}</button>
                      </div>
                      <div class="field-group-grid">
                        <button
                          v-for="field in group.fields"
                          :key="`${selectedTopic.value}.${field.path}`"
                          type="button"
                          class="sig-field-row"
                          :class="{
                            selected: isFieldSelected(selectedTopic.value, field.path),
                            disabled: !isFieldPlottable(field.type) && !field.isParsing
                          }"
                          :disabled="!isFieldPlottable(field.type)"
                          @click="isFieldPlottable(field.type) && addDataSeries(selectedTopic.value, field, selectedTopic.messageType)"
                        >
                          <span class="field-check" :class="{ checked: isFieldSelected(selectedTopic.value, field.path) }">
                            {{ isFieldSelected(selectedTopic.value, field.path) ? '✓' : '' }}
                          </span>
                          <span class="sig-field-name">{{ field.name }}</span>
                          <span class="sig-field-type">{{ field.isParsing ? '解析中…' : field.type }}</span>
                        </button>
                      </div>
                    </div>
                    <div v-if="groupedSelectedFields.length === 0" class="pane-empty">
                      <p>暂无可绘制的数值字段</p>
                    </div>
                  </div>
                </template>
                <div v-else class="pane-empty fields-placeholder">
                  <span>请在左侧选择一个话题以浏览数值字段</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </transition>
    </teleport>
  </div>
</template>

<script>
import { computed, ref, watch } from 'vue'
import { Delete, Plus, Close, Search, Refresh, View, Hide } from '@element-plus/icons-vue'
import { useRosClient } from '../../composables/useRosClient'
import { getFieldTypeInfo, isFieldPlottable } from '../../utils/chartFields.js'
import { formatYAxisTick } from '../../utils/chartTopics.js'
import { useChartTopics } from '../../composables/useChartTopics.js'
import { useChartSubscriptions } from '../../composables/useChartSubscriptions.js'
import { useChartViewport } from '../../composables/useChartViewport.js'

const GROUP_LABELS = {
  'pose.pose.position': '位置 · Position',
  'pose.pose.orientation': '姿态 · Orientation',
  'pose.position': '位置 · Position',
  'pose.orientation': '姿态 · Orientation',
  'twist.twist.linear': '线速度 · Linear',
  'twist.twist.angular': '角速度 · Angular',
  'twist.linear': '线速度 · Linear',
  'twist.angular': '角速度 · Angular',
  linear: '线速度 · Linear',
  angular: '角速度 · Angular',
  linear_acceleration: '加速度 · Accel',
  angular_velocity: '角速度 · Gyro',
  force: '力 · Force',
  torque: '力矩 · Torque'
}

export default {
  name: 'ChartPanel',
  components: { Delete, Plus, Close, Search, Refresh, View, Hide },
  props: {
    active: { type: Boolean, default: true },
    compact: { type: Boolean, default: false }
  },
  emits: ['close'],
  setup(props) {
    const rosClient = useRosClient()
    const topics = useChartTopics(props, rosClient)
    const series = useChartSubscriptions(props, rosClient, topics.availableTopics)
    const viewport = useChartViewport(props, series.visibleDataSeries, series.timeWindow, series.isPaused, series.renderNow)

    const showTopicSelector = ref(false)
    const showNonPlottable = ref(false)
    const selectedTopicValue = ref('')

    const windowOptions = [
      { label: '10s', value: 10 },
      { label: '30s', value: 30 },
      { label: '1m', value: 60 },
      { label: '5m', value: 300 },
      { label: '10m', value: 600 }
    ]

    const onTimeWindowChange = seconds => {
      series.changeWindow(seconds)
      viewport.resetTimeAxis()
    }

    const activeTopicCount = computed(() =>
      topics.availableTopics.value.filter(t => t.isActive).length
    )

    const selectedTopic = computed(() =>
      topics.availableTopics.value.find(t => t.value === selectedTopicValue.value) || null
    )

    const selectSignalTopic = (topic) => {
      selectedTopicValue.value = topic.value
      if (!series.expandedTopics.value.includes(topic.value)) {
        series.expandTopic(topic)
      }
    }

    const openSignalBrowser = () => {
      showTopicSelector.value = true
      if (!selectedTopicValue.value && topics.filteredAvailableTopics.value.length) {
        selectSignalTopic(topics.filteredAvailableTopics.value[0])
      }
    }

    watch(() => topics.filteredAvailableTopics.value, (list) => {
      if (showTopicSelector.value && !selectedTopicValue.value && list.length) {
        selectSignalTopic(list[0])
      }
    })

    const groupedSelectedFields = computed(() => {
      if (!selectedTopic.value) return []
      const raw = series.getTopicFields(selectedTopic.value) || []
      const visible = showNonPlottable.value
        ? raw
        : raw.filter(f => isFieldPlottable(f.type) || f.isParsing)
      const groups = new Map()
      for (const f of visible) {
        const parts = String(f.path || '').split('.')
        const prefix = parts.length > 1 ? parts.slice(0, -1).join('.') : '_root'
        const label = GROUP_LABELS[prefix] || (prefix === '_root' ? '数值字段' : prefix)
        if (!groups.has(prefix)) groups.set(prefix, { key: prefix, label, fields: [], plottableFields: [] })
        const g = groups.get(prefix)
        g.fields.push(f)
        if (isFieldPlottable(f.type)) g.plottableFields.push(f)
      }
      return Array.from(groups.values())
    })

    const isGroupAllSelected = (topicName, fields) =>
      fields.length > 0 && fields.every(f => series.isFieldSelected(topicName, f.path))

    const toggleGroupFields = (topic, fields) => {
      const allOn = isGroupAllSelected(topic.value, fields)
      for (const f of fields) {
        const selected = series.isFieldSelected(topic.value, f.path)
        if (allOn && selected) series.addDataSeries(topic.value, f, topic.messageType)
        else if (!allOn && !selected) series.addDataSeries(topic.value, f, topic.messageType)
      }
    }

    return {
      ...topics,
      ...series,
      ...viewport,
      showTopicSelector,
      showNonPlottable,
      selectedTopic,
      activeTopicCount,
      windowOptions,
      groupedSelectedFields,
      selectSignalTopic,
      openSignalBrowser,
      isGroupAllSelected,
      toggleGroupFields,
      getFieldTypeInfo,
      isFieldPlottable,
      formatYAxisTick,
      onTimeWindowChange
    }
  }
}
</script>

<style scoped>
.chart-panel {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.chart-controls {
  height: 38px;
  flex: 0 0 38px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  gap: 8px;
  border-bottom: 1px solid var(--border-muted);
  background: transparent;
}

.controls-left,
.controls-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.studio-btn {
  height: 26px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface-card);
  color: var(--text-primary);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.14s ease;
}

.studio-btn:hover {
  border-color: var(--border-strong);
  background: var(--bg-hover);
}

.studio-btn.primary {
  background: var(--accent-dark);
  border-color: transparent;
  color: #fff;
}

.studio-btn.primary:hover {
  background: var(--accent-mid);
}

.live-pill {
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--success);
  border-color: color-mix(in srgb, var(--success) 35%, transparent);
  background: var(--success-soft);
}

.live-pill .live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 6px var(--success);
}

.live-pill.paused {
  color: var(--warning);
  border-color: color-mix(in srgb, var(--warning) 35%, transparent);
  background: var(--warning-soft);
}

.live-pill.paused .live-dot {
  background: var(--warning);
  box-shadow: none;
}

.studio-icon-btn {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.14s ease;
}

.studio-icon-btn:hover:not(:disabled) {
  background: var(--bg-hover);
  border-color: var(--border);
  color: var(--text-primary);
}

.studio-icon-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.window-pills {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--surface-field);
  border: 1px solid var(--border);
}

.window-pill {
  height: 22px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  cursor: pointer;
}

.window-pill:hover {
  color: var(--text-primary);
}

.window-pill.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.series-count-label {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
}

.series-strip {
  flex: 0 0 auto;
  min-height: 28px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  overflow-x: auto;
  border-bottom: 1px solid var(--border-muted);
}

.series-chip {
  flex: 0 0 auto;
  height: 22px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 4px 0 8px;
  background: var(--surface-card);
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-primary);
  font-size: 11px;
}

.series-chip.disabled { opacity: 0.45; }

.series-color {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: 0 0 auto;
}

.series-chip-name {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
}

.series-chip-val {
  flex: 0 0 auto;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
  color: var(--text-primary);
}

.chip-btn {
  width: 18px;
  height: 18px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.chip-btn:hover {
  background: var(--bg-active);
  color: var(--text-primary);
}

.chip-btn.danger:hover {
  color: var(--danger);
}

.chart-container {
  flex: 1;
  position: relative;
  min-height: 0;
  min-width: 0;
  margin: 4px 6px 6px;
  border-radius: 10px;
  background: var(--surface-chart);
  border: 1px solid var(--border-muted);
  overflow: hidden;
}

.chart-svg {
  width: 100%;
  height: 100%;
  cursor: grab;
  display: block;
}

.chart-svg:active { cursor: grabbing; }

.grid-line {
  stroke: var(--border-strong);
  stroke-opacity: 0.35;
  stroke-width: 1;
  stroke-dasharray: 3 4;
}

.axis-line {
  stroke: var(--border-strong);
  stroke-width: 1;
}

.axis-label {
  font-family: var(--font-mono);
  font-size: 10px;
  fill: var(--text-muted);
}

.live-pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: chartPulse 1.8s ease-in-out infinite;
}

@keyframes chartPulse {
  0%, 100% { transform: scale(1); opacity: 0.3; }
  50% { transform: scale(1.6); opacity: 0.06; }
}

.live-badge-bg {
  fill: var(--surface-glass-solid);
}

.live-badge-text {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  fill: var(--text-primary);
}

.chart-hover-tooltip {
  position: absolute;
  z-index: 8;
  min-width: 148px;
  padding: 6px 9px;
  border-radius: 9px;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border-strong);
  box-shadow: var(--shadow-md);
  pointer-events: none;
  font-size: 11px;
}

.tooltip-time {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.tooltip-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 1px 0;
}

.tooltip-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: 0 0 auto;
}

.tooltip-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
}

.tooltip-val {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.chart-empty-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 16px;
  color: var(--text-secondary);
  text-align: center;
}

.chart-empty-state strong {
  color: var(--text-primary);
  font-size: 13px;
}

.chart-empty-state span {
  font-size: 11.5px;
  color: var(--text-muted);
}

.empty-chart-icon {
  color: var(--accent);
}

.chart-interaction-hint {
  position: absolute;
  right: 82px;
  top: 6px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-hint);
  color: var(--text-muted);
  font-size: 10px;
  pointer-events: none;
}

.chart-loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-muted);
  font-size: 12px;
}

.loading-spinner {
  width: 18px;
  height: 18px;
  border: 2px solid var(--neutral-30);
  border-top: 2px solid var(--accent);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Signal Browser Modal */
.signal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 4100;
  background: rgba(5, 8, 14, 0.54);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.signal-modal {
  width: min(680px, 94vw);
  height: min(460px, 76dvh);
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid var(--border-strong);
  box-shadow: 0 28px 64px -14px rgba(0, 0, 0, 0.65), inset 0 1px 0 var(--glass-specular);
  overflow: hidden;
}

.signal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-muted);
}

.signal-header strong {
  display: block;
  font-size: 14px;
  font-weight: 650;
  color: var(--text-primary);
}

.signal-header small {
  display: block;
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
}

.signal-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.signal-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
}

.signal-topics-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--border-muted);
  background: var(--neutral-05);
}

.pane-search {
  padding: 10px 10px 6px;
}

.pane-stats {
  display: flex;
  justify-content: space-between;
  padding: 0 12px 7px;
  font-size: 10.5px;
  color: var(--text-muted);
}

.active-stat {
  color: var(--success);
  font-weight: 600;
}

.topics-scroll,
.fields-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 8px 10px;
}

.sig-topic-row {
  width: 100%;
  display: grid;
  gap: 2px;
  padding: 7px 9px;
  margin-bottom: 3px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.sig-topic-row:hover {
  background: var(--bg-hover);
}

.sig-topic-row.active {
  background: var(--accent-soft);
  border-color: var(--accent-strong-30);
}

.sig-topic-row.inactive {
  opacity: 0.72;
}

.sig-topic-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.sig-topic-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sig-hz-pill {
  flex: 0 0 auto;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--neutral-10);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9.5px;
}

.sig-hz-pill.live {
  background: var(--success-soft);
  color: var(--success);
  font-weight: 600;
}

.sig-topic-path {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.signal-fields-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.fields-pane-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-muted);
}

.selected-topic-meta {
  min-width: 0;
  display: grid;
  gap: 1px;
}

.selected-topic-meta strong {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.selected-topic-meta small {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
}

.show-nonplot-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
  cursor: pointer;
}

.field-group {
  margin-top: 10px;
}

.field-group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 5px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-muted);
}

.group-add-all {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  padding: 1px 5px;
  border-radius: 5px;
}

.group-add-all:hover {
  background: var(--accent-soft);
}

.field-group-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}

.sig-field-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  color: var(--text-primary);
  font-size: 11.5px;
  text-align: left;
  cursor: pointer;
  transition: all 0.12s ease;
}

.sig-field-row:hover:not(:disabled) {
  border-color: var(--accent-strong-30);
  background: var(--bg-hover);
}

.sig-field-row.selected {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.sig-field-row:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.field-check {
  width: 15px;
  height: 15px;
  flex: 0 0 15px;
  border-radius: 4px;
  border: 1px solid var(--border-strong);
  display: grid;
  place-items: center;
  font-size: 10px;
  color: #fff;
}

.field-check.checked {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
}

.sig-field-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sig-field-type {
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--text-muted);
}

.pane-empty {
  padding: 28px 14px;
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.fields-placeholder {
  height: 100%;
  justify-content: center;
}

.sig-modal-fade-enter-active,
.sig-modal-fade-leave-active {
  transition: opacity 0.14s ease;
}

.sig-modal-fade-enter-from,
.sig-modal-fade-leave-to {
  opacity: 0;
}

@media (max-width: 700px) {
  .window-pills,
  .series-count-label {
    display: none;
  }
  .signal-body {
    grid-template-columns: 1fr;
    grid-template-rows: 180px 1fr;
  }
  .signal-topics-pane {
    border-right: 0;
    border-bottom: 1px solid var(--border-muted);
  }
  .field-group-grid {
    grid-template-columns: 1fr;
  }
}
</style>
