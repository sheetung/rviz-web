<template>
  <div class="pose-panel">
    <div class="pose-header">
      <span class="section-title">飞行姿态与遥测</span>
      <span class="rate-pill" :class="positionStatusClass" :title="positionStatusText">
        <span class="status-dot" aria-hidden="true"></span>
        <span>{{ statusBadgeText }}</span>
      </span>
    </div>

    <!-- Inline Odom selector + quick vehicle toggles -->
    <div class="odom-bar">
      <el-select
        :model-value="currentOdomTopic"
        size="small"
        clearable
        filterable
        placeholder="选择 Odometry 话题…"
        class="odom-select"
        @update:model-value="$emit('odom-topic-change', $event || '')"
      >
        <el-option
          v-for="topic in availableOdomTopics"
          :key="topic.name"
          :label="topic.name"
          :value="topic.name"
        />
      </el-select>
      <button
        type="button"
        class="quick-chip"
        :class="{ active: showRobotModel }"
        :disabled="!currentOdomTopic"
        title="显示/隐藏 3D 无人机模型"
        @click="$emit('toggle-robot-model', !showRobotModel)"
      >机模</button>
      <button
        type="button"
        class="quick-chip"
        :class="{ active: !!followFrame }"
        :disabled="!frameIds.length && !followFrame"
        title="一键切换相机跟随"
        @click="$emit('toggle-follow')"
      >跟随</button>
    </div>

    <!-- PFD Artificial Horizon + Heading Compass + Speed Metrics -->
    <div class="pfd-card" aria-label="姿态仪与航向罗盘">
      <svg class="pfd-ball" viewBox="0 0 88 88">
        <defs>
          <clipPath id="pfd-clip-v2">
            <circle cx="44" cy="44" r="38" />
          </clipPath>
        </defs>
        <g clip-path="url(#pfd-clip-v2)">
          <g :transform="horizonTransform">
            <rect x="-40" y="-60" width="168" height="104" class="pfd-sky" />
            <rect x="-40" y="44" width="168" height="104" class="pfd-ground" />
            <line x1="-40" y1="44" x2="128" y2="44" class="pfd-horizon-line" />
            <line x1="30" y1="34" x2="58" y2="34" class="pfd-ladder" />
            <line x1="34" y1="24" x2="54" y2="24" class="pfd-ladder" />
            <line x1="30" y1="54" x2="58" y2="54" class="pfd-ladder" />
            <line x1="34" y1="64" x2="54" y2="64" class="pfd-ladder" />
          </g>
        </g>
        <!-- Roll arc ticks -->
        <path d="M18 22 A34 34 0 0 1 70 22" class="pfd-roll-arc" />
        <line x1="44" y1="8" x2="44" y2="14" class="pfd-roll-mark" />
        <circle cx="44" cy="44" r="38" class="pfd-bezel" />
        <path d="M20 44 H34 L38 48 L44 44 L50 48 L54 44 H68" class="pfd-wings" />
        <circle cx="44" cy="44" r="2.2" class="pfd-center-dot" />
      </svg>

      <div class="pfd-right">
        <div class="flight-readout-grid">
          <div class="flight-kv">
            <span>航向</span>
            <strong>{{ headingDeg }}<small>°</small></strong>
          </div>
          <div class="flight-kv">
            <span>高度</span>
            <strong>{{ fmt(positionData.z, 2) }}<small>m</small></strong>
          </div>
          <div class="flight-kv">
            <span>地速</span>
            <strong>{{ fmt(positionData.speed, 2) }}<small>m/s</small></strong>
          </div>
          <div class="flight-kv">
            <span>垂速</span>
            <strong>{{ fmt(positionData.vz, 2) }}<small>m/s</small></strong>
          </div>
        </div>

        <div class="compass-tape-wrap">
          <div class="compass-pointer" aria-hidden="true"></div>
          <svg class="compass-tape" viewBox="0 0 180 28" preserveAspectRatio="none">
            <g :transform="`translate(${compassOffset}, 0)`">
              <g v-for="mark in compassMarks" :key="mark.deg">
                <line
                  :x1="mark.x"
                  :y1="mark.major ? 2 : 7"
                  :x2="mark.x"
                  :y2="13"
                  class="compass-tick"
                />
                <text
                  v-if="mark.label"
                  :x="mark.x"
                  y="24"
                  text-anchor="middle"
                  class="compass-label"
                >{{ mark.label }}</text>
              </g>
            </g>
          </svg>
          <div class="compass-fade left" aria-hidden="true"></div>
          <div class="compass-fade right" aria-hidden="true"></div>
        </div>
      </div>
    </div>

    <!-- 2x3 Position & Attitude Matrix -->
    <div class="pose-metric-grid">
      <div class="pose-metric axis-x">
        <span class="metric-label">位置 X</span>
        <strong class="metric-value">{{ fmt(positionData.x, 3) }}<small>m</small></strong>
      </div>
      <div class="pose-metric axis-y">
        <span class="metric-label">位置 Y</span>
        <strong class="metric-value">{{ fmt(positionData.y, 3) }}<small>m</small></strong>
      </div>
      <div class="pose-metric axis-z">
        <span class="metric-label">位置 Z</span>
        <strong class="metric-value">{{ fmt(positionData.z, 3) }}<small>m</small></strong>
      </div>
      <div class="pose-metric att">
        <span class="metric-label">横滚 Roll</span>
        <strong class="metric-value">{{ fmt(positionData.roll, 2) }}<small>°</small></strong>
      </div>
      <div class="pose-metric att">
        <span class="metric-label">俯仰 Pitch</span>
        <strong class="metric-value">{{ fmt(positionData.pitch, 2) }}<small>°</small></strong>
      </div>
      <div class="pose-metric att">
        <span class="metric-label">偏航 Yaw</span>
        <strong class="metric-value">{{ fmt(positionData.yaw, 2) }}<small>°</small></strong>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onUnmounted, watch } from 'vue'
