<template>
  <div class="app-shell">
    <div class="app-header">
      <div class="header-left">
        <div class="app-logo">
          <img class="logo-icon" src="/cloudtrace.svg?v=2" width="27" height="27" alt="云迹" />
          <div class="brand-text">
            <h1 class="app-title">{{ brandDisplayName }}</h1>
            <span class="app-subtitle">{{ productName }}</span>
          </div>
        </div>
        <button
          v-if="configStatusStore.currentConfigName"
          type="button"
          class="workspace-pill"
          :class="{ 'is-dirty': configStatusStore.isDirty }"
          :title="`${configStatusStore.currentConfigName}${configStatusStore.isDirty ? ' · 有未保存修改（点击打开工作区设置）' : ' · 已保存（点击打开工作区设置）'}`"
          @click="openWorkspaceSettings"
        >
          <span class="workspace-sep" aria-hidden="true">/</span>
          <span class="workspace-name">{{ configStatusStore.currentConfigName }}</span>
          <span v-if="configStatusStore.isDirty" class="workspace-dirty-dot" aria-label="有未保存修改"></span>
        </button>
      </div>
      <div class="header-right">
        <FlightTelemetry />
        <connection-status />
      </div>
    </div>

    <div class="app-content">
      <MainLayout />
    </div>
  </div>
</template>

<script>
import { defineAsyncComponent, onMounted, onUnmounted } from 'vue'
import ConnectionStatus from './components/common/ConnectionStatus.vue'
import FlightTelemetry from './components/common/FlightTelemetry.vue'
import { useConfigStatusStore } from './composables/useConfigStatusStore'
import { useConnectionStore } from './composables/useConnectionStore'
import { brandDisplayName, productName } from './config/brand.js'
import { applyAccent, getSavedAccent } from './utils/accentTheme.js'

export default {
  name: 'App',
  components: {
    MainLayout: defineAsyncComponent(() => import('./components/layout/MainLayout.vue')),
    ConnectionStatus,
    FlightTelemetry
  },
  setup() {
    document.title = `${brandDisplayName} · ${productName} 空间可视化工作台`
    applyAccent(getSavedAccent())
    const connectionStore = useConnectionStore()
    const configStatusStore = useConfigStatusStore()

    const openWorkspaceSettings = () => {
      window.dispatchEvent(new CustomEvent('cloudtrace:open-panel', { detail: 'settings' }))
    }

    onMounted(() => {
      connectionStore.initializeConnection()
    })

    onUnmounted(() => {
      connectionStore.disconnect()
    })

    return { brandDisplayName, productName, configStatusStore, openWorkspaceSettings }
  }
}
</script>

