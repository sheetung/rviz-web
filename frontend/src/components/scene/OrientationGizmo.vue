<template>
  <div class="orientation-gizmo" role="group" aria-label="3D 视角罗盘">
    <svg viewBox="-46 -46 92 92" class="gizmo-svg" @click="onBgClick">
      <circle cx="0" cy="0" r="41" class="gizmo-ring" />
      <g v-for="item in projected" :key="item.id">
        <line
          v-if="item.positive"
          x1="0"
          y1="0"
          :x2="item.x"
          :y2="item.y"
          :stroke="item.color"
          stroke-width="2"
          stroke-linecap="round"
          :opacity="0.45 + 0.55 * item.depth"
        />
        <g
          class="gizmo-node"
          :transform="`translate(${item.x.toFixed(1)}, ${item.y.toFixed(1)})`"
          :style="{ opacity: item.positive ? 0.5 + 0.5 * item.depth : 0.28 + 0.42 * item.depth }"
          @click.stop="emit('select-axis', item.id)"
        >
          <circle
            :r="item.positive ? 9 : 4.5"
            :fill="item.color"
            class="gizmo-orb"
          />
          <text
            v-if="item.positive"
            y="3.5"
            text-anchor="middle"
            class="gizmo-label"
          >{{ item.label }}</text>
        </g>
      </g>
    </svg>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'

const props = defineProps({
  getQuaternion: { type: Function, required: true }
})
const emit = defineEmits(['select-axis'])

const quat = ref([0, 0, 0, 1])
let timer = null

const AXES = [
  { id: '+x', label: 'X', vec: [1, 0, 0], color: '#f87171', positive: true },
  { id: '-x', label: '', vec: [-1, 0, 0], color: '#f87171', positive: false },
  { id: '+y', label: 'Y', vec: [0, 1, 0], color: '#34d399', positive: true },
  { id: '-y', label: '', vec: [0, -1, 0], color: '#34d399', positive: false },
  { id: '+z', label: 'Z', vec: [0, 0, 1], color: '#60a5fa', positive: true },
  { id: '-z', label: '', vec: [0, 0, -1], color: '#60a5fa', positive: false }
]

// Rotate vector v by conjugate(cameraQuat) to project world axes into screen space.
const rotateByInverseQuat = (v, q) => {
  const qx = -q[0], qy = -q[1], qz = -q[2], qw = q[3]
  const ix = qw * v[0] + qy * v[2] - qz * v[1]
  const iy = qw * v[1] + qz * v[0] - qx * v[2]
  const iz = qw * v[2] + qx * v[1] - qy * v[0]
  const iw = -qx * v[0] - qy * v[1] - qz * v[2]
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx
  ]
}

const projected = computed(() => {
  const r = 28
  return AXES.map(axis => {
    const [rx, ry, rz] = rotateByInverseQuat(axis.vec, quat.value)
    return {
      ...axis,
      x: rx * r,
      y: -ry * r,
      z: rz,
      depth: (rz + 1) * 0.5
    }
  }).sort((a, b) => a.z - b.z)
})

const onBgClick = () => emit('select-axis', 'iso')

onMounted(() => {
  const sync = () => {
    const next = props.getQuaternion?.()
    if (next && (
      Math.abs(next[0] - quat.value[0]) > 1e-3 ||
      Math.abs(next[1] - quat.value[1]) > 1e-3 ||
      Math.abs(next[2] - quat.value[2]) > 1e-3 ||
      Math.abs(next[3] - quat.value[3]) > 1e-3
    )) {
      quat.value = next
    }
  }
  sync()
  timer = setInterval(sync, 33)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<style scoped>
.orientation-gizmo {
  position: absolute;
  top: 64px;
  right: var(--hud-right, 376px);
  width: 86px;
  height: 86px;
  z-index: 38;
  pointer-events: auto;
  user-select: none;
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.gizmo-svg {
  width: 100%;
  height: 100%;
  cursor: pointer;
  filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.28));
}

.gizmo-ring {
  fill: var(--surface-glass);
  stroke: var(--border-strong);
  stroke-width: 1;
}

.gizmo-node {
  cursor: pointer;
}

.gizmo-orb {
  stroke: rgba(0, 0, 0, 0.25);
  stroke-width: 0.8;
  transition: transform 0.14s ease;
}

.gizmo-node:hover .gizmo-orb {
  filter: brightness(1.18);
}

.gizmo-label {
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 700;
  fill: #0b0f17;
  pointer-events: none;
}

@media (max-width: 900px) {
  .orientation-gizmo {
    display: none;
  }
}
</style>