import { useRosClient } from '../../composables/useRosClient'
import { useConnectionStore } from '../../composables/useConnectionStore'

export default {
  name: 'PosePanel',
  props: {
    currentOdomTopic: { type: String, default: '' },
    availableOdomTopics: { type: Array, default: () => [] },
    showRobotModel: { type: Boolean, default: false },
    followFrame: { type: String, default: '' },
    frameIds: { type: Array, default: () => [] }
  },
  emits: ['odom-topic-change', 'toggle-robot-model', 'toggle-follow', 'pose-update'],
  setup(props, { emit }) {
    const rosClient = useRosClient()
    const connectionStore = useConnectionStore()

    const positionData = ref({
      x: 0.0,
      y: 0.0,
      z: 0.0,
      roll: 0.0,
      pitch: 0.0,
      yaw: 0.0,
      speed: 0.0,
      vz: 0.0,
      hz: null,
      status: 'INACTIVE',
      lastUpdate: null,
      sourceTopic: ''
    })

    const cleanZero = (value, decimals = 2) => {
      const n = Number(value) || 0
      const threshold = 0.5 * Math.pow(10, -decimals)
      return Math.abs(n) < threshold ? 0 : n
    }
    const fmt = (value, decimals = 2) => cleanZero(value, decimals).toFixed(decimals)

    const positionStatusClass = computed(() => {
      if (positionData.value.status === 'ACTIVE') return 'status-active'
      if (positionData.value.status === 'NO_DATA') return 'status-no-fix'
      return 'status-inactive'
    })

    const statusBadgeText = computed(() => {
      if (positionData.value.status === 'ACTIVE') {
        return positionData.value.hz ? `${positionData.value.hz.toFixed(0)} Hz` : '实时'
      }
      if (!props.currentOdomTopic) return '未绑定'
      if (!connectionStore.isConnected) return '离线'
      return '等待数据'
    })

    const positionStatusText = computed(() => {
      if (positionData.value.status === 'ACTIVE') return positionData.value.sourceTopic || '位置活跃'
      if (positionData.value.status === 'NO_DATA') return '等待位置数据'
      return '位置未连接'
    })

    const subscriptions = []
    let msgCount = 0
    let rateWindowStart = Date.now()
    let lastEmitAt = 0

    const toNumber = (value, fallback = 0) => {
      const number = Number(value)
      return Number.isFinite(number) ? number : fallback
    }

    const extractPoseAndTwist = (message, type) => {
      if (type === 'nav_msgs/msg/Odometry') {
        return {
          position: message.pose?.pose?.position,
          orientation: message.pose?.pose?.orientation,
          linear: message.twist?.twist?.linear
        }
      }
      if (type === 'geometry_msgs/msg/PoseStamped') {
        return {
          position: message.pose?.position,
          orientation: message.pose?.orientation,
          linear: null
        }
      }
      return { position: null, orientation: null, linear: null }
    }

    const updatePositionFromMessage = (topic, type, message) => {
      const { position, orientation, linear } = extractPoseAndTwist(message, type)
      if (!position) return

      const now = Date.now()
      msgCount += 1
      if (now - rateWindowStart >= 1000) {
        positionData.value.hz = (msgCount * 1000) / (now - rateWindowStart)
        msgCount = 0
        rateWindowStart = now
      }

      positionData.value.x = toNumber(position.x)
      positionData.value.y = toNumber(position.y)
      positionData.value.z = toNumber(position.z)
      positionData.value.status = 'ACTIVE'
      positionData.value.lastUpdate = new Date()
      positionData.value.sourceTopic = topic

      if (linear) {
        const vx = toNumber(linear.x)
        const vy = toNumber(linear.y)
        const vz = toNumber(linear.z)
        positionData.value.speed = Math.hypot(vx, vy)
        positionData.value.vz = vz
      }

      if (orientation) {
        const qx = toNumber(orientation.x)
        const qy = toNumber(orientation.y)
        const qz = toNumber(orientation.z)
        const qw = toNumber(orientation.w, 1)

        const sinr_cosp = 2 * (qw * qx + qy * qz)
        const cosr_cosp = 1 - 2 * (qx * qx + qy * qy)
        const roll = Math.atan2(sinr_cosp, cosr_cosp)

        const sinp = 2 * (qw * qy - qz * qx)
        const pitch = Math.abs(sinp) >= 1 ? (Math.sign(sinp) * Math.PI / 2) : Math.asin(sinp)

        const siny_cosp = 2 * (qw * qz + qx * qy)
        const cosy_cosp = 1 - 2 * (qy * qy + qz * qz)
        const yaw = Math.atan2(siny_cosp, cosy_cosp)

        positionData.value.roll = roll * 180 / Math.PI
        positionData.value.pitch = pitch * 180 / Math.PI
        positionData.value.yaw = yaw * 180 / Math.PI
      }

      if (now - lastEmitAt > 200) {
        lastEmitAt = now
        emit('pose-update', {
          x: positionData.value.x,
          y: positionData.value.y,
          z: positionData.value.z,
          yaw: positionData.value.yaw
        })
      }
    }

    const clearPositionSubscriptions = () => {
      subscriptions.forEach(({ topic, subscription }) => {
        try { rosClient.unsubscribe(subscription || topic) } catch { /* ignore */ }
      })
      subscriptions.length = 0
      msgCount = 0
      positionData.value.hz = null
    }

    const subscribeToPosition = () => {
      if (!connectionStore.isConnected) {
        positionData.value.status = 'INACTIVE'
        return
      }
      const topic = props.currentOdomTopic || ''
      if (!topic) {
        positionData.value.status = 'NO_DATA'
        positionData.value.sourceTopic = ''
        return
      }
      if (subscriptions.length > 0) return

      try {
        const type = 'nav_msgs/msg/Odometry'
        const subscription = rosClient.subscribe(topic, type, (message) => {
          updatePositionFromMessage(topic, type, message)
        })
        if (subscription) {
          rateWindowStart = Date.now()
          subscriptions.push({ topic, subscription })
        }
      } catch (error) {
        console.warn('[PosePanel] failed to subscribe ' + topic + ':', error)
      }
      if (subscriptions.length === 0) positionData.value.status = 'NO_DATA'
    }

    const stopConnectionWatch = watch(
      () => connectionStore.isConnected,
      (isConnected) => {
        if (isConnected) subscribeToPosition()
        else {
          clearPositionSubscriptions()
          positionData.value.status = 'INACTIVE'
          positionData.value.sourceTopic = ''
        }
      },
      { immediate: true }
    )

    const stopTopicWatch = watch(
      () => props.currentOdomTopic,
      (topic) => {
        clearPositionSubscriptions()
        positionData.value.status = topic ? 'NO_DATA' : 'INACTIVE'
        positionData.value.sourceTopic = ''
        subscribeToPosition()
      }
    )

    onUnmounted(() => {
      stopConnectionWatch()
      stopTopicWatch()
      clearPositionSubscriptions()
    })

    // Strictly clamp to 000°–359° (fixes 360° flicker bug)
    const headingDeg = computed(() => {
      const normalized = ((Number(positionData.value.yaw) || 0) % 360 + 360) % 360
      const rounded = Math.round(normalized) % 360
      return String(rounded).padStart(3, '0')
    })

    const horizonTransform = computed(() => {
      const roll = Math.max(-60, Math.min(60, Number(positionData.value.roll) || 0))
      const pitch = Math.max(-35, Math.min(35, Number(positionData.value.pitch) || 0))
      return `rotate(${(-roll).toFixed(2)} 44 44) translate(0 ${(pitch * 0.9).toFixed(2)})`
    })

    const compassMarks = computed(() => {
      const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }
      const pxPerDeg = 1.6
      const marks = []
      for (let d = -180; d <= 540; d += 15) {
        const mod = ((d % 360) + 360) % 360
        marks.push({
          deg: d,
          x: d * pxPerDeg,
          major: mod % 45 === 0,
          label: labels[mod] || (mod % 30 === 0 ? String(mod) : '')
        })
      }
      return marks
    })

    const compassOffset = computed(() => {
      const yaw = ((Number(positionData.value.yaw) || 0) % 360 + 360) % 360
      return 90 - yaw * 1.6
    })

    return {
      positionData,
      positionStatusClass,
      positionStatusText,
      statusBadgeText,
      headingDeg,
      horizonTransform,
      compassMarks,
      compassOffset,
      fmt
    }
  }
}
</script>