<style>
:root {
  --font-sans: 'Inter', 'HarmonyOS Sans SC', 'PingFang SC', 'Microsoft YaHei', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', 'Cascadia Code', 'SF Mono', Consolas, monospace;

  /* Modern dark surfaces */
  --bg-app: #070a10;
  --bg-surface: #0a0e16;
  --bg-panel: #101622;
  --bg-header: #141c2b;
  --bg-elevated: #121926;
  --bg-input: #0c111b;
  --border: rgba(255, 255, 255, 0.09);
  --border-strong: rgba(255, 255, 255, 0.16);
  --border-muted: rgba(255, 255, 255, 0.06);
  --text-primary: #edf2f7;
  --text-secondary: #9aa6b8;
  --text-muted: #6b788b;
  --accent: #7c8cff;
  --accent-strong: #6366f1;
  --accent-soft: rgba(124, 140, 255, 0.15);
  --success: #34d399;
  --warning: #fbbf24;
  --danger: #f87171;
  --info: #60a5fa;
  --radius: 12px;
  --radius-md: 10px;
  --radius-sm: 8px;
  --header-h: 50px;
  --panel-header-h: 34px;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --handle: rgba(148, 163, 184, 0.3);
  --handle-hover: #7c8cff;
  --shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.28);
  --shadow-md: 0 10px 28px -10px rgba(0, 0, 0, 0.55);
  --shadow-lg: 0 18px 44px -12px rgba(0, 0, 0, 0.65);
  --glass-specular: rgba(255, 255, 255, 0.12);
  --scrollbar-thumb: rgba(148, 163, 184, 0.28);
  --bg-hover: rgba(255, 255, 255, 0.06);
  --bg-active: rgba(255, 255, 255, 0.1);
  --accent-dark: #4f46e5;
  --accent-mid: #6366f1;
  --accent-glow: #a5b4fc;
  --text-inverse: #ffffff;
  --bg-subtle: rgba(148, 163, 184, 0.08);
  --border-subtle: rgba(255, 255, 255, 0.08);

  /* Unified 3-tier frosted-glass surface tokens */
  --surface-glass: rgba(13, 18, 29, 0.80);
  --surface-glass-strong: rgba(13, 18, 29, 0.80);
  --surface-glass-solid: rgba(14, 20, 32, 0.92);
  --surface-glass-muted: rgba(13, 18, 29, 0.62);
  --surface-glass-soft: rgba(13, 18, 29, 0.42);
  --surface-glass-faint: rgba(13, 18, 29, 0.28);
  --surface-card: rgba(255, 255, 255, 0.045);
  --surface-field: rgba(6, 9, 15, 0.46);
  --surface-chart: rgba(6, 9, 15, 0.46);
  --surface-overlay: rgba(10, 14, 22, 0.86);
  --surface-tooltip: rgba(11, 15, 23, 0.86);
  --surface-hint: rgba(11, 15, 23, 0.72);
  --neutral-05: rgba(255, 255, 255, 0.04);
  --neutral-10: rgba(255, 255, 255, 0.07);
  --neutral-15: rgba(255, 255, 255, 0.11);
  --neutral-20: rgba(255, 255, 255, 0.14);
  --neutral-30: rgba(255, 255, 255, 0.22);
  --neutral-40: rgba(255, 255, 255, 0.32);
  --neutral-60: rgba(255, 255, 255, 0.5);
  --text-inverse-muted: rgba(237, 242, 247, 0.86);
  --text-inverse-faint: rgba(255, 255, 255, 0.25);
  --shadow-color-10: rgba(0, 0, 0, 0.12);
  --shadow-color-20: rgba(0, 0, 0, 0.22);
  --shadow-color-30: rgba(0, 0, 0, 0.32);
  --shadow-color-35: rgba(0, 0, 0, 0.42);
  --shadow-color-50: rgba(0, 0, 0, 0.55);

  /* Semantic visualization colors */
  --viz-blue: #60a5fa;
  --viz-blue-10: rgba(96, 165, 250, 0.1);
  --viz-blue-20: rgba(96, 165, 250, 0.18);
  --viz-blue-30: rgba(96, 165, 250, 0.28);
  --viz-blue-40: rgba(96, 165, 250, 0.4);
  --viz-cyan: #22d3ee;
  --viz-cyan-20: rgba(34, 211, 238, 0.18);
  --viz-cyan-30: rgba(34, 211, 238, 0.3);
  --viz-green: #34d399;
  --viz-green-10: rgba(52, 211, 153, 0.1);
  --viz-green-20: rgba(52, 211, 153, 0.18);
  --viz-green-30: rgba(52, 211, 153, 0.28);
  --viz-green-40: rgba(52, 211, 153, 0.4);
  --viz-orange: #fbbf24;
  --viz-orange-10: rgba(251, 191, 36, 0.1);
  --viz-orange-15: rgba(251, 191, 36, 0.15);
  --viz-orange-20: rgba(251, 191, 36, 0.2);
  --viz-orange-30: rgba(251, 191, 36, 0.3);
  --viz-purple: #a78bfa;
  --viz-purple-20: rgba(167, 139, 250, 0.2);
  --viz-purple-30: rgba(167, 139, 250, 0.3);
  --viz-lime: #a3e635;
  --viz-lime-20: rgba(163, 230, 53, 0.2);
  --viz-lime-30: rgba(163, 230, 53, 0.3);
  --viz-deep-orange: #fb923c;
  --viz-deep-orange-20: rgba(251, 146, 60, 0.2);
  --viz-deep-orange-30: rgba(251, 146, 60, 0.3);
  --viz-pink: #f472b6;
  --viz-pink-20: rgba(244, 114, 182, 0.2);
  --viz-pink-30: rgba(244, 114, 182, 0.3);
  --viz-red: #f87171;
  --accent-strong-20: rgba(124, 140, 255, 0.2);
  --accent-strong-30: rgba(124, 140, 255, 0.32);
  --accent-strong-50: rgba(124, 140, 255, 0.5);
  --danger-soft: rgba(248, 113, 113, 0.16);
  --success-soft: rgba(52, 211, 153, 0.14);
  --success-glow: rgba(52, 211, 153, 0.45);
  --warning-soft: rgba(251, 191, 36, 0.14);
  --danger-surface: rgba(248, 113, 113, 0.1);
  --muted-surface: rgba(148, 163, 184, 0.08);

  /* Chart palette and 3D axes */
  --chart-series-1: #7c8cff;
  --chart-series-2: #34d399;
  --chart-series-3: #fbbf24;
  --chart-series-4: #f87171;
  --chart-series-5: #94a3b8;
  --chart-series-6: #22d3ee;
  --chart-series-7: #4ade80;
  --chart-series-8: #fb923c;
  --chart-series-9: #f43f5e;
  --chart-series-10: #60a5fa;
  --chart-series-11: #f472b6;
  --chart-series-12: #a78bfa;
  --chart-series-13: #818cf8;
  --chart-series-14: #2dd4bf;
  --chart-series-15: #38bdf8;
  --axis-x: #ef4444;
  --axis-y: #22c55e;
  --axis-z: #3b82f6;
  --scene-background: #0b0f17;

  --el-color-primary: var(--accent-strong);
  --el-color-success: var(--success);
  --el-color-warning: var(--warning);
  --el-color-danger: var(--danger);
  --el-color-info: var(--info);

  --el-bg-color: var(--bg-panel);
  --el-bg-color-page: var(--bg-app);
  --el-bg-color-overlay: var(--bg-header);

  --el-text-color-primary: var(--text-primary);
  --el-text-color-regular: var(--text-primary);
  --el-text-color-secondary: var(--text-secondary);
  --el-text-color-placeholder: var(--text-muted);

  --el-border-color: var(--border);
  --el-border-color-light: var(--border-muted);
  --el-border-color-lighter: var(--border-muted);
  --el-border-color-extra-light: var(--border-muted);
  --el-border-radius-base: var(--radius-sm);
  --el-fill-color: var(--bg-elevated);
  --el-fill-color-light: var(--bg-hover);
  --el-fill-color-lighter: var(--bg-subtle);
  --el-fill-color-extra-light: var(--neutral-05);
  --el-fill-color-dark: var(--bg-active);
  --el-fill-color-darker: var(--neutral-20);
  --el-fill-color-blank: var(--bg-input);
  --el-disabled-bg-color: var(--neutral-05);
  --el-disabled-text-color: var(--text-muted);
  --el-disabled-border-color: var(--border-muted);
}

