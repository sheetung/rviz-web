import { PointCloudHistory } from '../../utils/pointCloudHistory.js'
import * as THREE from 'three'
import { FollowFrameTracker, TfBuffer, frameIdFromMessage, messageTimestampMs } from '../../utils/tfBuffer.js'
import { markerTransformTimestamp, refreshMarkerGroupTransforms } from '../../utils/markerState.js'

export function createSceneFrames({
  visualizationObjects, rosSubscriptions, view, emit, followFrameHint, setDisplayStatus,
  updateOdometry, clearPointCloud
}) {
  let fixedFrameId = 'map'
  const tfBuffer = new TfBuffer()
  const followFrameTracker = new FollowFrameTracker()
  const observedFrameIds = new Set()
  const latestDisplayMessages = new Map()
  let transformFrameRequest = null
  let frameListSignature = ''

  const emitFrameList = () => {
    const frameIds = [...new Set([
      ...tfBuffer.frameIds(),
      ...observedFrameIds
    ])].sort((left, right) => left.localeCompare(right))
    const signature = frameIds.join('\n')
    if (signature === frameListSignature) return
    frameListSignature = signature
    emit('frame-list-change', frameIds)
  }

  const observeMessageFrames = (message) => {
    const frames = [
      frameIdFromMessage(message),
      ...(message?.markers || []).map(marker => frameIdFromMessage(marker))
    ].filter(Boolean)
    const previousSize = observedFrameIds.size
    frames.forEach(frame => observedFrameIds.add(frame))
    if (observedFrameIds.size !== previousSize) emitFrameList()
  }

  const applyFollowFrame = () => {
    const translation = followFrameTracker.update(tfBuffer, fixedFrameId)
    followFrameHint.value = followFrameTracker.status === 'disabled'
      ? ''
      : followFrameTracker.status === 'waiting'
        ? `等待 TF：${fixedFrameId} ← ${followFrameTracker.frameId}；相机仍可手动旋转`
        : `跟随：${followFrameTracker.frameId}（使用已收到的 TF）`
    if (!translation || !view.camera || !view.controls) return
    view.camera.position.add(translation)
    view.controls.target.add(translation)
    view.controls.update()
  }

  const applyFixedFrame = (
    topic,
    message,
    object = visualizationObjects.get(topic),
    report = true,
    transformTimestamp = messageTimestampMs(message)
  ) => {
    if (!object) return true
    if (object.userData?.fixedFrameApplied) return true
    const sourceFrame = frameIdFromMessage(message) || frameIdFromMessage(message?.markers?.[0])
    if (!sourceFrame || sourceFrame === fixedFrameId.replace(/^\/+/, '')) {
      if (object.userData?.fixedFrameBaseMatrix) {
        object.matrixAutoUpdate = false
        object.matrix.copy(object.userData.fixedFrameBaseMatrix)
        object.matrixWorldNeedsUpdate = true
      }
      object.visible = true
      if (report) setDisplayStatus(topic)
      return true
    }
    const transform = tfBuffer.lookupTransform(fixedFrameId, sourceFrame, transformTimestamp)
    if (!transform) {
      object.visible = false
      if (report) setDisplayStatus(topic, `缺少 ${sourceFrame} → ${fixedFrameId} 的 TF`)
      return false
    }
    object.updateMatrix()
    if (!object.userData.fixedFrameBaseMatrix) {
      object.userData.fixedFrameBaseMatrix = object.matrix.clone()
    }
    object.matrixAutoUpdate = false
    object.matrix.copy(object.userData.fixedFrameBaseMatrix).premultiply(transform)
    object.matrixWorldNeedsUpdate = true
    object.visible = true
    if (report) setDisplayStatus(topic)
    return true
  }

  const refreshMarkerTransforms = (topic) => {
    const group = visualizationObjects.get(topic)
    if (!group?.userData?.markerGroup) return

    const error = refreshMarkerGroupTransforms(group, (marker, object) => {
      const timestamp = markerTransformTimestamp(marker, messageTimestampMs(marker))
      if (applyFixedFrame(topic, marker, object, false, timestamp)) return ''
      const frame = frameIdFromMessage(marker) || 'unknown'
      return `缺少 ${frame} → ${fixedFrameId} 的 TF`
    })
    setDisplayStatus(topic, error)
  }

  const refreshFixedFrameObjects = () => {
    transformFrameRequest = null
    latestDisplayMessages.forEach(({ messageType, message }, topic) => {
      // Hidden/removed Displays are unsubscribed. Their last message may still
      // be cached, but a TF update must never recreate their visualization.
      if (!rosSubscriptions.has(topic)) return
      if ((messageType || '').includes('Odometry')) {
        updateOdometry(topic, message)
      } else if ((messageType || '').includes('Marker')) {
        // Marker 对象在原位重新应用 TF，避免重建对象和重置 lifetime。
        refreshMarkerTransforms(topic)
      } else {
        applyFixedFrame(topic, message)
      }
    })
  }

  const scheduleTransformRefresh = () => {
    if (transformFrameRequest === null) {
      transformFrameRequest = requestAnimationFrame(refreshFixedFrameObjects)
    }
  }

  const transformPoseToFixed = (topic, message, position, orientation) => {
    const sourceFrame = frameIdFromMessage(message)
    if (!sourceFrame || sourceFrame === fixedFrameId.replace(/^\/+/, '')) {
      setDisplayStatus(topic)
      return { position, orientation }
    }
    const transform = tfBuffer.lookupTransform(fixedFrameId, sourceFrame, messageTimestampMs(message))
    if (!transform) {
      setDisplayStatus(topic, `缺少 ${sourceFrame} → ${fixedFrameId} 的 TF`)
      return null
    }
    const poseMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(Number(position.x || 0), Number(position.y || 0), Number(position.z || 0)),
      new THREE.Quaternion(
        Number(orientation?.x || 0), Number(orientation?.y || 0),
        Number(orientation?.z || 0), Number(orientation?.w ?? 1)
      ).normalize(),
      new THREE.Vector3(1, 1, 1)
    )
    const result = transform.clone().multiply(poseMatrix)
    const nextPosition = new THREE.Vector3()
    const nextOrientation = new THREE.Quaternion()
    result.decompose(nextPosition, nextOrientation, new THREE.Vector3())
    setDisplayStatus(topic)
    return { position: nextPosition, orientation: nextOrientation }
  }

  const setFixedFrame = (frameId) => {
    const nextFrame = frameId || 'map'
    if (nextFrame !== fixedFrameId) {
      visualizationObjects.forEach((object, topic) => {
        if (object.geometry instanceof PointCloudHistory) clearPointCloud(topic)
      })
    }
    fixedFrameId = nextFrame
    followFrameTracker.reset()
    applyFollowFrame()
    scheduleTransformRefresh()
  }

  const setFollowFrame = (frameId) => {
    followFrameTracker.setFrame(frameId)
    applyFollowFrame()
  }

  const updateTransforms = (topic, message) => {
    tfBuffer.updateMessage(message, topic === '/tf_static')
    emitFrameList()
    applyFollowFrame()
    scheduleTransformRefresh()
  }

  const remember = (topic, messageType, message) => {
    // Geometry lives in Three; only odometry needs its full pose on TF refresh.
    const cached = messageType.includes('Odometry') ? message : { header: message.header }
    latestDisplayMessages.set(topic, { messageType, message: cached })
  }

  const dispose = () => {
    if (transformFrameRequest !== null) cancelAnimationFrame(transformFrameRequest)
    latestDisplayMessages.clear()
  }

  return {
    get fixedFrameId() { return fixedFrameId },
    tfBuffer, setFixedFrame, setFollowFrame, applyFixedFrame, transformPoseToFixed,
    observeMessageFrames, updateTransforms, remember, dispose,
    forget: topic => latestDisplayMessages.delete(topic),
    clearMessages: () => latestDisplayMessages.clear()
  }
}
