<template>
  <div class="settings-panel">
    <section class="settings-section">
      <div class="section-heading">
        <h4>工作区</h4>
        <span>{{ workspaceSuffix }}</span>
      </div>

      <div class="field-row">
        <label for="workspace-name">保存为</label>
        <div class="inline-actions">
          <el-input
            id="workspace-name"
            v-model="configName"
            class="config-select"
            placeholder="例如 flight-01"
            size="small"
            :disabled="busy"
            @keyup.enter="saveConfig"
          />
          <el-button size="small" type="primary" :disabled="busy || !configName.trim()" @click="saveConfig">保存</el-button>
        </div>
      </div>

      <div class="field-row">
        <label>读取工作区</label>
        <div class="inline-actions">
          <el-select v-model="selectedConfigName" placeholder="选择工作区" size="small" class="config-select" :disabled="busy">
            <el-option v-for="file in configFiles" :key="file" :label="file" :value="file" />
          </el-select>
          <el-button size="small" :disabled="busy || !selectedConfigName" @click="loadSelectedConfig">读取</el-button>
          <el-button
            size="small"
            type="danger"
            text
            :disabled="busy || !selectedConfigName || selectedConfigName === defaultWorkspace"
            :title="selectedConfigName === defaultWorkspace ? '启动工作区不可删除' : ''"
            @click="deleteSelectedConfig"
          >删除</el-button>
        </div>
      </div>
    </section>

    <section class="settings-section">
      <div class="section-heading">
        <h4>外观</h4>
        <span>随工作区保存</span>
      </div>
      <div class="field-row">
        <label>主题</label>
        <el-select v-model="selectedTheme" size="small">
          <el-option label="深色" value="dark" />
          <el-option label="浅色" value="light" />
        </el-select>
      </div>
      <div class="field-row">
        <label>强调色</label>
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
      </div>
    </section>

    <section class="settings-section">
      <div class="section-heading">
        <h4>当前工作区</h4>
        <span>预览</span>
      </div>
      <div class="summary-grid">
        <div class="summary-item">
          <span class="summary-label">Fixed Frame</span>
          <span class="summary-value">{{ configSummary.fixedFrame }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">Odom</span>
          <span class="summary-value">{{ configSummary.odomTopic || '-' }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">PointCloud</span>
          <span class="summary-value">{{ configSummary.pointCloudTopic || '-' }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">Display</span>
          <span class="summary-value">{{ displayCount }} 项</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">Grid / Axes</span>
          <span class="summary-value">{{ sceneSummary }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">View</span>
          <span class="summary-value">{{ configSummary.viewPreset }}</span>
        </div>
        <div class="summary-item summary-item--wide">
          <span class="summary-label">Layout</span>
          <span class="summary-value">{{ layoutSummary }}</span>
        </div>
        <div class="summary-item">
          <span class="summary-label">Theme</span>
          <span class="summary-value">{{ selectedTheme === 'light' ? '浅色' : '深色' }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { useConfigStatusStore } from '../../composables/useConfigStatusStore'
import { configApi } from '../../services/api'
import { systemMessage } from '../../composables/useSystemMessage'
import {
  defaultWorkspace, forgetConfig, normalizeConfigName, rememberConfig, workspaceStem, workspaceSuffix
} from '../../utils/startupConfig'
import { ACCENT_PRESETS, applyAccent, getSavedAccent } from '../../utils/accentTheme.js'

export default {
  name: 'SettingsPanel',
  props: {
    settingsSnapshot: {
      type: Object,
      default: () => ({})
    },
    displaySnapshot: {
      type: Array,
      default: () => []
    }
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
    const startup = inject('startupWorkspace')
    const configName = ref('')
    const selectedConfigName = ref('')
    const configFiles = ref([])
    const busy = ref(false)

    const configSummary = computed(() => ({
      fixedFrame: props.settingsSnapshot.fixedFrame || 'map',
      odomTopic: props.settingsSnapshot.position?.odomTopic || '',
      pointCloudTopic: props.displaySnapshot
        .filter(d => d.visible && d.messageType.endsWith('/PointCloud2'))
        .map(d => d.name).join(', '),
      viewPreset: props.settingsSnapshot.scene?.viewPreset || 'iso'
    }))

    const sceneSummary = computed(() => {
      const scene = props.settingsSnapshot.scene || {}
      const grid = scene.showGrid !== false ? '网格开' : '网格关'
      const axes = scene.showAxes !== false ? '坐标轴开' : '坐标轴关'
      return `${grid} / ${axes}`
    })

    const layoutSummary = computed(() => {
      const sceneWidth = props.settingsSnapshot.layout?.sceneWidth || 68
      const panelCount = Object.keys(props.settingsSnapshot.layout?.panelHeights || {}).length
      const collapsedCount = Object.values(props.settingsSnapshot.layout?.collapsedPanels || {})
        .filter(Boolean).length
      return `点云 ${Math.round(sceneWidth)}% / 高度 ${panelCount || 5} 项 / 折叠 ${collapsedCount} 项`
    })

    const selectedTheme = computed({
      get: () => props.settingsSnapshot.appearance?.theme === 'light' ? 'light' : 'dark',
      set: (theme) => {
        emit('settings-update', { type: 'appearance', theme })
        applyAccent(selectedAccent.value, theme)
      }
    })
    const selectedAccent = ref(getSavedAccent())
    const chooseAccent = (id) => {
      selectedAccent.value = applyAccent(id, selectedTheme.value)
    }

    const displayCount = computed(() => props.displaySnapshot.length)

    const buildConfig = () => ({
      ...props.settingsSnapshot,
      displays: props.displaySnapshot
    })

    watch(
      () => [props.settingsSnapshot, props.displaySnapshot],
      () => configStatusStore.updateCurrentConfig(buildConfig()),
      { deep: true, immediate: true }
    )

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
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error('配置主体必须是对象')
      }
      if (typeof config.fixedFrame !== 'string' || !config.fixedFrame.trim()) {
        throw new Error('Fixed Frame 不能为空')
      }
      if (!Array.isArray(config.displays)) {
        throw new Error('Displays 必须是数组')
      }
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
        // Freeze this snapshot; edits made while the request runs must stay dirty.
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

    const openWorkspace = async (initial = null) => {
      if (busy.value) return
      busy.value = true
      try {
        if (initial?.error) throw initial.error
        const data = initial?.data ?? await configApi.getConfig(selectedConfigName.value)
        const config = validateConfig(data.config)
        applyConfig(config)
        selectedConfigName.value = data.name
        configName.value = workspaceStem(data.name)
        await nextTick()
        configStatusStore.markLoaded(data.name, buildConfig(), data.modified_at)
        if (!initial) {
          rememberConfig(data.name)
          systemMessage.success(`工作区已读取: ${data.name}`)
        }
      } catch (error) {
        systemMessage.fromError(error, '读取工作区失败')
      } finally {
        busy.value = false
      }
    }

    const deleteSelectedConfig = async () => {
      const name = selectedConfigName.value
      if (busy.value || !name || name === defaultWorkspace) return
      busy.value = true
      try {
        await configApi.deleteConfig(name)
        forgetConfig(name)
        configStatusStore.markDeleted(name)
        configFiles.value = configFiles.value.filter(file => file !== name)
        selectedConfigName.value = ''
        systemMessage.success(`工作区已删除: ${name}`)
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
      configFiles,
      configSummary,
      sceneSummary,
      layoutSummary,
      selectedTheme,
      accentPresets: ACCENT_PRESETS,
      selectedAccent,
      chooseAccent,
      displayCount,
      saveConfig,
      loadSelectedConfig: () => openWorkspace(),
      deleteSelectedConfig
    }
  }
}
</script>

<style scoped>
.settings-panel {
  height: 100%;
  overflow-y: auto;
  padding: 2px 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.settings-section {
  border: 1px solid var(--border-muted);
  background: var(--bg-elevated);
  border-radius: 10px;
  padding: 12px;
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.section-heading h4 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
}

.section-heading span {
  color: var(--text-muted);
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--neutral-05);
  border: 1px solid var(--border-muted);
}

.field-row {
  display: grid;
  gap: 6px;
  margin-bottom: 10px;
}

.field-row:last-child {
  margin-bottom: 0;
}

.field-row label {
  color: var(--text-secondary);
  font-size: 11.5px;
}

.inline-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.accent-swatches {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 0;
}

.accent-swatch {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 2px solid transparent;
  background: var(--swatch);
  cursor: pointer;
  padding: 0;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

.accent-swatch:hover {
  transform: scale(1.1);
}

.accent-swatch.active {
  box-shadow: 0 0 0 2px var(--bg-panel), 0 0 0 4px var(--swatch);
}

.config-select {
  flex: 1;
  min-width: 140px;
}

.summary-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
}

@container sidebar (min-width: 420px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .summary-item--wide {
    grid-column: 1 / -1;
  }
}

.summary-item {
  display: grid;
  gap: 3px;
  padding: 8px 10px;
  background: var(--bg-input);
  border: 1px solid var(--border-muted);
  border-radius: 8px;
  min-width: 0;
}

.summary-label {
  color: var(--text-muted);
  font-size: 10.5px;
}

.summary-value {
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:deep(.el-select .el-input__wrapper),
:deep(.el-input__wrapper) {
  background-color: var(--bg-input) !important;
  border-color: var(--border) !important;
}

:deep(.el-input__inner) {
  color: var(--text-primary) !important;
}

:deep(.el-button) {
  border-color: var(--border) !important;
}
</style>