:root[data-theme='light'] {
  color-scheme: light;
  --bg-app: #eef2f6;
  --bg-surface: #e6ecf2;
  --bg-panel: #ffffff;
  --bg-header: #f8fafc;
  --bg-elevated: #f1f5f9;
  --bg-input: #ffffff;
  --border: rgba(15, 23, 42, 0.1);
  --border-strong: rgba(15, 23, 42, 0.18);
  --border-muted: rgba(15, 23, 42, 0.06);
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #64748b;
  --accent: #4f46e5;
  --accent-strong: #4338ca;
  --accent-soft: rgba(79, 70, 229, 0.1);
  --success: #059669;
  --warning: #b45309;
  --danger: #dc2626;
  --info: #2563eb;
  --handle: rgba(100, 116, 139, 0.35);
  --handle-hover: #4f46e5;
  --shadow-sm: 0 2px 8px rgba(15, 23, 42, 0.06);
  --shadow-md: 0 10px 28px -12px rgba(15, 23, 42, 0.14);
  --shadow-lg: 0 18px 44px -14px rgba(15, 23, 42, 0.2);
  --glass-specular: rgba(255, 255, 255, 0.85);
  --scrollbar-thumb: rgba(100, 116, 139, 0.32);
  --bg-hover: rgba(15, 23, 42, 0.05);
  --bg-active: rgba(15, 23, 42, 0.09);
  --accent-dark: #4338ca;
  --accent-mid: #4f46e5;
  --accent-glow: #4338ca;
  --accent-strong-20: rgba(79, 70, 229, 0.16);
  --accent-strong-30: rgba(79, 70, 229, 0.24);
  --accent-strong-50: rgba(79, 70, 229, 0.42);
  --bg-subtle: rgba(15, 23, 42, 0.04);
  --border-subtle: rgba(15, 23, 42, 0.09);
  --surface-glass: rgba(255, 255, 255, 0.84);
  --surface-glass-strong: rgba(255, 255, 255, 0.84);
  --surface-glass-solid: rgba(255, 255, 255, 0.94);
  --surface-glass-muted: rgba(248, 250, 252, 0.8);
  --surface-glass-soft: rgba(255, 255, 255, 0.64);
  --surface-glass-faint: rgba(255, 255, 255, 0.5);
  --surface-card: rgba(15, 23, 42, 0.038);
  --surface-field: rgba(255, 255, 255, 0.72);
  --surface-chart: rgba(255, 255, 255, 0.72);
  --surface-overlay: rgba(248, 250, 252, 0.92);
  --surface-tooltip: rgba(15, 23, 42, 0.84);
  --surface-hint: rgba(241, 245, 249, 0.9);
  --neutral-05: rgba(15, 23, 42, 0.03);
  --neutral-10: rgba(15, 23, 42, 0.06);
  --neutral-15: rgba(15, 23, 42, 0.09);
  --neutral-20: rgba(15, 23, 42, 0.12);
  --neutral-30: rgba(15, 23, 42, 0.18);
  --neutral-40: rgba(15, 23, 42, 0.28);
  --neutral-60: rgba(15, 23, 42, 0.45);
  --shadow-color-10: rgba(15, 23, 42, 0.06);
  --shadow-color-20: rgba(15, 23, 42, 0.1);
  --shadow-color-30: rgba(15, 23, 42, 0.14);
  --shadow-color-35: rgba(15, 23, 42, 0.18);
  --shadow-color-50: rgba(15, 23, 42, 0.24);
  --success-soft: rgba(5, 150, 105, 0.1);
  --success-glow: rgba(5, 150, 105, 0.35);
  --warning-soft: rgba(180, 83, 9, 0.1);
  --danger-soft: rgba(220, 38, 38, 0.1);
  --danger-surface: rgba(220, 38, 38, 0.08);
  --muted-surface: rgba(100, 116, 139, 0.1);
  --scene-background: #dfe6ef;
}

