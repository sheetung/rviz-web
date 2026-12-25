<template>
  <section
    class="workbench-panel"
    :class="[panelClass, { 'is-collapsed': isCollapsed, 'is-collapsible': collapsible }]"
  >
    <header
      v-if="!hideHeader"
      class="workbench-panel-header"
      :class="{ clickable: collapsible }"
      @click="onHeaderClick"
    >
      <h5>{{ title }}</h5>
      <button
        v-if="collapsible"
        type="button"
        class="collapse-btn"
        :title="isCollapsed ? '展开' : '折叠'"
        :aria-expanded="(!isCollapsed).toString()"
        @click.stop="toggleCollapsed"
      >
        <el-icon :size="12">
          <ArrowRight v-if="isCollapsed" />
          <ArrowDown v-else />
        </el-icon>
      </button>
    </header>

    <div v-show="!isCollapsed" class="workbench-panel-content">
      <slot />
    </div>
  </section>
</template>

<script>
import { computed } from 'vue'
import { ArrowDown, ArrowRight } from '@element-plus/icons-vue'

export default {
  name: 'WorkbenchPanel',
  components: {
    ArrowDown,
    ArrowRight
  },
  props: {
    id: {
      type: String,
      required: true
    },
    title: {
      type: String,
      required: true
    },
    panelClass: {
      type: [String, Array, Object],
      default: ''
    },
    collapsible: {
      type: Boolean,
      default: false
    },
    collapsed: {
      type: Boolean,
      default: undefined
    },
    defaultCollapsed: {
      type: Boolean,
      default: false
    },
    hideHeader: {
      type: Boolean,
      default: false
    }
  },
  emits: ['update:collapsed', 'collapse-change'],
  data() {
    return {
      localCollapsed: this.defaultCollapsed
    }
  },
  setup(props) {
    const isControlled = computed(() => typeof props.collapsed === 'boolean')

    return { isControlled }
  },
  computed: {
    isCollapsed() {
      if (this.isControlled) return this.collapsed
      return this.localCollapsed
    }
  },
  methods: {
    toggleCollapsed() {
      if (!this.collapsible) return
      const next = !this.isCollapsed
      if (!this.isControlled) {
        this.localCollapsed = next
      }
      this.$emit('update:collapsed', next)
      this.$emit('collapse-change', { id: this.id, collapsed: next })
    },
    onHeaderClick() {
      if (this.collapsible) {
        this.toggleCollapsed()
      }
    }
  }
}
</script>

<style scoped>
.workbench-panel {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg-panel);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  transition: border-color 0.2s ease;
  position: relative;
}

.workbench-panel:hover {
  border-color: var(--border-strong);
}

.workbench-panel.is-collapsed {
  flex: 0 0 auto !important;
  height: auto !important;
  min-height: 0 !important;
}

.workbench-panel-header {
  height: var(--panel-header-h);
  flex: 0 0 var(--panel-header-h);
  background: var(--bg-header);
  border-bottom: 1px solid var(--border-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0 12px;
  user-select: none;
}

.workbench-panel-header.clickable:hover h5 {
  color: var(--accent);
}

.workbench-panel-header h5 {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--text-secondary);
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.15s ease;
}

.collapse-btn {
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.collapse-btn:hover {
  color: var(--accent);
  background: var(--bg-hover);
}

.workbench-panel-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 10px 12px;
}
</style>
