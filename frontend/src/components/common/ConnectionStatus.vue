<template>
  <div ref="statusRef" class="connection-status">
      <el-button
        class="connection-trigger"
        text
        size="small"
        :aria-expanded="showDetails"
        @click="toggleDetails"
        :loading="connectionStore.isConnecting"
      >
        <span class="connection-dot" :class="badgeType" aria-hidden="true"></span>
        {{ connectionStore.connectionStatusText }}
        <span> · v2{{ connectionStore.capabilities?.read_only ? ' 只读' : '' }}</span>
        <el-icon class="details-arrow" :class="{ open: showDetails }"><ArrowDown /></el-icon>
      </el-button>

    <transition name="status-popover">
      <div v-if="showDetails" class="status-popover-panel">
        <div class="status-popover-header">
          <div>
            <div class="status-title">系统状态</div>
            <div class="status-subtitle">{{ connectionStore.wsUrl }}</div>
          </div>
          <el-button size="small" text @click.stop="reconnect">重连</el-button>
        </div>

        <StatusPanel :compact="true" wide />

        <div class="connection-meta">
          <span>订阅 {{ connectionStore.subscribedTopics.length }} 个主题</span>
          <span>重连 {{ connectionStore.reconnectAttempts || 0 }} 次</span>
        </div>

        <div class="version-meta" aria-label="版本信息">
          <span>前端 v{{ frontendVersion }}</span>
          <span>{{ backendVersionText }}</span>
        </div>

        <div v-if="connectionStore.subscribedTopics.length > 0" class="subscribed-topics">
          <el-tag
            v-for="topic in visibleTopics"
            :key="topic"
            size="small"
            class="topic-tag"
          >
            {{ topic }}
          </el-tag>
          <span v-if="hiddenTopicCount > 0" class="topic-more">+{{ hiddenTopicCount }}</span>
        </div>
      </div>
    </transition>
  </div>
</template>

<script>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ArrowDown } from '@element-plus/icons-vue'
import { useConnectionStore } from '../../composables/useConnectionStore'
import StatusPanel from '../panels/StatusPanel.vue'

export default {
  name: 'ConnectionStatus',
  components: {
    ArrowDown,
    StatusPanel
  },
  setup() {
    const connectionStore = useConnectionStore()
    const showDetails = ref(false)
    const statusRef = ref(null)
    const frontendVersion = import.meta.env.VITE_FRONTEND_VERSION || 'unknown'
    const backendVersionText = computed(() => {
      if (!connectionStore.isConnected) return '后端未连接'
      const version = connectionStore.capabilities?.backend_version
      return version && !['unknown', 'unavailable'].includes(version)
        ? `后端 v${version}`
        : '后端版本未知'
    })

    // 徽章类型
    const badgeType = computed(() => {
      switch (connectionStore.connectionStatus) {
        case 'connected':
          return 'success'
        case 'connecting':
          return 'warning'
        case 'error':
          return 'danger'
        default:
          return 'info'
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

    onMounted(() => {
      document.addEventListener('click', handleDocumentClick)
    })

    onUnmounted(() => {
      document.removeEventListener('click', handleDocumentClick)
    })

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
  gap: 6px;
}

.connection-trigger {
  min-height: 28px;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-primary);
}

.connection-trigger:hover {
  background: var(--bg-hover) !important;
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
  width: min(740px, calc(100vw - 24px));
  padding: 14px;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  border: 1px solid var(--border-strong);
  border-radius: 14px;
  box-shadow: var(--shadow-lg);
  z-index: 3000;
}

.status-popover-panel::before {
  content: '';
  position: absolute;
  top: -5px;
  right: 26px;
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
  gap: 12px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-muted);
}

.status-title {
  color: var(--text-primary);
  font-size: 13.5px;
  font-weight: 650;
}

.status-subtitle {
  max-width: 560px;
  margin-top: 2px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.connection-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 12px;
  color: var(--text-secondary);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.version-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 8px;
  padding-top: 8px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  border-top: 1px solid var(--border-muted);
}

.subscribed-topics {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}

.topic-tag {
  max-width: 180px;
  font-family: var(--font-mono);
  font-size: 11px;
  border-radius: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.topic-more {
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 24px;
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
    right: -8px;
  }
}
@media (pointer: coarse) {
  .status-popover-panel { max-height: calc(100dvh - var(--header-h) - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom)); overflow-y: auto; overscroll-behavior: contain; }
}
</style>