:root:not([data-theme]),
:root[data-theme='dark'] {
  color-scheme: dark;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body {
  font-family: var(--font-sans);
  font-feature-settings: 'tnum';
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  background: var(--bg-app);
  color: var(--text-primary);
  overflow: hidden;
}

.app-shell {
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  background: var(--bg-app);
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  position: relative;
  overflow: hidden;
}

.app-header {
  position: fixed;
  top: 12px;
  left: var(--hud-left, 76px);
  right: var(--hud-right, 376px);
  z-index: 60;
  min-height: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0;
  background: transparent;
  border: 0;
  pointer-events: none;
}

.header-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  background: var(--surface-glass);
  backdrop-filter: blur(20px) saturate(155%);
  -webkit-backdrop-filter: blur(20px) saturate(155%);
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  box-shadow: var(--shadow-md), inset 0 1px 0 var(--glass-specular);
  pointer-events: auto;
}

html.zen-mode .app-header {
  left: 14px !important;
  right: 14px !important;
}

.app-logo {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

.logo-icon {
  display: block;
  border-radius: 6px;
  box-shadow: 0 4px 12px -4px var(--accent-strong-50);
}

.brand-text {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.app-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--text-primary);
  line-height: 1;
}

.app-subtitle {
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  color: var(--text-muted);
  letter-spacing: 0.01em;
}

@media (max-width: 760px) {
  .app-subtitle {
    display: none;
  }
}