<style scoped>
.pose-panel {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px 12px;
  border-radius: 12px;
  background: var(--surface-card);
  border: 1px solid var(--border-muted);
  font-size: 12px;
}

.pose-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.section-title {
  font-size: 12px;
  font-weight: 650;
  color: var(--text-primary);
}

.rate-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--neutral-10);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
}

.rate-pill.status-active {
  background: var(--success-soft);
  color: var(--success);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
}

.status-active .status-dot {
  background: var(--success);
  box-shadow: 0 0 6px var(--success-glow);
}

.status-no-fix .status-dot {
  background: var(--warning);
}

.odom-bar {
  display: flex;
  align-items: center;
  gap: 5px;
}

.odom-select {
  flex: 1;
  min-width: 0;
}

.quick-chip {
  height: 30px;
  padding: 0 8px;
  flex: 0 0 auto;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-field);
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;
}

.quick-chip:hover:not(:disabled) {
  border-color: var(--accent-strong-30);
  color: var(--text-primary);
}

.quick-chip.active {
  background: var(--accent-soft);
  border-color: var(--accent-strong-30);
  color: var(--accent);
  font-weight: 600;
}

.quick-chip:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.pfd-card {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 9px 10px;
  border-radius: 10px;
  background: var(--surface-field);
  border: 1px solid var(--border-muted);
}

