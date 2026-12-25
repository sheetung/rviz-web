import { ref, onMounted, onBeforeUnmount } from 'vue'
import { videoApi } from '../services/api.js'
import { sanitizeRtspUrlForStorage } from '../utils/rtspUrl.js'
import { systemMessage } from './useSystemMessage.js'

// Only the current connection attempt can update the view. The full source URL
// is scoped to this page; only the sanitized version belongs in a workspace.
export function useRtspSession(settingsSnapshot) {
  const rtspVideoRef = ref(null)
  const showRtspVideo = ref(false)
  const rtspReady = ref(false)
  const showRtspConnection = ref(false)
  const rtspConnecting = ref(false)
  const rtspInputUrl = ref('')
  const rtspRuntimeSourceUrl = ref('')
  const rtspSessionId = ref('')
  const rtspStreamUrl = ref('')
  let rtspConnectAttempt = 0

  const releaseRtspSession = (sessionId) => {
    if (sessionId) {
      videoApi.deleteSession(sessionId).catch(() => {})
    }
  }

  const disconnectRtspVideo = (options = {}) => {
    rtspConnectAttempt += 1
    rtspConnecting.value = false
    const previousSessionId = rtspSessionId.value
    rtspSessionId.value = ''
    rtspStreamUrl.value = ''
    showRtspVideo.value = false
    rtspReady.value = false
    if (options.updateConfig !== false) {
      settingsSnapshot.value.video.visible = false
    }
    if (options.closeConnectionPanel !== false) {
      showRtspConnection.value = false
    }
    releaseRtspSession(previousSessionId)
    if (options.notify === true) {
      systemMessage.info('RTSP 视频已关闭')
    }
  }

  const connectRtspVideo = async (
    sourceUrl = rtspInputUrl.value,
    options = {}
  ) => {
    const normalizedSource = String(sourceUrl || '').trim()
    rtspInputUrl.value = normalizedSource
    if (!/^rtsps?:\/\/[^\s]+$/i.test(normalizedSource)) {
      systemMessage.warning('请输入有效的 rtsp:// 或 rtsps:// 地址')
      return false
    }

    const attempt = ++rtspConnectAttempt
    // A reconnect needs a new stream, not another session or source probe.
    if (rtspSessionId.value && normalizedSource === rtspRuntimeSourceUrl.value) {
      rtspConnecting.value = false
      showRtspConnection.value = false
      if (!options.reuseStream) rtspVideoRef.value?.restart()
      return true
    }
    rtspConnecting.value = true
    try {
      const session = await videoApi.createSession(normalizedSource)
      if (attempt !== rtspConnectAttempt) {
        releaseRtspSession(session.session_id)
        return false
      }

      const previousSessionId = rtspSessionId.value
      rtspSessionId.value = session.session_id
      rtspStreamUrl.value = videoApi.getStreamUrl(session.session_id)
      rtspReady.value = false
      showRtspVideo.value = true
      showRtspConnection.value = false
      rtspRuntimeSourceUrl.value = normalizedSource
      const persistedSource = sanitizeRtspUrlForStorage(normalizedSource)
      settingsSnapshot.value.video.sourceUrl = persistedSource.sourceUrl
      settingsSnapshot.value.video.visible = !persistedSource.containsSecrets
      if (persistedSource.containsSecrets && options.notifySuccess !== false) {
        systemMessage.info('RTSP 凭据仅保留在当前页面，本次连接不会写入配置文件')
      }
      releaseRtspSession(previousSessionId)

      if (options.notifySuccess !== false) {
        systemMessage.success('RTSP 视频流连接成功')
      }
      return true
    } catch (error) {
      if (attempt !== rtspConnectAttempt) return false
      if (!showRtspVideo.value) {
        settingsSnapshot.value.video.visible = false
      }
      systemMessage.fromError(error, 'RTSP 视频连接失败或没有可用画面')
      return false
    } finally {
      if (attempt === rtspConnectAttempt) {
        rtspConnecting.value = false
      }
    }
  }

  const openRtspConnection = () => {
    rtspInputUrl.value = rtspRuntimeSourceUrl.value ||
      settingsSnapshot.value.video.sourceUrl ||
      ''
    showRtspConnection.value = true
  }

  const handleRtspStreamError = () => {
    disconnectRtspVideo({ closeConnectionPanel: false })
    systemMessage.error('RTSP 视频流已中断或没有输出画面')
  }

  const onRtspLayoutChange = (layout) => {
    settingsSnapshot.value.video.layout = {
      ...settingsSnapshot.value.video.layout,
      ...layout
    }
  }

  const restoreVideo = video => {
    const sourceUrl = typeof video.sourceUrl === 'string' ? video.sourceUrl.trim() : ''
    const shouldConnect = video.visible === true && Boolean(sourceUrl)
    settingsSnapshot.value.video = {
      sourceUrl,
      visible: shouldConnect,
      layout: {
        x: Number.isFinite(video.layout?.x) ? video.layout.x : null,
        y: Number.isFinite(video.layout?.y) ? video.layout.y : null,
        width: Number.isFinite(video.layout?.width) ? video.layout.width : 360,
        height: Number.isFinite(video.layout?.height) ? video.layout.height : 240
      }
    }
    rtspInputUrl.value = sourceUrl
    if (shouldConnect) {
      connectRtspVideo(sourceUrl, { notifySuccess: false, reuseStream: true })
    } else {
      rtspRuntimeSourceUrl.value = sourceUrl
      disconnectRtspVideo({
        updateConfig: false,
        closeConnectionPanel: false
      })
    }
  }

  const captureVideo = () => {
    const videoLayout = rtspVideoRef.value?.getLayout?.()
    if (videoLayout) {
      onRtspLayoutChange(videoLayout)
    }
  }

  const onPageHide = (event) => {
    if (event.persisted || !rtspSessionId.value) return
    const id = rtspSessionId.value
    rtspSessionId.value = ''
    videoApi.deleteSession(id, { keepalive: true }).catch(() => {})
  }

  onMounted(() => window.addEventListener('pagehide', onPageHide))
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', onPageHide)
    rtspConnectAttempt += 1
    releaseRtspSession(rtspSessionId.value)
    rtspSessionId.value = ''
    rtspStreamUrl.value = ''
  })

  return {
    rtspVideoRef, showRtspVideo, rtspReady, showRtspConnection, rtspConnecting,
    rtspInputUrl, rtspRuntimeSourceUrl, rtspSessionId, rtspStreamUrl,
    connectRtspVideo, disconnectRtspVideo, openRtspConnection,
    handleRtspStreamError, onRtspLayoutChange, restoreVideo, captureVideo
  }
}