.workspace-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 220px;
  height: 26px;
  padding: 0 7px;
  margin-left: 2px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.workspace-pill:hover {
  background: var(--bg-hover);
  border-color: var(--border);
  color: var(--text-primary);
}

.workspace-sep {
  color: var(--text-muted);
  font-size: 13px;
}

.workspace-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 11.5px;
}

.workspace-dirty-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--warning);
  box-shadow: 0 0 0 3px var(--warning-soft);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 1 auto;
  min-width: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  pointer-events: none;
}

.header-right > * {
  pointer-events: auto;
  height: 40px;
  background: var(--surface-glass);
  backdrop-filter: blur(20px) saturate(155%);
  -webkit-backdrop-filter: blur(20px) saturate(155%);
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  box-shadow: var(--shadow-md), inset 0 1px 0 var(--glass-specular);
}

.header-right .flight-telemetry {
  padding: 0 2px;
  overflow: hidden;
}

.header-right .connection-status {
  padding: 0 4px;
  flex: 0 0 auto;
}

.app-content {
  width: 100%;
  height: 100%;
  position: relative;
  z-index: 2;
  overflow: hidden;
}

::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: var(--scrollbar-thumb);
  border-radius: 999px;
}

::-webkit-scrollbar-thumb:hover {
  background: var(--handle-hover);
}

::-webkit-scrollbar-corner {
  background: transparent;
}

.el-card {
  background: var(--bg-panel) !important;
  border: 1px solid var(--border) !important;
  border-radius: var(--radius) !important;
  box-shadow: none !important;
}

