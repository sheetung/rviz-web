import { capturePrefix } from '../../config/brand.js'
import { systemMessage } from '../../composables/useSystemMessage.js'

export function createSceneCapture(view, emit) {
  let recording = null
  const createCaptureFilename = (extension) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').replace('Z', '')
    return `${capturePrefix}_${stamp}.${extension}`
  }

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const captureScreenshot = () => {
    if (!view.renderer || !view.scene || !view.camera) {
      systemMessage.warning('3D场景尚未就绪')
      return false
    }
    view.renderer.render(view.scene, view.camera)
    view.renderer.domElement.toBlob(blob => {
      if (!blob) {
        systemMessage.error('截图生成失败')
        return
      }
      downloadBlob(blob, createCaptureFilename('png'))
      systemMessage.success('截图已生成')
    }, 'image/png')
    return true
  }

  const getRecordingFormat = () => {
    const candidates = [
      { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
      { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
      { mimeType: 'video/webm', extension: 'webm' }
    ]
    return candidates.find(format => MediaRecorder.isTypeSupported(format.mimeType)) || {
      mimeType: '',
      extension: 'webm'
    }
  }

  const startRecording = () => {
    if (recording) return recording.recorder.state === 'recording'
    const canvas = view.renderer?.domElement
    if (!canvas?.captureStream || typeof MediaRecorder === 'undefined') {
      systemMessage.error('当前浏览器不支持画布录像')
      return false
    }

    let stream
    const release = () => {
      stream?.getTracks().forEach(track => track.stop())
      if (recording?.stream !== stream) return
      recording = null
      emit('recording-change', false)
    }
    try {
      stream = canvas.captureStream(30)
      const format = getRecordingFormat()
      const recorder = new MediaRecorder(stream, format.mimeType ? { mimeType: format.mimeType } : undefined)
      const chunks = []
      recording = { recorder, stream }
      recorder.ondataavailable = event => {
        if (event.data?.size) chunks.push(event.data)
      }
      recorder.onerror = () => {
        release()
        systemMessage.error('录像过程发生错误')
      }
      recorder.onstop = () => {
        release()
        if (!chunks.length) {
          systemMessage.warning('录像中没有可用画面')
          return
        }
        const type = recorder.mimeType || format.mimeType || 'video/webm'
        downloadBlob(new Blob(chunks, { type }), createCaptureFilename(format.extension))
        systemMessage.success('录像已生成')
      }
      recorder.start(250)
      emit('recording-change', true)
      systemMessage.success('开始录制点云视图')
      return true
    } catch (error) {
      release()
      systemMessage.error(`无法开始录像: ${error.message}`)
      return false
    }
  }

  const stopRecording = () => {
    if (!recording || recording.recorder.state === 'inactive') return false
    recording.recorder.stop()
    return true
  }

  const dispose = () => {
    stopRecording()
    recording?.stream.getTracks().forEach(track => track.stop())
  }

  return { captureScreenshot, startRecording, stopRecording, dispose }
}
