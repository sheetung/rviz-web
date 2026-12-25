<template>
  <section
    ref="overlayRef"
    class="rtsp-video-overlay"
    :class="{ 'is-ready': isReady, 'is-reconnecting': reconnecting }"
    :style="overlayStyle"
    tabindex="0"
    role="group"
    aria-label="RTSP 视频窗口"
    @pointerdown.stop
    @mousedown.stop
    @click.stop
  >
    <div class="video-content" @pointerdown="startDrag">
      <img
        v-if="frameUrl"
        :src="frameUrl"
        alt="RTSP 相机实时视频"
        draggable="false"
        @load="onFrameLoaded"
        @error="onFrameError"
      />
      <div v-else class="video-loading">{{ reconnecting ? '正在重新连接视频流…' : '正在读取视频流' }}</div>
    </div>

    <div class="video-topbar" @pointerdown="startDrag">
      <div class="video-live-badge" :class="{ online: isReady, retrying: reconnecting }">
        <span class="live-dot" aria-hidden="true"></span>
        <span>{{ reconnecting ? '重连中' : isReady ? 'RTSP 实时' : '连接中' }}</span>
      </div>
      <div class="video-topbar-actions">
        <button
          type="button"
          class="overlay-control"
          title="重新连接"
          aria-label="重新连接"
          @pointerdown.stop
          @click.stop="$emit('reconnect')"
        >
          <el-icon :size="13"><Refresh /></el-icon>
        </button>
        <button
          type="button"
          class="overlay-control"
          title="视频设置"
          aria-label="视频设置"
          @pointerdown.stop
          @click.stop="$emit('edit')"
        >
          <el-icon :size="13"><Setting /></el-icon>
        </button>
        <button
          type="button"
          class="overlay-control close-control"
          title="关闭视频"
          aria-label="关闭视频"
          @pointerdown.stop
          @click.stop="$emit('close')"
        >
          <el-icon :size="13"><Close /></el-icon>
        </button>
      </div>
    </div>

    <button
      type="button"
      class="overlay-control resize-control"
      title="拖动左上角调整视频大小"
      aria-label="调整视频大小"
      @pointerdown.stop="startResize"
    >
      <el-icon :size="12"><FullScreen /></el-icon>
    </button>
  </section>
</template>

<script>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Close, FullScreen, Refresh, Setting } from '@element-plus/icons-vue'
import { createJpegFrameParser } from '../../utils/jpegFrameParser'
import { streamRetryDelay } from '../../utils/rtspRetry'
import { resizeFromTopLeft } from '../../utils/videoOverlayLayout'

const DEFAULT_WIDTH = 360
const DEFAULT_HEIGHT = 240
const MIN_WIDTH = 240
const MIN_HEIGHT = 160
const EDGE_GAP = 14
const FRAME_STALL_TIMEOUT_MS = 12000

