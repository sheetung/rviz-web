<template>
  <svg
    class="wb-icon"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    stroke-width="1.65"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <!-- Layers (3D stacked planes) -->
    <template v-if="name === 'layers'">
      <path d="M10 3.2 17 6.8 10 10.4 3 6.8 10 3.2Z" />
      <path d="M3 10.3 10 13.9 17 10.3" />
      <path d="M3 13.7 10 17.2 17 13.7" />
    </template>

    <!-- Attitude / Target Console (aviation reticle) -->
    <template v-else-if="name === 'attitude'">
      <circle cx="10" cy="10" r="6.2" />
      <circle cx="10" cy="10" r="1.4" fill="currentColor" stroke="none" />
      <path d="M10 1.8v2.7M10 15.5v2.7M1.8 10h2.7M15.5 10h2.7" />
    </template>

    <!-- Oscilloscope Waveform -->
    <template v-else-if="name === 'waveform'">
      <path d="M2.2 10.5h3l1.9-5.2 3.1 9.6 2.5-6.6 1.6 2.2h3.5" />
    </template>

    <!-- RTSP Stream Frame -->
    <template v-else-if="name === 'stream'">
      <rect x="2.4" y="4.2" width="15.2" height="11.6" rx="2.8" />
      <path d="M8.4 7.7 13.2 10l-4.8 2.3V7.7Z" fill="currentColor" stroke="none" />
    </template>

    <!-- Workspace / Settings sliders -->
    <template v-else-if="name === 'workspace'">
      <path d="M3.2 5.6h13.6M3.2 10h13.6M3.2 14.4h13.6" />
      <circle cx="7" cy="5.6" r="1.8" fill="var(--bg-panel, #101622)" />
      <circle cx="13" cy="10" r="1.8" fill="var(--bg-panel, #101622)" />
      <circle cx="8.2" cy="14.4" r="1.8" fill="var(--bg-panel, #101622)" />
    </template>

    <!-- Command Palette / Search -->
    <template v-else-if="name === 'command'">
      <circle cx="9.2" cy="9.2" r="5.3" />
      <path d="m13.2 13.2 3.6 3.6" />
    </template>

    <!-- Zen / Fullscreen corners -->
    <template v-else-if="name === 'zen'">
      <path d="M3.2 7.2V4.5a1.3 1.3 0 0 1 1.3-1.3h2.7M12.8 3.2h2.7a1.3 1.3 0 0 1 1.3 1.3v2.7M16.8 12.8v2.7a1.3 1.3 0 0 1-1.3 1.3h-2.7M7.2 16.8H4.5a1.3 1.3 0 0 1-1.3-1.3v-2.7" />
    </template>

    <!-- Sun -->
    <template v-else-if="name === 'sun'">
      <circle cx="10" cy="10" r="3.4" />
      <path d="M10 2.4v1.7M10 15.9v1.7M2.4 10h1.7M15.9 10h1.7M4.6 4.6l1.2 1.2M14.2 14.2l1.2 1.2M15.4 4.6l-1.2 1.2M5.8 14.2l-1.2 1.2" />
    </template>

    <!-- Moon -->
    <template v-else-if="name === 'moon'">
      <path d="M15.8 11.8A6.2 6.2 0 1 1 8.2 4.2a4.9 4.9 0 0 0 7.6 7.6Z" />
    </template>

    <!-- Sidebar Collapse / Expand -->
    <template v-else-if="name === 'panel-collapse'">
      <rect x="2.5" y="3.4" width="15" height="13.2" rx="2.6" />
      <path d="M12.2 3.4v13.2" />
      <path d="m7.2 7.8 2.2 2.2-2.2 2.2" />
    </template>
    <template v-else-if="name === 'panel-expand'">
      <rect x="2.5" y="3.4" width="15" height="13.2" rx="2.6" />
      <path d="M12.2 3.4v13.2" />
      <path d="m9.4 7.8-2.2 2.2 2.2 2.2" />
    </template>

    <!-- Orbit Camera (3D globe ring) -->
    <template v-else-if="name === 'orbit'">
      <circle cx="10" cy="10" r="5.6" />
      <ellipse cx="10" cy="10" rx="8.1" ry="2.9" transform="rotate(-24 10 10)" />
    </template>

    <!-- 2D Goal Waypoint Target -->
    <template v-else-if="name === 'goal-target'">
      <circle cx="10" cy="10.8" r="5.2" />
      <circle cx="10" cy="10.8" r="1.4" fill="currentColor" stroke="none" />
      <path d="M10 10.8 15.8 5" />
      <path d="M12.5 4.8h3.5v3.5" />
    </template>

    <!-- 2D Initial Pose Pin -->
    <template v-else-if="name === 'pose-pin'">
      <path d="M10 16.9s5.1-4.3 5.1-8.5a5.1 5.1 0 1 0-10.2 0c0 4.2 5.1 8.5 5.1 8.5Z" />
      <circle cx="10" cy="8.4" r="1.8" />
    </template>

    <!-- Refresh Point Cloud -->
    <template v-else-if="name === 'refresh'">
      <path d="M16.2 9.4A6.2 6.2 0 1 1 14.4 5.2" />
      <path d="M16.6 3.4v3.4h-3.4" />
    </template>

    <!-- Ground Grid (clean 3x3 cells) -->
    <template v-else-if="name === 'grid'">
      <rect x="3.2" y="3.2" width="13.6" height="13.6" rx="2.2" />
      <path d="M3.2 7.8h13.6M3.2 12.2h13.6M7.8 3.2v13.6M12.2 3.2v13.6" />
    </template>

    <!-- 3D Coordinate Axes (X/Y/Z triad) -->
    <template v-else-if="name === 'axes'">
      <path d="M10 10V3.2M10 10l5.8 3.5M10 10l-5.8 3.5" />
      <circle cx="10" cy="3.2" r="1.15" fill="var(--axis-z, #60a5fa)" stroke="none" />
      <circle cx="15.8" cy="13.5" r="1.15" fill="var(--axis-x, #f87171)" stroke="none" />
      <circle cx="4.2" cy="13.5" r="1.15" fill="var(--axis-y, #34d399)" stroke="none" />
    </template>

    <!-- Camera View Frustum -->
    <template v-else-if="name === 'camera-view'">
      <path d="M2.6 10s2.8-4.8 7.4-4.8 7.4 4.8 7.4 4.8-2.8 4.8-7.4 4.8S2.6 10 2.6 10Z" />
      <circle cx="10" cy="10" r="2.2" />
    </template>

    <!-- Reset Camera Home -->
    <template v-else-if="name === 'reset-home'">
      <path d="M4.2 9.4A6.1 6.1 0 1 1 6 14.3" />
      <path d="M3.6 6v3.6h3.6" />
      <circle cx="10" cy="10" r="1.5" fill="currentColor" stroke="none" />
    </template>

    <!-- Screenshot Camera -->
    <template v-else-if="name === 'screenshot'">
      <path d="M3.2 7.2a1.8 1.8 0 0 1 1.8-1.8h1.5l1.1-1.6h4.8l1.1 1.6H15a1.8 1.8 0 0 1 1.8 1.8v7a1.8 1.8 0 0 1-1.8 1.8H5a1.8 1.8 0 0 1-1.8-1.8v-7Z" />
      <circle cx="10" cy="10.6" r="2.6" />
    </template>

    <!-- Stop Recording -->
    <template v-else-if="name === 'stop-rec'">
      <rect x="6.4" y="6.4" width="7.2" height="7.2" rx="1.6" fill="currentColor" stroke="none" />
    </template>
  </svg>
</template>

<script setup>
defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 18 }
})
</script>

<style scoped>
.wb-icon {
  display: block;
  flex: 0 0 auto;
}
</style>