.pfd-ball {
  width: 88px;
  height: 88px;
  display: block;
}

.pfd-sky { fill: rgba(56, 189, 248, 0.36); }
.pfd-ground { fill: rgba(180, 118, 56, 0.38); }
.pfd-horizon-line { stroke: #f8fafc; stroke-width: 1.5; opacity: 0.92; }
.pfd-ladder { stroke: #f8fafc; stroke-width: 0.9; opacity: 0.55; }
.pfd-roll-arc { fill: none; stroke: var(--text-muted); stroke-width: 0.9; opacity: 0.45; }
.pfd-roll-mark { stroke: #fbbf24; stroke-width: 1.6; stroke-linecap: round; }
.pfd-bezel { fill: none; stroke: var(--border-strong); stroke-width: 1.5; }
.pfd-wings { fill: none; stroke: #fbbf24; stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
.pfd-center-dot { fill: #fbbf24; }

.pfd-right {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.flight-readout-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 10px;
}

.flight-kv {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  min-width: 0;
}

.flight-kv span {
  font-size: 10px;
  color: var(--text-muted);
  white-space: nowrap;
}

.flight-kv strong {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-primary);
  white-space: nowrap;
}

.flight-kv small {
  font-size: 9.5px;
  font-weight: 500;
  color: var(--text-muted);
  margin-left: 1px;
}

.compass-tape-wrap {
  position: relative;
  height: 28px;
  border-radius: 7px;
  background: var(--surface-field);
  border: 1px solid var(--border);
  overflow: hidden;
  mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
}

.compass-pointer {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid var(--accent);
  z-index: 3;
}

.compass-fade {
  display: none;
}

.compass-tape {
  width: 100%;
  height: 100%;
  display: block;
}

.compass-tick {
  stroke: var(--text-muted);
  stroke-width: 1;
}

.compass-label {
  fill: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 8.5px;
  font-weight: 600;
}

.pose-metric-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.pose-metric {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 8px 7px 11px;
  border-radius: 8px;
  background: var(--surface-field);
  border: 1px solid var(--border-muted);
  min-width: 0;
  overflow: hidden;
}

.pose-metric::before {
  content: '';
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 2.5px;
  border-radius: 0 2px 2px 0;
  background: var(--accent);
  opacity: 0.65;
}

.pose-metric.axis-x::before { background: var(--axis-x); }
.pose-metric.axis-y::before { background: var(--axis-y); }
.pose-metric.axis-z::before { background: var(--axis-z); }
.pose-metric.att::before { background: var(--warning); opacity: 0.5; }

.metric-label {
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
}

.metric-value {
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.metric-value small {
  font-size: 9.5px;
  font-weight: 500;
  color: var(--text-muted);
  margin-left: 1px;
}
</style>