.el-button {
  --el-button-bg-color: var(--bg-header);
  --el-button-border-color: var(--border);
  --el-button-text-color: var(--text-primary);
  --el-button-hover-bg-color: var(--bg-hover);
  --el-button-hover-border-color: var(--border-strong);
  --el-button-hover-text-color: var(--text-primary);
  --el-button-active-bg-color: var(--bg-active);
  --el-button-active-border-color: var(--border-strong);
  border-radius: var(--radius-sm);
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.el-button--primary {
  --el-button-bg-color: var(--accent-dark);
  --el-button-border-color: transparent;
  --el-button-text-color: var(--text-inverse);
  --el-button-hover-bg-color: var(--accent-mid);
  --el-button-hover-border-color: transparent;
  --el-button-hover-text-color: var(--text-inverse);
  --el-button-active-bg-color: var(--accent-dark);
  --el-button-active-border-color: transparent;
  --el-button-disabled-bg-color: var(--neutral-10);
  --el-button-disabled-border-color: var(--border);
  --el-button-disabled-text-color: var(--text-muted);
  box-shadow: 0 4px 12px -4px var(--accent-strong-50);
}

.el-button--primary.is-disabled,
.el-button--primary.is-disabled:hover {
  box-shadow: none;
}

.el-button.is-disabled,
.el-button.is-disabled:hover {
  --el-button-disabled-bg-color: var(--neutral-05);
  --el-button-disabled-border-color: var(--border-muted);
  --el-button-disabled-text-color: var(--text-muted);
  color: var(--text-muted) !important;
  opacity: 0.55;
}

.el-button--danger.is-text.is-disabled,
.el-button--danger.is-text.is-disabled:hover {
  color: var(--text-muted) !important;
  background: transparent !important;
  border-color: transparent !important;
}

/* Dark/Light adaptive tags — eliminates stark white Element Plus chips */
.el-tag {
  --el-tag-bg-color: var(--neutral-10) !important;
  --el-tag-border-color: var(--border) !important;
  --el-tag-text-color: var(--text-secondary) !important;
  background-color: var(--el-tag-bg-color) !important;
  border-color: var(--el-tag-border-color) !important;
  color: var(--el-tag-text-color) !important;
}

.el-tag.el-tag--success {
  --el-tag-bg-color: var(--success-soft) !important;
  --el-tag-border-color: color-mix(in srgb, var(--success) 32%, transparent) !important;
  --el-tag-text-color: var(--success) !important;
}

.el-tag.el-tag--warning {
  --el-tag-bg-color: var(--warning-soft) !important;
  --el-tag-border-color: color-mix(in srgb, var(--warning) 32%, transparent) !important;
  --el-tag-text-color: var(--warning) !important;
}

.el-tag.el-tag--danger {
  --el-tag-bg-color: var(--danger-soft) !important;
  --el-tag-border-color: color-mix(in srgb, var(--danger) 32%, transparent) !important;
  --el-tag-text-color: var(--danger) !important;
}

.el-tag.el-tag--info {
  --el-tag-bg-color: var(--neutral-10) !important;
  --el-tag-border-color: var(--border) !important;
  --el-tag-text-color: var(--text-secondary) !important;
}

.el-button--success {
  --el-button-bg-color: color-mix(in srgb, var(--success) 60%, var(--bg-app));
  --el-button-border-color: color-mix(in srgb, var(--success) 75%, var(--bg-app));
  --el-button-hover-bg-color: color-mix(in srgb, var(--success) 75%, var(--bg-app));
  --el-button-hover-border-color: var(--success);
}

.el-input__wrapper,
.el-select__wrapper {
  background: var(--surface-field) !important;
  border: 1px solid var(--border) !important;
  border-radius: var(--radius-sm) !important;
  box-shadow: none !important;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.el-input__wrapper:hover,
.el-select__wrapper:hover {
  border-color: var(--border-strong) !important;
}

.el-input__wrapper.is-focus,
.el-select__wrapper.is-focused {
  border-color: var(--accent) !important;
  box-shadow: 0 0 0 3px var(--accent-soft) !important;
}

.el-select .el-input__wrapper {
  background: var(--surface-field) !important;
}

.el-popper.is-light,
.el-popper {
  background: var(--surface-glass-solid) !important;
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  border: 1px solid var(--border-strong) !important;
  border-radius: var(--radius-md) !important;
  box-shadow: var(--shadow-lg) !important;
  color: var(--text-primary) !important;
}

.el-dropdown-menu {
  background: transparent !important;
  border: 0 !important;
  padding: 4px !important;
}

.el-dropdown-menu__item {
  color: var(--text-primary) !important;
  border-radius: 7px;
  font-size: 13px;
}

.el-dropdown-menu__item:not(.is-disabled):hover {
  background: var(--bg-hover) !important;
  color: var(--accent) !important;
}

.el-popper.is-light .el-popper__arrow::before,
.el-popper .el-popper__arrow::before {
  background: var(--surface-glass-solid) !important;
  border-color: var(--border-strong) !important;
}

.el-select-dropdown__list {
  padding: 4px 0 !important;
}

.el-select-dropdown__item {
  border-radius: 6px;
  margin: 0 4px;
  color: var(--text-primary) !important;
  background: transparent;
}

.el-select-dropdown__item.is-hovering,
.el-select-dropdown__item.hover,
.el-select-dropdown__item:hover {
  background: var(--bg-hover) !important;
  color: var(--text-primary) !important;
}

.el-select-dropdown__item.is-selected {
  background: var(--accent-soft) !important;
  color: var(--accent) !important;
  font-weight: 600;
}

.el-select-dropdown__item.is-selected.is-hovering,
.el-select-dropdown__item.is-selected:hover {
  background: var(--accent-strong-20) !important;
  color: var(--accent) !important;
}

.el-select-dropdown__item.is-disabled {
  color: var(--text-muted) !important;
  background: transparent !important;
  opacity: 0.55;
}

.el-switch {
  --el-switch-on-color: var(--accent-strong);
  --el-switch-off-color: var(--neutral-30);
}

.el-slider {
  --el-slider-main-bg-color: var(--accent);
  --el-slider-runway-bg-color: var(--neutral-20);
  --el-slider-height: 4px;
}

.el-slider__button {
  width: 14px;
  height: 14px;
  border: 2px solid var(--accent);
  background: var(--bg-panel);
  box-shadow: var(--shadow-sm);
}

/* Shared control scale for desktop and tablet. */
:root {
  --panel-header-h: 34px;
}

button,
[role="button"] {
  -webkit-tap-highlight-color: transparent;
}

.el-button {
  min-height: 32px;
  min-width: 32px;
  font-size: 12.5px;
}

.el-input__wrapper,
.el-select__wrapper {
  min-height: 32px !important;
}

.el-input__inner,
.el-textarea__inner {
  font-size: 13px !important;
}

.el-input-number {
  min-height: 32px;
}

.app-shell .el-input-number__increase,
.app-shell .el-input-number__decrease {
  width: 26px;
  background: var(--bg-elevated);
  color: var(--text-primary);
  border-color: var(--border);
  opacity: 0.85;
}

.app-shell .el-input-number__increase:hover,
.app-shell .el-input-number__decrease:hover {
  background: var(--bg-hover);
  color: var(--accent);
  opacity: 1;
}

.el-checkbox {
  min-height: 30px;
  --el-checkbox-disabled-border-color: var(--border-strong);
  --el-checkbox-disabled-input-fill: var(--neutral-05);
}

.el-select-dropdown__item,
.el-dropdown-menu__item {
  min-height: 34px;
  line-height: 34px;
}

.el-dialog {
  max-width: calc(100vw - 24px);
  border-radius: 14px !important;
  box-shadow: var(--shadow-lg) !important;
}

.el-popover.el-popper {
  max-width: calc(100vw - 24px);
  box-sizing: border-box;
}

.el-message {
  top: 62px !important;
  background: var(--surface-glass-solid) !important;
  backdrop-filter: blur(18px) saturate(145%);
  -webkit-backdrop-filter: blur(18px) saturate(145%);
  border: 1px solid var(--border-strong) !important;
  border-radius: 10px !important;
  box-shadow: var(--shadow-lg) !important;
  padding: 9px 14px !important;
  --el-message-text-color: var(--text-primary);
  --el-message-bg-color: var(--surface-glass-solid);
  --el-message-border-color: var(--border-strong);
}

.el-message .el-message__content {
  color: var(--text-primary) !important;
  font-size: 12.5px !important;
  font-weight: 500;
}

.el-message--success {
  border-left: 3px solid var(--success) !important;
}
.el-message--success .el-message__icon {
  color: var(--success) !important;
}

.el-message--warning {
  border-left: 3px solid var(--warning) !important;
}
.el-message--warning .el-message__icon {
  color: var(--warning) !important;
}

.el-message--error {
  border-left: 3px solid var(--danger) !important;
}
.el-message--error .el-message__icon {
  color: var(--danger) !important;
}

.el-message--info {
  border-left: 3px solid var(--accent) !important;
}
.el-message--info .el-message__icon {
  color: var(--accent) !important;
}

@media (max-width: 1180px) {
  .workspace-pill {
    max-width: 150px;
  }

  .header-right .flight-telemetry .telemetry-item {
    padding: 0 7px;
    gap: 4px;
    font-size: 11px;
  }
}

@media (max-width: 960px) {
  .header-right .flight-telemetry {
    display: none;
  }
}

@media (max-width: 900px) {
  .header-right .flight-telemetry {
    display: grid;
  }

  .app-header {
    top: 8px;
    left: 8px !important;
    right: 8px !important;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: 38px auto;
    gap: 6px 8px;
    align-items: center;
  }

  .header-left {
    height: 38px;
    padding: 0 10px;
    justify-self: start;
    max-width: 100%;
  }

  .header-right {
    display: contents;
  }

  .header-right .flight-telemetry {
    grid-row: 2;
    grid-column: 1 / -1;
    height: auto;
    padding: 5px 6px;
    border-radius: 10px;
    background: var(--surface-glass);
    backdrop-filter: blur(18px) saturate(150%);
    -webkit-backdrop-filter: blur(18px) saturate(150%);
    border: 1px solid var(--border-strong);
    box-shadow: var(--shadow-md);
    pointer-events: auto;
  }

  .header-right .connection-status {
    grid-row: 1;
    grid-column: 2;
    height: 38px;
    justify-self: end;
    pointer-events: auto;
  }
}

@media (max-width: 540px) {
  .workspace-pill {
    display: none;
  }
}

@media (max-width: 460px) {
  .app-logo {
    gap: 6px;
  }

  .logo-icon {
    width: 22px;
    height: 22px;
  }

  .app-title {
    font-size: 13.5px;
  }
}

@media (pointer: coarse) {
  .el-input__inner,
  .el-textarea__inner {
    font-size: 16px !important;
  }
}
</style>
