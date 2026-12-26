<template>
  <div ref="statusRef" class="connection-status">
    <el-button
      class="connection-trigger"
      text
      size="small"
      :aria-expanded="showDetails"
      :loading="connectionStore.isConnecting"
      @click="toggleDetails"
    >
      <span class="connection-dot" :class="badgeType" aria-hidden="true"></span>
      {{ connectionStore.connectionStatusText }}
      <span class="connection-ver">· v2{{ connectionStore.capabilities?.read_only ? ' 只读' : '' }}</span>
      <el-icon class="details-arrow" :class="{ open: showDetails }"><ArrowDown /></el-icon>
    </el-button>

    <transition name="status-popover">
      <div v-if="showDetails" class="status-popover-panel" role="dialog" aria-label="系统诊断">
        <div class="status-popover-header">
          <div class="header-info">
            <div class="status-title-row">
              <span class="connection-dot" :class="badgeType" aria-hidden="true"></span>
              <span class="status-title">系统诊断</span>
              <span class="latency-badge" v-if="connectionStore.connectionLatency !== null">
                {{ connectionStore.connectionLatency }}ms
              </span>
            </div>
            <div class="status-subtitle" :title="connectionStore.wsUrl">{{ connectionStore.wsUrl }}</div>
          </div>
          <div class="header-actions">
            <button type="button" class="reconnect-btn" @click.stop="reconnect">
              <el-icon :size="12"><Refresh /></el-icon>
              重连
            </button>
            <button type="button" class="pop-close-btn" aria-label="关闭" @click.stop="closeDetails">
              <el-icon :size="13"><Close /></el-icon>
            </button>
          </div>
        </div>

        <StatusPanel :compact="true" />

        <div class="diag-meta-row">
          <span>订阅 <strong>{{ connectionStore.subscribedTopics.length }}</strong> 个话题</span>
          <span>重连 <strong>{{ connectionStore.reconnectAttempts || 0 }}</strong> 次</span>
          <span class="ver-sep">·</span>
          <span class="ver-text">前端 v{{ frontendVersion }}</span>
          <span class="ver-text">{{ backendVersionText }}</span>
        </div>

        <div v-if="connectionStore.subscribedTopics.length > 0" class="subscribed-topics">
          <span
            v-for="topic in visibleTopics"
            :key="topic"
            class="topic-pill"
            :title="topic"
          >{{ topic }}</span>
          <span v-if="hiddenTopicCount > 0" class="topic-more">+{{ hiddenTopicCount }}</span>
        </div>
      </div>
    </transition>
  </div>
</template>

<script>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ArrowDown, Close, Refresh } from '@element-plus/icons-vue'
import { useConnectionStore } from '../../composables/useConnectionStore'
import StatusPanel from '../panels/StatusPanel.vue'

export default {
  name: 'ConnectionStatus',
  components: {
    ArrowDown,
    Close,
    Refresh,
    StatusPanel
  },
  setup() {
    const connectionStore = useConnectionStore()
    const showDetails = ref(false)
    const statusRef = ref(null)
    const frontendVersion = import.meta.env.VITE_FRONTEND_VERSION || 'unknown'
    const backendVersionText = computed(() => {
      if (!connectionStore.isConnected) return '后端离线'
      const version = connectionStore.capabilities?.backend_version
      return version && !['unknown', 'unavailable'].includes(version)
        ? `后端 v${version}`
        : '后端未知'
    })

    const badgeType = computed(() => {
      switch (connectionStore.connectionStatus) {
        case 'connected': return 'success'
        case 'connecting': return 'warning'
        case 'error': return 'danger'
        default: return 'info'
      }
    })

    const visibleTopics = computed(() => connectionStore.subscribedTopics.slice(0, 8))
    const hiddenTopicCount = computed(() => Math.max(0, connectionStore.subscribedTopics.length - visibleTopics.value.length))

    const toggleDetails = () => {
      showDetails.value = !showDetails.value
    }

    const closeDetails = () => {
      showDetails.value = false
    }

    const handleDocumentClick = (event) => {
      if (!showDetails.value || statusRef.value?.contains(event.target)) return
      closeDetails()
    }

    const reconnect = () => {
      connectionStore.reconnect()
    }

    onMounted(() => document.addEventListener('click', handleDocumentClick))
    onUnmounted(() => document.removeEventListener('click', handleDocumentClick))

    return {
      statusRef,
      connectionStore,
      showDetails,
      badgeType,
      visibleTopics,
      hiddenTopicCount,
      frontendVersion,
      backendVersionText,
      toggleDetails,
      closeDetails,
      reconnect
    }
  }
}
</script>

