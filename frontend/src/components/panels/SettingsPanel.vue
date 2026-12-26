<template>
  <div class="settings-panel">
    <!-- 1. Workspace Visual List -->
    <section class="settings-section">
      <div class="section-heading">
        <h4>工作区配置</h4>
        <span class="heading-badge">{{ workspaceSuffix }}</span>
      </div>

      <div class="workspace-list">
        <div
          v-for="file in configFiles"
          :key="file"
          class="workspace-item"
          :class="{ active: currentLoadedName === file, selected: selectedConfigName === file }"
          @click="loadWorkspaceByName(file)"
        >
          <span class="ws-dot" :class="{ on: currentLoadedName === file }" aria-hidden="true"></span>
          <span class="ws-name" :title="file">{{ file }}</span>
          <span v-if="currentLoadedName === file" class="ws-tag">当前</span>
          <span v-if="file === defaultWorkspace" class="ws-lock" title="启动默认工作区，不可删除" aria-label="默认工作区">
            <el-icon :size="12"><Lock /></el-icon>
          </span>
          <button
            v-else
            type="button"
            class="ws-del-btn"
            :disabled="busy"
            title="删除工作区"
            aria-label="删除工作区"
            @click.stop="deleteWorkspaceByName(file)"
          >
            <el-icon :size="12"><Delete /></el-icon>
          </button>
        </div>
        <div v-if="!configFiles.length" class="workspace-empty">暂无已保存工作区</div>
      </div>

      <div class="save-row">
        <el-input
          id="workspace-name"
          v-model="configName"
          placeholder="保存为新名称（如 flight-01）"
          size="small"
          :disabled="busy"
          @keyup.enter="saveConfig"
        />
        <el-button size="small" type="primary" :disabled="busy || !configName.trim()" @click="saveConfig">
          保存
        </el-button>
      </div>
    </section>

    <!-- 2. Appearance Visual Theme Cards + Accent -->
    <section class="settings-section">
      <div class="section-heading">
        <h4>界面外观</h4>
        <span class="heading-badge">随工作区保存</span>
      </div>

      <div class="theme-cards" role="radiogroup" aria-label="界面主题">
        <button
          type="button"
          class="theme-card dark-preview"
          :class="{ active: selectedTheme === 'dark' }"
          @click="selectedTheme = 'dark'"
        >
          <div class="preview-mini dark">
            <span class="pm-rail"></span>
            <span class="pm-body"></span>
            <span class="pm-side"></span>
          </div>
          <span>深色工作台</span>
        </button>

        <button
          type="button"
          class="theme-card light-preview"
          :class="{ active: selectedTheme === 'light' }"
          @click="selectedTheme = 'light'"
        >
          <div class="preview-mini light">
            <span class="pm-rail"></span>
            <span class="pm-body"></span>
            <span class="pm-side"></span>
          </div>
          <span>浅色工作室</span>
        </button>
      </div>

      <div class="accent-row">
        <span class="sub-label">强调色</span>
        <div class="accent-swatches" role="radiogroup" aria-label="强调色">
          <button
            v-for="preset in accentPresets"
            :key="preset.id"
            type="button"
            class="accent-swatch"
            :class="{ active: selectedAccent === preset.id }"
            :style="{ '--swatch': selectedTheme === 'light' ? preset.light : preset.dark }"
            :title="preset.label"
            :aria-label="preset.label"
            :aria-checked="selectedAccent === preset.id"
            role="radio"
            @click="chooseAccent(preset.id)"
          />
        </div>
        <span class="accent-name">{{ activeAccentLabel }}</span>
      </div>
    </section>

    <!-- 3. Flight Telemetry & Voice -->
    <section class="settings-section">
      <div class="section-heading">
        <h4>飞控遥测 · 语音</h4>
        <span class="heading-badge">实时</span>
      </div>
      <div class="field-row" v-for="item in flightIndicators" :key="item.key">
        <label>{{ item.label }}话题</label>
        <el-select
          :model-value="flightTopics[item.key]"
          size="small"
          clearable
          filterable
          placeholder="选择对应话题"
          @visible-change="v => v && loadTopics()"
          @update:model-value="name => setFlightTopic(item, name, telemetryTopics)"
        >
          <el-option
            v-for="name in flightTopicOptions(item, telemetryTopics)"
            :key="name"
            :label="name"
            :value="name"
          />
        </el-select>
      </div>
      <div class="field-row field-row--inline">
        <label>状态语音告警</label>
        <div class="switch-wrap">
          <span v-if="!flightVoiceSupported" class="muted-note">不支持</span>
          <el-switch v-model="flightVoiceEnabled" :disabled="!flightVoiceSupported" size="small" />
        </div>
      </div>
    </section>

    <!-- 4. Symmetric 2x3 Chinese Summary Grid -->
    <section class="settings-section">
      <div class="section-heading">
        <h4>工作区摘要</h4>
        <span class="heading-badge">实时快照</span>
      </div>
      <div class="summary-grid">
        <div class="summary-item">
          <span class="summary-label">参考坐标系</span>
          <span class="summary-value">{{ configSummary.fixedFrame }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">显示图层</span>
          <span class="summary-value">{{ displayCount }} 项</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">定位话题</span>
          <span class="summary-value" :title="configSummary.odomTopic">{{ configSummary.odomTopic || '未绑定' }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">激活点云</span>
          <span class="summary-value" :title="configSummary.pointCloudTopic">{{ configSummary.pointCloudTopic || '无' }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">场景辅助</span>
          <span class="summary-value">{{ sceneSummary }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">视角与主题</span>
          <span class="summary-value">{{ viewLabel }} · {{ selectedTheme === 'light' ? '浅色' : '深色' }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { Delete, Lock } from '@element-plus/icons-vue'
import { useConfigStatusStore } from '../../composables/useConfigStatusStore'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { configApi } from '../../services/api'
import { systemMessage } from '../../composables/useSystemMessage'
import {
  flightIndicators,
  flightTopics,
  flightTopicOptions,
  flightVoiceEnabled,
  flightVoiceSupported,
  setFlightTopic
} from '../../composables/flightTelemetryTopics'
import {
  defaultWorkspace, forgetConfig, normalizeConfigName, rememberConfig, workspaceStem, workspaceSuffix
} from '../../utils/startupConfig'
import { ACCENT_PRESETS, applyAccent, getSavedAccent } from '../../utils/accentTheme.js'

const VIEW_LABELS = { top: '俯视', side: '侧视', iso: '等距' }

export default {
  name: 'SettingsPanel',
  components: { Delete, Lock },
  props: {
    settingsSnapshot: { type: Object, default: () => ({}) },
    displaySnapshot: { type: Array, default: () => [] }
  },
  emits: [
    'odom-topic-change',
    'settings-update',
    'capture-scene-state',
    'config-saved',
    'display-config-apply',
    'fixed-frame-change',
    'follow-frame-change'
  ],
  setup(props, { emit }) {
    const configStatusStore = useConfigStatusStore()
    const connectionStore = useConnectionStore()
    const startup = inject('startupWorkspace')
    const configName = ref('')
    const selectedConfigName = ref('')
    const configFiles = ref([])
    const busy = ref(false)
    const telemetryTopics = ref([])

    const currentLoadedName = computed(() => configStatusStore.currentConfigName || '')

    const configSummary = computed(() => ({
      fixedFrame: props.settingsSnapshot.fixedFrame || 'map',
      odomTopic: props.settingsSnapshot.position?.odomTopic || '',
      pointCloudTopic: props.displaySnapshot
        .filter(d => d.visible && d.messageType.endsWith('/PointCloud2'))
        .map(d => d.name.split('/').pop()).join(', '),
      viewPreset: props.settingsSnapshot.scene?.viewPreset || 'iso'
    }))

    const viewLabel = computed(() => VIEW_LABELS[configSummary.value.viewPreset] || configSummary.value.viewPreset)

    const sceneSummary = computed(() => {
      const scene = props.settingsSnapshot.scene || {}
      return `${scene.showGrid !== false ? '网格开' : '网格关'} / ${scene.showAxes !== false ? '轴开' : '轴关'}`
    })

    const selectedTheme = computed({
      get: () => props.settingsSnapshot.appearance?.theme === 'light' ? 'light' : 'dark',
      set: (theme) => {
        emit('settings-update', { type: 'appearance', theme })
        applyAccent(selectedAccent.value, theme)
      }
    })
    const selectedAccent = ref(getSavedAccent())
    const activeAccentLabel = computed(() =>
      ACCENT_PRESETS.find(p => p.id === selectedAccent.value)?.label || ''
    )
    const chooseAccent = (id) => {
      selectedAccent.value = applyAccent(id, selectedTheme.value)
    }

    const displayCount = computed(() => props.displaySnapshot.length)

    const buildConfig = () => {
      const { yaw: _yaw, ...persistedGoal } = props.settingsSnapshot.goal || {}
      return {
        ...props.settingsSnapshot,
        goal: persistedGoal,
        displays: props.displaySnapshot
      }
    }

    watch(
      () => [props.settingsSnapshot, props.displaySnapshot],
      () => configStatusStore.updateCurrentConfig(buildConfig()),
      { deep: true, immediate: true }
    )

    const loadTopics = async () => {
      if (!connectionStore.isConnected) return
      try {
        const list = await connectionStore.getTopics()
        telemetryTopics.value = (list || [])
          .filter(t => t?.name)
          .map(t => ({ name: t.name, messageType: t.message_type || t.messageType || 'unknown' }))
      } catch { /* ignore */ }
    }

    const loadConfigFiles = async () => {
      try {
        configFiles.value = await configApi.listConfigs()
      } catch (error) {
        console.warn('Failed to load config list:', error)
      }
    }

    const applyConfig = (cfg) => {
      emit('fixed-frame-change', cfg.fixedFrame || 'map')
      emit('follow-frame-change', cfg.followFrame || '')
      emit('settings-update', {
        type: 'scene',
        source: 'config',
        showGrid: cfg.scene?.showGrid !== false,
        showAxes: cfg.scene?.showAxes !== false,
        viewPreset: cfg.scene?.viewPreset || 'iso',
        camera: cfg.scene?.camera || null
      })
      emit('settings-update', {
        type: 'layout',
        sceneWidth: cfg.layout?.sceneWidth || 68,
        panelHeights: cfg.layout?.panelHeights || null,
        collapsedPanels: cfg.layout?.collapsedPanels || null
      })
      emit('settings-update', {
        type: 'appearance',
        theme: cfg.appearance?.theme || 'dark'
      })
      emit('settings-update', {
        type: 'video',
        video: cfg.video || {
          sourceUrl: '',
          visible: false,
          layout: { x: null, y: null, width: 360, height: 240 }
        }
      })
      emit('settings-update', {
        type: 'goal',
        goal: cfg.goal || { x: 0, y: 0, z: 0 }
      })
      const position = cfg.position || {}
      emit('odom-topic-change', typeof position.odomTopic === 'string' ? position.odomTopic : '')
      emit('settings-update', {
        type: 'position',
        showRobotModel: position.showRobotModel === true,
        showTrajectory: position.showTrajectory !== false,
        trajectoryLength: position.trajectoryLength || 100
      })
      emit('display-config-apply', cfg.displays)
    }

    const validateConfig = (config) => {
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('配置主体必须是对象')
      if (typeof config.fixedFrame !== 'string' || !config.fixedFrame.trim()) throw new Error('Fixed Frame 不能为空')
      if (!Array.isArray(config.displays)) throw new Error('Displays 必须是数组')
      config.displays.forEach((display, index) => {
        if (!display || typeof display.name !== 'string' || typeof display.messageType !== 'string') {
          throw new Error(`第 ${index + 1} 个 Display 格式无效`)
        }
      })
      return config
    }

    const saveConfig = async () => {
      if (busy.value) return
      try {
        const name = normalizeConfigName(configName.value)
        busy.value = true
        emit('capture-scene-state')
        await nextTick()
        const config = JSON.parse(JSON.stringify(validateConfig(buildConfig())))
        const result = await configApi.saveConfig(name, config)
        configName.value = workspaceStem(name)
        selectedConfigName.value = name
        configStatusStore.markSaved(name, config, result.modified_at)
        rememberConfig(name)
        emit('config-saved', config)
        if (!configFiles.value.includes(name)) configFiles.value = [...configFiles.value, name].sort()
        systemMessage.success(`工作区已保存: ${name}`)
      } catch (error) {
        systemMessage.fromError(error, '保存工作区失败')
      } finally {
        busy.value = false
      }
    }

    const openWorkspace = async (initial = null, targetName = '') => {
      if (busy.value) return
      busy.value = true
      try {
        if (initial?.error) throw initial.error
        const nameToLoad = targetName || selectedConfigName.value
        const data = initial?.data ?? await configApi.getConfig(nameToLoad)
        const config = validateConfig(data.config)
        applyConfig(config)
        selectedConfigName.value = data.name
        configName.value = workspaceStem(data.name)
        await nextTick()
        configStatusStore.markLoaded(data.name, buildConfig(), data.modified_at)
        if (!initial) {
          rememberConfig(data.name)
          systemMessage.success(`已切换工作区: ${data.name}`)
        }
      } catch (error) {
        systemMessage.fromError(error, '读取工作区失败')
      } finally {
        busy.value = false
      }
    }

    const loadWorkspaceByName = (file) => {
      selectedConfigName.value = file
      openWorkspace(null, file)
    }

    const deleteWorkspaceByName = async (name) => {
      if (busy.value || !name || name === defaultWorkspace) return
      busy.value = true
      try {
        await configApi.deleteConfig(name)
        forgetConfig(name)
        configStatusStore.markDeleted(name)
        configFiles.value = configFiles.value.filter(file => file !== name)
        if (selectedConfigName.value === name) selectedConfigName.value = ''
        systemMessage.success(`已删除工作区: ${name}`)
      } catch (error) {
        systemMessage.fromError(error, '删除工作区失败')
      } finally {
        busy.value = false
      }
    }

    onMounted(() => {
      loadConfigFiles()
      openWorkspace(startup)
    })

    return {
      workspaceSuffix,
      defaultWorkspace,
      busy,
      configName,
      selectedConfigName,
      currentLoadedName,
      configFiles,
      configSummary,
      viewLabel,
      sceneSummary,
      selectedTheme,
      accentPresets: ACCENT_PRESETS,
      selectedAccent,
      activeAccentLabel,
      chooseAccent,
      displayCount,
      telemetryTopics,
      flightIndicators,
      flightTopics,
      flightTopicOptions,
      flightVoiceEnabled,
      flightVoiceSupported,
      setFlightTopic,
      loadTopics,
      saveConfig,
      loadWorkspaceByName,
      deleteWorkspaceByName
    }
  }
}
</script>

<style scoped>
.settings-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 2px 0;
}

.settings-section {
  border: 1px solid var(--border-muted);
  background: var(--surface-card);
  border-radius: 12px;
  padding: 11px 12px;
  display: grid;
  gap: 9px;
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-heading h4 {
  margin: 0;
  font-size: 12px;
  font-weight: 650;
  color: var(--text-primary);
}

.heading-badge {
  color: var(--text-muted);
  font-size: 10px;
  font-family: var(--font-mono);
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--neutral-05);
  border: 1px solid var(--border-muted);
}

/* Workspace List */
.workspace-list {
  display: grid;
  gap: 4px;
  max-height: 150px;
  overflow-y: auto;
}

.workspace-item {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 9px;
  border-radius: 8px;
  background: var(--surface-field);
  border: 1px solid var(--border-muted);
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.workspace-item:hover {
  border-color: var(--border-strong);
  background: var(--bg-hover);
}

.workspace-item.active {
  border-color: var(--accent-strong-30);
  background: color-mix(in srgb, var(--accent-soft) 60%, transparent);
}

.ws-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--neutral-20);
  flex: 0 0 auto;
}

.ws-dot.on {
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.ws-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text-primary);
}

.ws-tag {
  font-size: 10px;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 1px 6px;
  border-radius: 999px;
}

.ws-lock {
  color: var(--text-muted);
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
}

.ws-del-btn {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.ws-del-btn:hover:not(:disabled) {
  background: var(--danger-soft);
  color: var(--danger);
}

.workspace-empty {
  text-align: center;
  padding: 14px;
  font-size: 11.5px;
  color: var(--text-muted);
}

.save-row {
  display: flex;
  gap: 6px;
}

/* Theme Cards */
.theme-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.theme-card {
  display: grid;
  gap: 6px;
  padding: 7px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface-field);
  color: var(--text-secondary);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;
}

.theme-card:hover {
  border-color: var(--border-strong);
}

.theme-card.active {
  border-color: var(--accent);
  color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.preview-mini {
  height: 36px;
  border-radius: 6px;
  padding: 4px;
  display: grid;
  grid-template-columns: 7px 1fr 16px;
  gap: 3px;
}

.preview-mini.dark {
  background: #0b0f17;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.preview-mini.dark .pm-rail,
.preview-mini.dark .pm-side {
  background: #1a2234;
  border-radius: 2px;
}

.preview-mini.dark .pm-body {
  background: #111827;
  border-radius: 2px;
}

.preview-mini.light {
  background: #dfe6ef;
  border: 1px solid rgba(15, 23, 42, 0.1);
}

.preview-mini.light .pm-rail,
.preview-mini.light .pm-side {
  background: #ffffff;
  border-radius: 2px;
}

.preview-mini.light .pm-body {
  background: #edf2f7;
  border-radius: 2px;
}

.accent-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sub-label {
  font-size: 11.5px;
  color: var(--text-secondary);
}

.accent-swatches {
  display: flex;
  align-items: center;
  gap: 9px;
}

.accent-swatch {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid transparent;
  background: var(--swatch);
  cursor: pointer;
  padding: 0;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

.accent-swatch:hover { transform: scale(1.12); }
.accent-swatch.active {
  box-shadow: 0 0 0 2px var(--bg-elevated), 0 0 0 4px var(--swatch);
}

.accent-name {
  font-size: 11px;
  color: var(--text-muted);
  min-width: 28px;
  text-align: right;
}

/* Telemetry rows */
.field-row {
  display: grid;
  gap: 4px;
}

.field-row label {
  font-size: 11px;
  color: var(--text-muted);
}

.field-row--inline {
  grid-template-columns: 1fr auto;
  align-items: center;
}

.switch-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
}

.muted-note {
  font-size: 11px;
  color: var(--text-muted);
}

/* Symmetric 2x3 Summary Grid */
.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.summary-item {
  display: grid;
  gap: 2px;
  padding: 8px 9px;
  background: var(--surface-field);
  border: 1px solid var(--border-muted);
  border-radius: 8px;
  min-width: 0;
}

.summary-label {
  color: var(--text-muted);
  font-size: 10px;
}

.summary-value {
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
