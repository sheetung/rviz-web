<template>
  <div class="chart-panel">
    <!-- 主工具栏 -->
    <div class="chart-controls">
      <div class="controls-left">
        <el-button size="small" @click="showTopicSelector = !showTopicSelector" :type="showTopicSelector ? 'primary' : 'default'">
          <el-icon><Plus /></el-icon>
          添加曲线
        </el-button>

        <el-button-group size="small">
          <el-button @click="pauseChart" :type="isPaused ? 'primary' : 'default'">
            <el-icon>
              <VideoPause v-if="!isPaused" />
              <VideoPlay v-else />
            </el-icon>
            {{ isPaused ? '继续实时' : '暂停显示' }}
          </el-button>
          <el-button :disabled="dataSeries.length === 0" @click="clearChart">
            <el-icon><Delete /></el-icon>
            清空数据
          </el-button>
        </el-button-group>
      </div>

      <div class="controls-center">
        <span class="time-range-label">时间范围:</span>
        <el-select v-model="timeWindow" size="small" style="width: 100px" @change="onTimeWindowChange">
          <el-option label="10秒" :value="10" />
          <el-option label="30秒" :value="30" />
          <el-option label="1分钟" :value="60" />
          <el-option label="5分钟" :value="300" />
          <el-option label="10分钟" :value="600" />
        </el-select>
      </div>

      <div class="controls-right">
        <el-button size="small" @click="resetZoom">
          <el-icon><Refresh /></el-icon>
          回到实时
        </el-button>
      </div>
    </div>

    <div v-if="dataSeries.length > 0" class="series-strip">
      <div
        v-for="series in dataSeries"
        :key="series.id"
        class="series-chip"
        :class="{ disabled: !series.visible }"
        :title="`${series.topic} / ${series.fieldPath}`"
      >
        <span class="series-color" :style="{ backgroundColor: series.color }"></span>
        <span class="series-chip-name">{{ series.name }}</span>
        <el-button size="small" text @click="toggleSeriesVisibility(series.id)">
          <el-icon><View v-if="series.visible" /><Hide v-else /></el-icon>
        </el-button>
        <el-button size="small" text @click="removeDataSeries(series.id)">
          <el-icon><Close /></el-icon>
        </el-button>
      </div>
    </div>

    <!-- 主内容区 -->
    <div class="chart-main" :class="{ 'with-left-sidebar': showTopicSelector }">

      <!-- 左侧主题选择面板 -->
      <div v-if="showTopicSelector" class="topic-selector-panel">
        <div class="panel-header">
          <h4>选择 Topic 和字段</h4>
          <div class="panel-header-actions">
            <el-button size="small" @click="loadTopics(true)" type="primary">
              <el-icon><Refresh /></el-icon>
              刷新
            </el-button>
            <el-button size="small" text @click="showTopicSelector = false">
              <el-icon><Close /></el-icon>
            </el-button>
          </div>
        </div>
        <div class="panel-content">
          <div class="topic-search">
            <el-input
              v-model="topicSearchText"
              size="small"
              placeholder="搜索主题..."
              clearable
            >
              <template #prefix>
                <el-icon><Search /></el-icon>
              </template>
            </el-input>
          </div>
          <div v-if="filteredAvailableTopics.length === 0" class="empty-state">
            <div class="empty-icon">
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                <circle cx="20" cy="20" r="8" stroke="currentColor" stroke-width="1.5" opacity="0.35"/>
                <circle cx="20" cy="20" r="3" stroke="currentColor" stroke-width="1.5" opacity="0.65"/>
                <circle cx="20" cy="20" r="1.2" fill="currentColor" opacity="0.8"/>
              </svg>
            </div>
            <p>未找到可用的topic</p>
            <p class="empty-hint">请确保：</p>
            <ul class="empty-checklist">
              <li>ROS系统正在运行</li>
              <li>有节点在发布数据</li>
              <li>网络连接正常</li>
            </ul>
            <el-button @click="debugRosConnection" type="primary" size="small">
              <el-icon><Refresh /></el-icon>
              诊断连接
            </el-button>
          </div>
          <div v-else class="topic-tree">
            <div class="topic-stats">
              <span class="stats-item">总计: {{ availableTopics.length }}</span>
              <span class="stats-item active">活跃: {{ availableTopics.filter(t => t.isActive).length }}</span>
            </div>
            <div v-for="topic in filteredAvailableTopics" :key="topic.value" class="topic-item" :class="{ 'inactive': !topic.isActive }">
              <div class="topic-name" @click="expandTopic(topic)">
                <el-icon class="expand-icon" :class="{ 'expanded': expandedTopics.includes(topic.value) }">
                  <ArrowRight />
                </el-icon>
                <div class="topic-info">
                  <div class="topic-main">
                    <span class="topic-label">{{ topic.label }}</span>
                    <el-tag :type="topic.isActive ? 'success' : 'info'" size="small" class="status-tag">
                      {{ topic.status }}
                    </el-tag>
                  </div>
                  <div class="topic-details">
                    <span class="topic-path">{{ topic.fullName }}</span>
                    <span class="topic-type">{{ topic.messageType }}</span>
                  </div>
                </div>
              </div>
              <div v-if="expandedTopics.includes(topic.value)" class="topic-fields">
                <div class="topic-fields-header">
                  <el-button size="small" text @click="expandTopic(topic)" class="back-button">
                    <el-icon><ArrowLeft /></el-icon>
                    返回
                  </el-button>
                  <span class="fields-title">选择字段</span>
                </div>
                <div
                  v-for="field in getTopicFields(topic)"
                  :key="`${topic.value}.${field.path}`"
                  class="field-item"
                  :class="{
                    'selected': isFieldSelected(topic.value, field.path),
                    'disabled': !isFieldPlottable(field.type) && !field.isParsing,
                    'plottable': isFieldPlottable(field.type),
                    'non-plottable': !isFieldPlottable(field.type) && !field.isParsing,
                    'parsing': field.isParsing
                  }"
                  @click="isFieldPlottable(field.type) ? addDataSeries(topic.value, field, topic.messageType) : null"
                  :title="field.isParsing ? '正在解析消息结构...' : (isFieldPlottable(field.type) ? `点击添加 ${field.name} 到图表` : `${getFieldTypeInfo(field.type).description} - 不支持绘制`)"
                >
                  <div class="field-main">
                    <span class="field-icon">
                      <span v-if="field.isParsing" class="parsing-spinner">⟳</span>
                      <span v-else>{{ getFieldTypeInfo(field.type).icon }}</span>
                    </span>
                  <span class="field-name">{{ field.name }}</span>
                    <span v-if="!field.isParsing" class="field-type" :class="getFieldTypeInfo(field.type).category">{{ field.type }}</span>
                    <span v-else class="field-type parsing">解析中...</span>
                  </div>
                  <div class="field-actions">
                    <span v-if="field.isParsing" class="field-status parsing">⟳</span>
                    <input
                      v-else-if="isFieldPlottable(field.type)"
                      type="checkbox"
                      :checked="isFieldSelected(topic.value, field.path)"
                      :aria-label="`绘制 ${field.name}`"
                      @click.stop="addDataSeries(topic.value, field, topic.messageType)"
                    />
                    <span v-else class="field-status disabled">—</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 图表容器 -->
      <div class="chart-container" ref="chartContainer">
        <svg class="chart-svg" :width="chartSize.width" :height="chartSize.height" v-if="chartReady"
             @mousedown="startPan" @mousemove="handlePan" @mouseup="endPan" @mouseleave="endPan"
             @wheel="handleZoom">
          <!-- 网格线 -->
          <g class="grid">
            <defs>
              <pattern id="chartGrid-normal"
                       :width="gridSpacing.x"
                       :height="gridSpacing.y"
                       patternUnits="userSpaceOnUse">
                <path :d="`M ${gridSpacing.x} 0 L 0 0 0 ${gridSpacing.y}`"
                      fill="none"
                      stroke="var(--text-primary)"
                      stroke-width="1"/>
              </pattern>
            </defs>
            <rect
              :x="currentMargin.left"
              :y="currentMargin.top"
              :width="chartSize.width - currentMargin.left - currentMargin.right"
              :height="chartSize.height - currentMargin.top - currentMargin.bottom"
              fill="url(#chartGrid-normal)" 
            />
          </g>

        <!-- Y轴 -->
        <g class="y-axis">
          <line
            :x1="currentMargin.left"
            :y1="currentMargin.top"
            :x2="currentMargin.left"
            :y2="chartSize.height - currentMargin.bottom"
            stroke="var(--border)"
            stroke-width="2"
          />
          <g v-for="(tick, index) in yTicks" :key="`y-${index}`">
            <line
              :x1="currentMargin.left - 5"
              :y1="tick.y"
              :x2="currentMargin.left"
              :y2="tick.y"
              stroke="var(--border)"
              stroke-width="1"
            />
            <text
              :x="currentMargin.left - 8"
              :y="tick.y + 4"
              text-anchor="end"
              class="axis-label"
            >
              {{ formatYAxisTick(tick.value, yTicks) }}
            </text>
          </g>
        </g>

        <!-- X轴 -->
        <g class="x-axis">
          <line
            :x1="currentMargin.left"
            :y1="chartSize.height - currentMargin.bottom"
            :x2="chartSize.width - currentMargin.right"
            :y2="chartSize.height - currentMargin.bottom"
            stroke="var(--border)"
            stroke-width="2"
          />
          <g v-for="(tick, index) in xTicks" :key="`x-${index}`">
            <line
              :x1="tick.x"
              :y1="chartSize.height - currentMargin.bottom"
              :x2="tick.x"
              :y2="chartSize.height - currentMargin.bottom + 5"
              stroke="var(--border)"
              stroke-width="1"
            />
            <text
              :x="tick.x"
              :y="chartSize.height - currentMargin.bottom + 15"
              text-anchor="middle"
              class="axis-label"
            >
              {{ tick.label }}
            </text>
          </g>
        </g>

          <!-- 数据线 -->
          <g class="data-lines">
            <path
              v-for="series in visibleDataSeries"
              :key="`series-${series.id}`"
              :d="getLinePath(series.data)"
              :stroke="series.color"
              stroke-width="2"
              fill="none"
              class="data-line"
              :style="{ opacity: series.visible ? 0.8 : 0 }"
            />
          </g>

          <!-- 数据点 -->
          <g class="data-points">
            <g v-for="series in visibleDataSeries" :key="`points-${series.id}`">
              <circle
                v-for="(point, pointIndex) in getVisibleDataPoints(series.data)"
                :key="`point-${series.id}-${pointIndex}`"
                :cx="getX(point.time)"
                :cy="getY(point.value, series.yAxisIndex)"
                r="4"
                :fill="series.color"
                :stroke="'white'"
                :stroke-width="2"
                class="data-point-end"
                :style="{ opacity: series.visible ? 1 : 0 }"
              >
                <title>{{ series.fieldPath }}: {{ point.value }}</title>
              </circle>
            </g>
          </g>

        </svg>

        <div v-if="dataSeries.length === 0 && chartReady" class="chart-empty-state">
          <div class="empty-chart-icon">
            <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
              <polyline points="6,36 18,24 28,28 42,10" stroke="currentColor" stroke-width="1.5" fill="none" opacity="0.55"/>
              <circle cx="42" cy="10" r="2.5" fill="currentColor" opacity="0.75"/>
            </svg>
          </div>
          <strong>尚未添加曲线</strong>
          <span>从 ROS Topic 中选择数值字段开始实时绘图</span>
          <el-button type="primary" size="small" @click="showTopicSelector = true">
            <el-icon><Plus /></el-icon>
            添加第一条曲线
          </el-button>
        </div>

        <div v-else-if="chartReady" class="chart-interaction-hint">滚轮缩放时间轴 · 拖动查看历史 · “回到实时”复位</div>

        <div v-if="!chartReady" class="chart-loading">
          <div class="loading-spinner"></div>
          <span>初始化图表...</span>
        </div>
      </div>

    </div>
  </div>