<style scoped>
.connection-status {
  position: relative;
  display: flex;
  align-items: center;
}

.connection-trigger {
  min-height: 30px;
  height: 30px;
  padding: 0 10px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-primary);
}

.connection-trigger:hover {
  background: var(--bg-hover) !important;
}

.connection-ver {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  margin-left: 3px;
}

.connection-dot {
  width: 7px;
  height: 7px;
  margin-inline-end: 6px;
  border-radius: 50%;
  background: var(--text-muted);
  flex: 0 0 auto;
}
.connection-dot.success {
  background: var(--success);
  box-shadow: 0 0 0 3px var(--success-soft);
}
.connection-dot.warning {
  background: var(--warning);
  box-shadow: 0 0 0 3px var(--warning-soft);
}
.connection-dot.danger {
  background: var(--danger);
  box-shadow: 0 0 0 3px var(--danger-soft);
}

.details-arrow {
  margin-left: 4px;
  font-size: 11px;
  color: var(--text-muted);
  transition: transform 0.2s ease;
}

.details-arrow.open {
  transform: rotate(180deg);
}

.status-popover-panel {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: min(410px, calc(100vw - 24px));
  padding: 14px;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(20px) saturate(150%);
  -webkit-backdrop-filter: blur(20px) saturate(150%);
  border: 1px solid var(--border-strong);
  border-radius: 14px;
  box-shadow: var(--shadow-lg), inset 0 1px 0 var(--glass-specular);
  z-index: 3000;
}

.status-popover-panel::before {
  content: '';
  position: absolute;
  top: -5px;
  right: 40px;
  width: 9px;
  height: 9px;
  background: var(--surface-glass-solid);
  border-left: 1px solid var(--border-strong);
  border-top: 1px solid var(--border-strong);
  transform: rotate(45deg);
}

.status-popover-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-muted);
}

.header-info {
  min-width: 0;
  flex: 1;
}

.status-title-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.status-title-row .connection-dot {
  margin-inline-end: 2px;
}

.status-title {
  color: var(--text-primary);
  font-size: 13.5px;
  font-weight: 650;
}

.latency-badge {
  margin-left: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--success-soft);
  color: var(--success);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
}

.status-subtitle {
  margin-top: 3px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
}

.pop-close-btn {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.pop-close-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.reconnect-btn {
  flex: 0 0 auto;
  height: 28px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 8px;
  border: 1px solid var(--border-strong);
  background: var(--bg-elevated);
  color: var(--text-primary);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.reconnect-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}

.diag-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--border-muted);
  color: var(--text-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.diag-meta-row strong {
  color: var(--text-primary);
  font-family: var(--font-mono);
}

.ver-sep {
  color: var(--text-muted);
}

.ver-text {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
}

.subscribed-topics {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 9px;
}

.topic-pill {
  max-width: 190px;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--neutral-10);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 10.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.topic-more {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 20px;
  padding: 0 3px;
}

.status-popover-enter-active,
.status-popover-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.status-popover-enter-from,
.status-popover-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 780px) {
  .status-popover-panel {
    right: -4px;
  }
  .status-popover-panel::before {
    right: 22px;
  }
}

@media (pointer: coarse) {
  .status-popover-panel {
    max-height: calc(100dvh - var(--header-h) - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
  }
}
</style>