export default {
  name: 'RtspVideoOverlay',
  components: { Close, FullScreen, Refresh, Setting },
  props: {
    streamUrl: {
      type: String,
      required: true
    },
    layoutConfig: {
      type: Object,
      default: () => ({})
    }
  },
  emits: ['close', 'edit', 'reconnect', 'ready', 'reconnecting', 'stream-error', 'layout-change'],
  setup(props, { emit, expose }) {
    const overlayRef = ref(null)
    const frameUrl = ref('')
    const x = ref(0)
    const y = ref(0)
    const width = ref(DEFAULT_WIDTH)
    const height = ref(DEFAULT_HEIGHT)
    const aspectRatio = ref(DEFAULT_WIDTH / DEFAULT_HEIGHT)
    const isReady = ref(false)
    const reconnecting = ref(false)
    let interaction = null
    let parentResizeObserver = null
    let streamController = null
    let streamToken = 0
    let stallTimer = null
    let retryTimer = null
    let restartAttempts = 0
    let lastFrameAt = 0
    let consecutiveDecodeErrors = 0
    let streamErrorReported = false
    let naturalRatioApplied = false
    let usesDefaultPosition = false

    const overlayStyle = computed(() => ({
      left: `${x.value}px`,
      top: `${y.value}px`,
      width: `${width.value}px`,
      height: `${height.value}px`
    }))

    const parentBounds = () => {
      const parent = overlayRef.value?.parentElement
      return {
        width: parent?.clientWidth || window.innerWidth,
        height: parent?.clientHeight || window.innerHeight
      }
    }

    const clampLayout = () => {
      const bounds = parentBounds()
      const minWidth = Math.min(MIN_WIDTH, bounds.width)
      const minHeight = Math.min(MIN_HEIGHT, bounds.height)
      width.value = Math.max(minWidth, Math.min(width.value, bounds.width))
      height.value = Math.max(minHeight, Math.min(height.value, bounds.height))
      x.value = Math.max(0, Math.min(x.value, bounds.width - width.value))
      y.value = Math.max(0, Math.min(y.value, bounds.height - height.value))
    }

    const placeAtBottomRight = () => {
      const bounds = parentBounds()
      width.value = Math.min(DEFAULT_WIDTH, Math.max(MIN_WIDTH, bounds.width - EDGE_GAP * 2))
      height.value = Math.min(DEFAULT_HEIGHT, Math.max(MIN_HEIGHT, bounds.height - EDGE_GAP * 2))
      x.value = bounds.width - width.value - EDGE_GAP
      y.value = bounds.height - height.value - EDGE_GAP
      clampLayout()
    }

    const getLayout = () => ({
      x: Math.round(x.value),
      y: Math.round(y.value),
      width: Math.round(width.value),
      height: Math.round(height.value)
    })

    const applyConfiguredLayout = (layout = {}) => {
      const configuredWidth = Number(layout.width)
      const configuredHeight = Number(layout.height)
      const configuredX = Number(layout.x)
      const configuredY = Number(layout.y)
      width.value = Number.isFinite(configuredWidth) ? configuredWidth : DEFAULT_WIDTH
      height.value = Number.isFinite(configuredHeight) ? configuredHeight : DEFAULT_HEIGHT
      if (width.value > 0 && height.value > 0) aspectRatio.value = width.value / height.value

      const hasConfiguredPosition = layout.x !== null && layout.x !== undefined
        && Number.isFinite(configuredX)
        && layout.y !== null && layout.y !== undefined
        && Number.isFinite(configuredY)
      usesDefaultPosition = !hasConfiguredPosition

      if (hasConfiguredPosition) {
        x.value = configuredX
        y.value = configuredY
        clampLayout()
      } else {
        placeAtBottomRight()
      }
    }

    const stopInteraction = () => {
      const layoutChanged = Boolean(interaction)
      interaction = null
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', stopInteraction)
      window.removeEventListener('pointercancel', stopInteraction)
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      if (layoutChanged) emit('layout-change', getLayout())
    }

    const beginInteraction = (event, type) => {
      if (event.button !== 0) return
      event.preventDefault()
      interaction = {
        type,
        pointerX: event.clientX,
        pointerY: event.clientY,
        x: x.value,
        y: y.value,
        width: width.value,
        height: height.value,
        aspectRatio: aspectRatio.value
      }
      window.addEventListener('pointermove', handlePointerMove)
      window.addEventListener('pointerup', stopInteraction)
      window.addEventListener('pointercancel', stopInteraction)
      document.body.style.userSelect = 'none'
      document.body.style.cursor = type === 'drag' ? 'grabbing' : 'nwse-resize'
    }

    const startDrag = (event) => {
      if (event.target.closest('.overlay-control')) return
      beginInteraction(event, 'drag')
    }

    const startResize = (event) => {
      beginInteraction(event, 'resize')
    }

    function handlePointerMove(event) {
      if (!interaction) return
      event.preventDefault()
      const deltaX = event.clientX - interaction.pointerX
      const deltaY = event.clientY - interaction.pointerY

      if (interaction.type === 'drag') {
        x.value = interaction.x + deltaX
        y.value = interaction.y + deltaY
        clampLayout()
        return
      }

      const resized = resizeFromTopLeft({
        ...interaction,
        deltaX,
        deltaY,
        minWidth: MIN_WIDTH,
        minHeight: MIN_HEIGHT
      })
      x.value = resized.x
      y.value = resized.y
      width.value = resized.width
      height.value = resized.height
      clampLayout()
    }

    const revokeFrameUrl = (url) => {
      if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url)
      }
    }

    const clearFrame = () => {
      const previousUrl = frameUrl.value
      frameUrl.value = ''
      revokeFrameUrl(previousUrl)
    }

    const publishFrame = (frame) => {
      const nextUrl = URL.createObjectURL(new Blob([frame], { type: 'image/jpeg' }))
      const previousUrl = frameUrl.value
      frameUrl.value = nextUrl
      if (previousUrl) window.setTimeout(() => revokeFrameUrl(previousUrl), 0)
    }

    const reportStreamError = (error) => {
      if (streamErrorReported) return
      streamErrorReported = true
      isReady.value = false
      console.error('RTSP MJPEG stream stopped:', error)
      emit('stream-error')
    }

    const stopCurrentStream = () => {
      streamToken += 1
      streamController?.abort()
      streamController = null
      if (stallTimer) {
        window.clearInterval(stallTimer)
        stallTimer = null
      }
      clearFrame()
      consecutiveDecodeErrors = 0
    }

    const cancelRetry = () => {
      if (retryTimer) {
        window.clearTimeout(retryTimer)
        retryTimer = null
      }
    }

    const markReconnecting = () => {
      isReady.value = false
      reconnecting.value = true
      emit('reconnecting')
    }

    const scheduleStreamRestart = (error, status) => {
      if (streamErrorReported || retryTimer) return
      stopCurrentStream()
      const delay = streamRetryDelay(restartAttempts, status)
      if (delay === null) {
        reportStreamError(error)
        return
      }
      markReconnecting()
      restartAttempts += 1
      retryTimer = window.setTimeout(() => {
        retryTimer = null
        runStream()
      }, delay)
    }

    const runStream = async () => {
      const token = streamToken
      const controller = new AbortController()
      streamController = controller
      lastFrameAt = Date.now()

      const parser = createJpegFrameParser(publishFrame)
      stallTimer = window.setInterval(() => {
        if (token !== streamToken) return
        if (Date.now() - lastFrameAt > FRAME_STALL_TIMEOUT_MS) {
          scheduleStreamRestart(new Error('等待新视频帧超时'))
        }
      }, 1000)

      let reader
      try {
        const response = await fetch(props.streamUrl, {
          signal: controller.signal,
          cache: 'no-store',
          credentials: 'same-origin'
        })
        if (token !== streamToken || controller.signal.aborted) return
        if (!response.ok || !response.body) {
          response.body?.cancel().catch(() => {})
          scheduleStreamRestart(new Error(`视频流请求失败 (${response.status})`), response.status)
          return
        }

        reader = response.body.getReader()
        while (token === streamToken) {
          const { done, value } = await reader.read()
          if (token !== streamToken || controller.signal.aborted) return
          if (done) throw new Error('视频流连接已结束')
          parser.push(value)
        }
      } catch (error) {
        if (token !== streamToken || controller.signal.aborted) return
        scheduleStreamRestart(error)
      } finally {
        if (reader) {
          await reader.cancel().catch(() => {})
          reader.releaseLock()
        }
      }
    }

    const startStream = (restart = false) => {
      cancelRetry()
      restartAttempts = 0
      streamErrorReported = false
      if (restart) {
        markReconnecting()
      } else {
        naturalRatioApplied = false
        isReady.value = false
        reconnecting.value = false
      }
      stopCurrentStream()
      runStream()
    }

    const stopStream = () => {
      cancelRetry()
      stopCurrentStream()
    }

    const onFrameLoaded = (event) => {
      if (!frameUrl.value || (event.target.currentSrc && event.target.currentSrc !== frameUrl.value)) return
      reconnecting.value = false
      lastFrameAt = Date.now()
      restartAttempts = 0
      consecutiveDecodeErrors = 0
      if (!naturalRatioApplied && event.target.naturalWidth > 0 && event.target.naturalHeight > 0) {
        aspectRatio.value = event.target.naturalWidth / event.target.naturalHeight
        naturalRatioApplied = true
        height.value = width.value / aspectRatio.value
        if (usesDefaultPosition) {
          placeAtBottomRight()
        } else {
          clampLayout()
        }
        emit('layout-change', getLayout())
      }
      if (!isReady.value) {
        isReady.value = true
        emit('ready')
      }
    }

    const onFrameError = () => {
      if (!frameUrl.value) return
      consecutiveDecodeErrors += 1
      if (consecutiveDecodeErrors >= 3) {
        scheduleStreamRestart(new Error('浏览器连续无法解码视频帧'))
      }
    }

    onMounted(async () => {
      const token = streamToken
      await nextTick()
      if (token !== streamToken || !overlayRef.value) return
      applyConfiguredLayout(props.layoutConfig)
      const parent = overlayRef.value?.parentElement
      if (parent && typeof ResizeObserver !== 'undefined') {
        parentResizeObserver = new ResizeObserver(clampLayout)
        parentResizeObserver.observe(parent)
      }
      startStream()
    })

    watch(
      () => props.streamUrl,
      () => startStream()
    )

    watch(
      () => props.layoutConfig,
      (layout) => applyConfiguredLayout(layout),
      { deep: true }
    )

    onBeforeUnmount(() => {
      stopInteraction()
      stopStream()
      parentResizeObserver?.disconnect()
    })

    expose({ getLayout, restart: () => startStream(true) })

    return {
      overlayRef,
      frameUrl,
      overlayStyle,
      isReady,
      reconnecting,
      startDrag,
      startResize,
      onFrameLoaded,
      onFrameError
    }
  }
}
</script>