</template>

<script>
import { ref } from 'vue'
import { VideoPause, VideoPlay, Delete, Plus, Close, Search, ArrowRight, ArrowLeft, Refresh, View, Hide } from '@element-plus/icons-vue'
import { useRosClient } from '../../composables/useRosClient'
import { getFieldTypeInfo, isFieldPlottable } from '../../utils/chartFields.js'
import { formatYAxisTick } from '../../utils/chartTopics.js'
import { useChartTopics } from '../../composables/useChartTopics.js'
import { useChartSubscriptions } from '../../composables/useChartSubscriptions.js'
import { useChartViewport } from '../../composables/useChartViewport.js'

export default {
  name: 'ChartPanel',
  components: {
    VideoPause,
    VideoPlay,
    Delete,
    Plus,
    Close,
    Search,
    ArrowRight,
    ArrowLeft,
    Refresh,
    View,
    Hide
  },
  setup(props) {
    const rosClient = useRosClient()
    const topics = useChartTopics(props, rosClient)
    const series = useChartSubscriptions(props, rosClient, topics.availableTopics)
    const viewport = useChartViewport(props, series.visibleDataSeries, series.timeWindow, series.isPaused, series.renderNow)
    const onTimeWindowChange = seconds => {
      series.changeWindow(seconds)
      viewport.resetTimeAxis()
    }
    return {
      ...topics, ...series, ...viewport,
      showTopicSelector: ref(false),
      getFieldTypeInfo, isFieldPlottable, formatYAxisTick, onTimeWindowChange
    }
  },

  props: {
    active: { type: Boolean, default: true },
    compact: {
      type: Boolean,
      default: false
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
  overflow: hidden; /* 防止滚动条 */
}

.chart-controls {
  min-height: 40px;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  background: var(--surface-glass);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--neutral-10);
  box-shadow: 0 2px 10px var(--shadow-color-10);
  gap: 10px;
  overflow-x: auto;
}

.controls-left,
.controls-center,
.controls-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.series-strip {
  flex: 0 0 auto;
  min-height: 36px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  overflow-x: auto;
  background: var(--bg-elevated);
  border-bottom: 1px solid var(--border);
}

.series-chip {
  flex: 0 0 auto;
  max-width: 420px;
  height: 28px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding-left: 8px;
  background: var(--bg-header);
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  color: var(--text-primary);
  font-size: 11px;
}

.series-chip.disabled {
  opacity: 0.48;
}

.series-color {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.series-chip-name {
  min-width: 0;
  max-width: 250px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: 'Courier New', monospace;
}

.controls-center {
  flex: 0 0 auto;
  justify-content: center;
}

.time-range-label {
  color: var(--text-primary);
  font-size: 12px;
  margin-right: 6px;
}

.chart-main {
  flex: 1;
  display: flex;
  overflow: hidden;
}

/* 更新的侧边栏布局样式 */
.chart-main.with-left-sidebar .chart-container,
.chart-main.with-right-sidebar .chart-container,
.chart-main.with-both-sidebars .chart-container {
  flex: 1;
}

.chart-container {
  flex: 1;
  overflow: hidden;
  position: relative;
  background: var(--surface-chart);
  backdrop-filter: blur(10px);
  border: 1px solid var(--neutral-10);
  border-radius: 4px;
  margin: 4px;
  box-shadow: 0 4px 16px var(--shadow-color-20);
  min-height: 0;
  width: 100%; /* 确保宽度填满 */
  height: 100%; /* 使用父容器的100%高度，自适应全屏 */
}

.chart-empty-state {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: var(--text-secondary);
  background: var(--surface-overlay);
}

.chart-empty-state strong {
  color: var(--text-primary);
  font-size: 14px;
}

.chart-empty-state span {
  font-size: 12px;
}

.empty-chart-icon {
  margin-bottom: 4px;
  opacity: 0.65;
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.chart-interaction-hint {
  position: absolute;
  right: 8px;
  bottom: 5px;
  z-index: 4;
  padding: 3px 6px;
  border-radius: 3px;
  background: var(--surface-hint);
  color: var(--text-muted);
  font-size: 10px;
  pointer-events: none;
}


/* 侧边面板样式 */
.topic-selector-panel,
.legend-panel {
  width: 280px;
  background: var(--surface-glass-strong);
  backdrop-filter: blur(10px);
  border: 1px solid var(--neutral-10);
  border-radius: 4px;
  margin: 4px;
  box-shadow: 0 4px 16px var(--shadow-color-20);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.panel-header {
  height: 40px;
  background: var(--surface-glass-solid);
  border-bottom: 1px solid var(--neutral-10);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
}

.panel-header h4 {
  margin: 0;
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 500;
}

.panel-header-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.panel-tip {
  font-size: 12px;
  color: var(--success);
  margin-left: 8px;
  opacity: 0.8;
  flex-shrink: 0;
}

.panel-content {
  flex: 1;
  padding: 8px;
  overflow-y: auto;
}

/* 主题选择器样式 */
.topic-search {
  margin-bottom: 12px;
}

.topic-tree {
  space-y: 4px;
}

.topic-stats {
  display: flex;
  gap: 12px;
  margin-bottom: 12px;
  padding: 8px;
  background: var(--neutral-05);
  border-radius: 6px;
  border: 1px solid var(--neutral-10);
}

.stats-item {
  font-size: 12px;
  color: var(--text-secondary);
}

.stats-item.active {
  color: var(--success);
  font-weight: 500;
}

.empty-state {
  text-align: center;
  padding: 32px 20px;
  color: var(--text-secondary);
}

.empty-icon {
  margin-bottom: 12px;
  opacity: 0.7;
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.empty-state p {
  margin: 8px 0;
  font-size: 14px;
  color: var(--text-secondary);
}

.empty-hint {
  color: var(--text-muted);
  font-size: 12px;
  margin-top: 16px;
}

.empty-checklist {
  text-align: left;
  margin: 12px auto;
  display: inline-block;
  color: var(--text-muted);
  font-size: 12px;
}

.empty-checklist li {
  margin: 4px 0;
}

.topic-item {
  margin-bottom: 8px;
  border-radius: 6px;
  border: 1px solid var(--neutral-10);
  transition: all 0.2s ease;
}

.topic-item:hover {
  border-color: var(--neutral-30);
  box-shadow: 0 2px 8px var(--shadow-color-10);
}

.topic-item.inactive {
  opacity: 0.6;
  background: var(--neutral-05);
}

.topic-name {
  display: flex;
  align-items: center;
  padding: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.topic-info {
  flex: 1;
  margin-left: 8px;
}

.topic-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.topic-label {
  font-weight: 500;
  color: var(--text-primary);
}

.status-tag {
  font-size: 10px;
  padding: 2px 6px;
}

.topic-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.topic-path {
  font-size: 11px;
  color: var(--text-secondary);
  font-family: 'Courier New', monospace;
}

.topic-type {
  font-size: 10px;
  color: var(--text-muted);
  background: var(--neutral-20);
  padding: 1px 4px;
  border-radius: 3px;
  align-self: flex-start;
}

.topic-name:hover {
  background: var(--viz-blue-20);
}

.expand-icon {
  margin-right: 6px;
  transition: transform 0.2s;
  color: var(--text-secondary);
}

.expand-icon.expanded {
  transform: rotate(90deg);
}

.topic-type {
  margin-left: auto;
  font-size: 10px;
  color: var(--text-muted);
  background: var(--neutral-20);
  padding: 2px 6px;
  border-radius: 4px;
}

.topic-fields-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--surface-glass-muted);
  border-bottom: 1px solid var(--neutral-20);
  margin-bottom: 8px;
}

.back-button {
  color: var(--text-secondary) !important;
  font-size: 12px;
}

.back-button:hover {
  color: var(--viz-blue) !important;
}

.fields-title {
  font-size: 12px;
  color: var(--text-primary);
  font-weight: 500;
}

.topic-fields {
  margin-left: 20px;
  margin-top: 4px;
}

.field-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  background: var(--viz-blue-10);
  border-radius: 6px;
  margin-bottom: 3px;
  cursor: pointer;
  transition: all 0.2s;
  font-size: 11px;
  border: 1px solid transparent;
}

.field-main {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
}

.field-icon {
  font-size: 12px;
  width: 16px;
  text-align: center;
}

.field-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.field-item:hover {
  background: var(--viz-blue-30);
  transform: translateX(4px);
}

.field-item.selected {
  background: var(--accent-strong-20);
  border: 1px solid var(--accent-strong-50);
  box-shadow: 0 0 8px var(--accent-strong-30);
}

.field-item.selected:hover {
  background: var(--accent-strong-30);
}

/* 可绘制的字段样式 */
.field-item.plottable {
  background: var(--viz-green-10);
  border-color: var(--viz-green-20);
}

.field-item.plottable:hover {
  background: var(--viz-green-20);
  border-color: var(--viz-green-40);
}

/* 不可绘制的字段样式 */
.field-item.non-plottable {
  background: var(--neutral-10);
  color: var(--text-muted);
  cursor: not-allowed;
  opacity: 0.6;
  border-color: var(--neutral-20);
}

.field-item.non-plottable:hover {
  background: var(--neutral-15);
  transform: none;
  border-color: var(--neutral-30);
}

.field-item.disabled {
  background: var(--neutral-10);
  color: var(--text-muted);
  cursor: not-allowed;
  opacity: 0.5;
}

.field-item.disabled:hover {
  background: var(--neutral-10);
  transform: none;
}

.field-name {
  color: var(--text-primary);
  font-weight: 500;
}

.field-type {
  font-size: 9px;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

/* 字段类型分类样式 */
.field-type.numeric {
  color: var(--viz-green);
  background: var(--viz-green-20);
  border: 1px solid var(--viz-green-30);
}

.field-type.pointcloud {
  color: var(--viz-blue);
  background: var(--viz-blue-20);
  border: 1px solid var(--viz-blue-30);
}

.field-type.image {
  color: var(--viz-purple);
  background: var(--viz-purple-20);
  border: 1px solid var(--viz-purple-30);
}

.field-type.geometry {
  color: var(--viz-orange);
  background: var(--viz-orange-20);
  border: 1px solid var(--viz-orange-30);
}

.field-type.sensor {
  color: var(--viz-cyan);
  background: var(--viz-cyan-20);
  border: 1px solid var(--viz-cyan-30);
}

.field-type.navigation {
  color: var(--viz-lime);
  background: var(--viz-lime-20);
  border: 1px solid var(--viz-lime-30);
}

.field-type.text {
  color: var(--text-muted);
  background: var(--neutral-20);
  border: 1px solid var(--neutral-30);
}

.field-type.time {
  color: var(--viz-deep-orange);
  background: var(--viz-deep-orange-20);
  border: 1px solid var(--viz-deep-orange-30);
}

.field-type.computed {
  color: var(--viz-pink);
  background: var(--viz-pink-20);
  border: 1px solid var(--viz-pink-30);
}

.field-type.unknown {
  color: var(--text-secondary);
  background: var(--neutral-20);
  border: 1px solid var(--neutral-30);
}

.field-status {
  font-size: 12px;
  font-weight: bold;
  width: 16px;
  text-align: center;
}

.field-status.selected {
  color: var(--viz-green);
}

.field-status.disabled {
  color: var(--viz-red);
}

.field-status.available {
  color: var(--viz-blue);
  opacity: 0.7;
}

.field-status.parsing {
  color: var(--viz-orange);
  animation: spin 1s linear infinite;
}

/* 解析中的字段样式 */
.field-item.parsing {
  background: var(--viz-orange-10);
  border-color: var(--viz-orange-30);
  color: var(--viz-orange);
}

.field-item.parsing:hover {
  background: var(--viz-orange-15);
  transform: none;
}

.field-type.parsing {
  color: var(--viz-orange);
  background: var(--viz-orange-20);
  border: 1px solid var(--viz-orange-30);
}

.parsing-spinner {
  animation: spin 1s linear infinite;
  display: inline-block;
}

/* 图例面板样式 */
.legend-list {
  space-y: 6px;
}

.legend-item {
  background: var(--neutral-10);
  border-radius: 6px;
  padding: 8px;
  transition: all 0.2s;
}

.legend-item:hover {
  background: var(--neutral-20);
}

.legend-item.disabled {
  opacity: 0.5;
}

.legend-item-main {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.color-indicator {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex-shrink: 0;
}

.series-name {
  flex: 1;
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.legend-controls {
  display: flex;
  gap: 2px;
}

.legend-item-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 10px;
  color: var(--text-secondary);
  margin-left: 20px;
}

.topic-info {
  font-family: monospace;
}

.field-info {
  font-style: italic;
}

.chart-svg {
  width: 100%;
  height: 100%;
  cursor: grab;
}

.chart-svg:active {
  cursor: grabbing;
}

.axis-label {
  font-size: 10px;
  fill: var(--text-secondary);
}

.legend-text {
  font-size: 11px;
  fill: var(--text-primary);
}

.current-value-title {
  font-size: 11px;
  font-weight: bold;
  fill: var(--text-primary);
}

.current-value-text {
  font-size: 10px;
  font-family: monospace;
  fill: var(--text-secondary);
}

.data-line {
  opacity: 0.8;
}

.data-point {
  opacity: 0.7;
}

.data-point:hover {
  opacity: 1;
  r: 4;
}

.data-point-end {
  opacity: 1;
  filter: drop-shadow(0 0 3px var(--shadow-color-30));
}

.data-point-end:hover {
  opacity: 1;
  r: 5;
  filter: drop-shadow(0 0 5px var(--shadow-color-50));
}

.chart-loading {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--text-secondary);
  font-size: 12px;
}

.loading-spinner {
  width: 20px;
  height: 20px;
  border: 2px solid var(--neutral-30);
  border-top: 2px solid var(--accent-strong);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

/* 滚动条样式 */
.panel-content::-webkit-scrollbar {
  width: 6px;
}

.panel-content::-webkit-scrollbar-track {
  background: var(--neutral-10);
  border-radius: 3px;
}

.panel-content::-webkit-scrollbar-thumb {
  background: var(--neutral-40);
  border-radius: 3px;
  transition: background 0.3s;
}

.panel-content::-webkit-scrollbar-thumb:hover {
  background: var(--neutral-60);
}

/* 紧凑模式样式 */
.chart-panel.compact .chart-controls {
  height: 35px;
  padding: 0 8px;
}

.chart-panel.compact .controls-center {
  display: none;
}

.chart-panel.compact .topic-selector-panel,
.chart-panel.compact .legend-panel {
  width: 220px;
}

.chart-panel.compact .chart-main.with-both-sidebars .topic-selector-panel,
.chart-panel.compact .chart-main.with-both-sidebars .legend-panel {
  width: 200px;
}

/* 双侧边栏布局支持 */
.chart-main.with-both-sidebars {
  display: flex;
}

.chart-main.with-both-sidebars .topic-selector-panel {
  order: 1;
  width: 260px; /* 稍微减小宽度以适应双侧边栏 */
}

.chart-main.with-both-sidebars .chart-container {
  order: 2;
  flex: 1;
}

.chart-main.with-both-sidebars .legend-panel {
  order: 3;
  width: 260px; /* 稍微减小宽度以适应双侧边栏 */
}

/* 响应式设计 */
@media (max-width: 1200px) {
  /* 在中等屏幕上，双侧边栏时调整宽度 */
  .chart-main.with-both-sidebars .topic-selector-panel,
  .chart-main.with-both-sidebars .legend-panel {
    width: 220px;
  }
}

@media (max-width: 768px) {
  .chart-main.with-left-sidebar,
  .chart-main.with-right-sidebar,
  .chart-main.with-both-sidebars {
    flex-direction: column;
  }

  .topic-selector-panel,
  .legend-panel {
    width: 100%;
    height: 200px;
    order: initial;
  }

  .controls-center {
    display: none;
  }
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

/* 动画效果 */
.topic-selector-panel,
.legend-panel {
  animation: slideIn 0.3s ease-out;
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateX(-20px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

.field-item {
  animation: fadeIn 0.2s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
