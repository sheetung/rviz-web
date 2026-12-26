<template>
  <div class="status-panel" :class="{ 'status-panel--wide': wide }">
    <div class="diag-list">
      <div class="diag-row">
        <div class="diag-label">
          <el-icon :size="14" :color="connectionColor"><Link /></el-icon>
          <span>连接通道</span>
        </div>
        <div class="diag-value-group">
          <span class="diag-pill" :class="connectionStatusClass">{{ connectionData.status }}</span>
          <span class="diag-sub">{{ formatLatency(connectionStore.connectionLatency) }}</span>
        </div>
      </div>

      <div class="diag-row diag-row--bars">
        <div class="diag-label">
          <el-icon :size="14" :color="systemColor"><Setting /></el-icon>
          <span>主机负载</span>
        </div>
        <div class="diag-bars">
          <div class="mini-meter">
            <span class="meter-key">CPU</span>
            <div class="meter-track">
              <div
                class="meter-fill"
                :class="meterTone(systemData.cpuUsage)"
                :style="{ width: `${clampPercent(systemData.cpuUsage)}%` }"
              ></div>
            </div>
            <span class="meter-val">{{ formatPercent(systemData.cpuUsage) }}</span>
          </div>
          <div class="mini-meter">
            <span class="meter-key">内存</span>
            <div class="meter-track">
              <div
                class="meter-fill"
                :class="meterTone(systemData.memUsage)"
                :style="{ width: `${clampPercent(systemData.memUsage)}%` }"
              ></div>
            </div>
            <span class="meter-val">{{ formatPercent(systemData.memUsage) }}</span>
          </div>
          <div v-if="systemData.temperature !== null" class="diag-temp">
            温度 {{ formatTemperature(systemData.temperature) }}
          </div>
        </div>
      </div>

      <div class="diag-row">
        <div class="diag-label">
          <el-icon :size="14" :color="configColor"><Document /></el-icon>
          <span>工作区</span>
        </div>
        <div class="diag-workspace">
          <div class="diag-ws-top">
            <span class="diag-ws-name" :title="configStatusStore.currentConfigName || '未加载'">
              {{ configStatusStore.currentConfigName || '未加载配置' }}
            </span>
            <span v-if="configStatusStore.currentConfigName" class="diag-pill" :class="configStatusClass">
              {{ configStatusStore.isDirty ? '未保存' : '已保存' }}
            </span>
          </div>
          <div class="diag-sub" v-if="configStatusStore.lastSavedAt">
            最近保存 {{ formatSavedTime(configStatusStore.lastSavedAt) }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { Document, Setting, Link } from '@element-plus/icons-vue'
import { useConfigStatusStore } from '../../composables/useConfigStatusStore'
import { useConnectionStore } from '../../composables/useConnectionStore'

export default {
  name: 'StatusPanel',
  components: { Document, Setting, Link },
  props: {
    compact: { type: Boolean, default: false },
    wide: { type: Boolean, default: false }
  },
  setup() {
    const configStatusStore = useConfigStatusStore()
    const connectionStore = useConnectionStore()

    const connectionData = computed(() => ({
      status: connectionStore.isConnected ? '已连接' : '未连接',
      quality: connectionStore.isConnected ? 'GOOD' : 'DISCONNECTED'
    }))

    const systemData = ref({
      cpuUsage: null,
      memUsage: null,
      temperature: null
    })

    const connectionStatusClass = computed(() =>
      connectionData.value.quality === 'GOOD' ? 'tone-good' : 'tone-critical'
    )
    const connectionColor = computed(() =>
      connectionData.value.quality === 'GOOD' ? 'var(--success)' : 'var(--danger)'
    )

    const systemColor = computed(() => {
      const { cpuUsage: cpu, memUsage: mem, temperature: temp } = systemData.value
      if (cpu === null && mem === null && temp === null) return 'var(--text-muted)'
      if (cpu > 80 || mem > 80 || temp > 65) return 'var(--danger)'
      if (cpu > 60 || mem > 60 || temp > 55) return 'var(--warning)'
      return 'var(--info)'
    })

    const configStatusClass = computed(() => {
      if (!configStatusStore.currentConfigName) return 'tone-muted'
      return configStatusStore.isDirty ? 'tone-warning' : 'tone-good'
    })
    const configColor = computed(() => {
      if (!configStatusStore.currentConfigName) return 'var(--text-muted)'
      return configStatusStore.isDirty ? 'var(--warning)' : 'var(--text-secondary)'
    })

    let systemStatusTimer = null
    const toNumber = (value, fallback = 0) => {
      const number = Number(value)
      return Number.isFinite(number) ? number : fallback
    }

    const updateSystemMetrics = (statusData = {}) => {
      if (statusData.cpu_usage !== undefined) {
        systemData.value.cpuUsage = statusData.cpu_usage === null ? null : toNumber(statusData.cpu_usage, null)
      }
      if (statusData.memory_usage !== undefined) {
        systemData.value.memUsage = statusData.memory_usage === null ? null : toNumber(statusData.memory_usage, null)
      }
      if (statusData.mem_usage !== undefined) {
        systemData.value.memUsage = toNumber(statusData.mem_usage)
      }
      if (statusData.cpu_temperature !== undefined) {
        systemData.value.temperature = statusData.cpu_temperature === null ? null : toNumber(statusData.cpu_temperature, null)
      }
      if (statusData.temperature !== undefined) {
        systemData.value.temperature = statusData.temperature === null ? null : toNumber(statusData.temperature, null)
      }
    }

    const fetchSystemStatus = async () => {
      if (!connectionStore.isConnected) {
        systemData.value = { cpuUsage: null, memUsage: null, temperature: null }
        return
      }
      try {
        const statusData = await connectionStore.getSystemStatus()
        if (statusData) updateSystemMetrics(statusData)
      } catch (error) {
        console.warn('Failed to fetch system status:', error)
      }
    }

    const clampPercent = (val) => {
      if (val === null || val === undefined || Number.isNaN(Number(val))) return 0
      return Math.max(0, Math.min(100, Math.round(toNumber(val))))
    }
    const meterTone = (val) => {
      const n = clampPercent(val)
      if (n >= 85) return 'is-danger'
      if (n >= 65) return 'is-warning'
      return 'is-normal'
    }
    const formatPercent = (value) => {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '--'
      return `${Math.round(toNumber(value))}%`
    }
    const formatLatency = (value) => (value === null || value === undefined ? '--' : `延迟 ${value}ms`)
    const formatTemperature = (value) => {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '--'
      return `${Number(value).toFixed(1)}°C`
    }
    const formatSavedTime = (value) => {
      if (!value) return '--'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return '--'
      const pad = (n) => String(n).padStart(2, '0')
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    }

    onMounted(() => {
      fetchSystemStatus()
      systemStatusTimer = setInterval(fetchSystemStatus, 3000)
    })
    onUnmounted(() => {
      if (systemStatusTimer) clearInterval(systemStatusTimer)
    })

    return {
      connectionData,
      configStatusStore,
      connectionStore,
      systemData,
      connectionStatusClass,
      connectionColor,
      systemColor,
      configStatusClass,
      configColor,
      clampPercent,
      meterTone,
      formatPercent,
      formatLatency,
      formatTemperature,
      formatSavedTime
    }
  }
}
</script>

<style scoped>
.status-panel {
  font-size: 12px;
}

.diag-list {
  display: grid;
  gap: 8px;
}

.diag-row {
  display: grid;
  grid-template-columns: 78px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 10px;
  background: var(--surface-card);
  border: 1px solid var(--border-muted);
}

.diag-row--bars {
  align-items: start;
}

.diag-label {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
}

.diag-value-group {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.diag-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.diag-pill.tone-good {
  background: var(--success-soft);
  color: var(--success);
}

.diag-pill.tone-warning {
  background: var(--warning-soft);
  color: var(--warning);
}

.diag-pill.tone-critical {
  background: var(--danger-soft);
  color: var(--danger);
}

.diag-pill.tone-muted {
  background: var(--neutral-10);
  color: var(--text-muted);
}

.diag-sub {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.diag-bars {
  display: grid;
  gap: 6px;
  width: 100%;
}

.mini-meter {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) 34px;
  align-items: center;
  gap: 8px;
}

.meter-key {
  color: var(--text-muted);
  font-size: 10.5px;
}

.meter-track {
  height: 5px;
  border-radius: 999px;
  background: var(--neutral-15);
  overflow: hidden;
}

.meter-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 0.3s ease;
}

.meter-fill.is-warning {
  background: var(--warning);
}

.meter-fill.is-danger {
  background: var(--danger);
}

.meter-val {
  text-align: right;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  color: var(--text-primary);
  font-weight: 600;
}

.diag-temp {
  font-size: 10.5px;
  color: var(--text-muted);
  font-family: var(--font-mono);
}

.diag-workspace {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.diag-ws-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.diag-ws-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-weight: 600;
}
</style>