<style scoped>
.rtsp-video-overlay {
  position: absolute;
  z-index: 20;
  min-width: 240px;
  min-height: 160px;
  display: flex;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
  background: #050709;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  outline: none;
  transition: opacity 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

.rtsp-video-overlay.is-ready,
.rtsp-video-overlay.is-reconnecting {
  opacity: 1;
  pointer-events: auto;
}

.rtsp-video-overlay:hover,
.rtsp-video-overlay:focus-within {
  border-color: var(--accent-strong-50);
}

.video-content {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
}

.video-content:active {
  cursor: grabbing;
}

.video-content img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
  pointer-events: none;
  user-select: none;
}

.video-loading {
  color: rgba(255, 255, 255, 0.72);
  font-size: 12px;
}

.video-topbar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 6;
  height: 36px;
  padding: 0 8px 0 38px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: linear-gradient(180deg, rgba(6, 9, 14, 0.82), rgba(6, 9, 14, 0));
  opacity: 0;
  transition: opacity 0.16s ease;
  cursor: grab;
}

.video-topbar:active {
  cursor: grabbing;
}

.rtsp-video-overlay:hover .video-topbar,
.rtsp-video-overlay:focus-within .video-topbar,
.rtsp-video-overlay.is-reconnecting .video-topbar {
  opacity: 1;
}

.video-live-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(10, 14, 22, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.9);
  font-size: 10.5px;
  font-weight: 600;
}

.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--warning);
}

.video-live-badge.online .live-dot {
  background: var(--success);
  box-shadow: 0 0 6px var(--success);
}

.video-topbar-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.overlay-control {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.9);
  background: rgba(10, 13, 16, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 7px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.overlay-control:hover,
.overlay-control:focus-visible {
  color: #fff;
  background: rgba(10, 13, 16, 0.95);
  border-color: rgba(255, 255, 255, 0.45);
}

.close-control:hover {
  background: rgba(220, 38, 38, 0.85);
  border-color: rgba(248, 113, 113, 0.7);
}

.resize-control {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 7;
  cursor: nwse-resize;
  opacity: 0;
}

.rtsp-video-overlay:hover .resize-control,
.rtsp-video-overlay:focus-within .resize-control {
  opacity: 0.9;
}

@media (pointer: coarse) {
  .video-topbar,
  .resize-control { opacity: 0.95; }
  .overlay-control { width: 30px; height: 30px; }
}
</style>
