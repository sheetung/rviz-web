import { cloudDefaults } from '../../utils/pointCloudConfig.js'
import { PointCloudHistory } from '../../utils/pointCloudHistory.js'
import { decodePointCloudMessage } from '../../utils/pointCloudDecoder.js'
import * as THREE from 'three'
import { systemMessage } from '../../composables/useSystemMessage.js'
import { createCloudBoxesMaterial, createCloudPointsMaterial, setCloudOpacity } from '../../utils/pointCloudMaterial.js'
import { updateSnapshotChannels } from '../../utils/pointCloudAttributes.js'

const pointCloudCapacity = (pointCount) => {
  return 2 ** Math.ceil(Math.log2(Math.max(1, pointCount)))
}

const pointCloudBounds = (decoded, padding = 0) => {
  const minimum = decoded?.bounds?.minimum
  const maximum = decoded?.bounds?.maximum
  if (!minimum || !maximum) return null
  return new THREE.Box3(
    new THREE.Vector3(minimum[0] - padding, minimum[1] - padding, minimum[2] - padding),
    new THREE.Vector3(maximum[0] + padding, maximum[1] + padding, maximum[2] + padding)
  )
}

const applyDecodedBounds = (geometry, decoded, padding = 0) => {
  const box = pointCloudBounds(decoded, padding)
  if (!box) return null
  geometry.boundingBox = box
  const center = box.getCenter(new THREE.Vector3())
  geometry.boundingSphere = new THREE.Sphere(center, center.distanceTo(box.max))
  return box
}

const resetPointCloudTransform = (visualization) => {
  visualization.matrixAutoUpdate = true
  visualization.position.set(0, 0, 0)
  visualization.quaternion.identity()
  visualization.scale.set(1, 1, 1)
  visualization.updateMatrix()
  delete visualization.userData.fixedFrameBaseMatrix
}

export function createPointCloudLayer(
  { scene, visualizationObjects, displayConfigs, removeVisualization, setDisplayStatus },
  frames, rosSubscriptions
) {
  const pendingPointClouds = new Map()
  const pointCloudDecodesInFlight = new Map()
  let pointCloudFrameRequest = null
  let pointCloudWorker = null
  let pointCloudWorkerDisabled = false
  let pointCloudGeneration = 0
  let pointCloudUpdateCount = 0

  const pointCloudSampleStep = (topic) => {
    const config = displayConfigs.get(topic)
    return config?.sparse ? config.sampleStep : 1
  }

  const pointCloudTransformMessage = (message) => ({
    header: message?.header
  })

  const schedulePointCloudFlush = () => {
    if (pointCloudFrameRequest === null && pendingPointClouds.size > 0) {
      pointCloudFrameRequest = requestAnimationFrame(flushPointCloudUpdates)
    }
  }

  const disablePointCloudWorker = (error) => {
    if (pointCloudWorkerDisabled) return
    pointCloudWorkerDisabled = true
    pointCloudWorker?.terminate()
    pointCloudWorker = null
    pointCloudDecodesInFlight.forEach(({ message }, topic) => {
      // A transferred buffer is detached. Only retry frames still owned here.
      const data = message?.data
      const buffer = ArrayBuffer.isView(data) ? data.buffer : data
      if (buffer instanceof ArrayBuffer && !buffer.byteLength) return
      if (!pendingPointClouds.has(topic)) pendingPointClouds.set(topic, message)
    })
    pointCloudDecodesInFlight.clear()
    console.warn('[Scene3D] PointCloud Worker 不可用，回退到主线程解码:', error)
    schedulePointCloudFlush()
  }

  const ensurePointCloudWorker = () => {
    if (pointCloudWorker || pointCloudWorkerDisabled) return pointCloudWorker
    if (typeof Worker === 'undefined') {
      pointCloudWorkerDisabled = true
      return null
    }
    try {
      pointCloudWorker = new Worker(
        new URL('../../workers/pointCloudWorker.js', import.meta.url),
        { type: 'module' }
      )
      pointCloudWorker.onmessage = (event) => {
        const { topic, generation, decoded } = event.data || {}
        const inFlight = pointCloudDecodesInFlight.get(topic)
        if (!inFlight || inFlight.generation !== generation) return
        pointCloudDecodesInFlight.delete(topic)

        if (rosSubscriptions.has(topic)) {
          updateDecodedPointCloud(topic, inFlight.message, decoded)
          frames.applyFixedFrame(topic, inFlight.message)
        }
        schedulePointCloudFlush()
      }
      pointCloudWorker.onerror = (event) => {
        disablePointCloudWorker(event?.message || 'Worker error')
      }
      pointCloudWorker.onmessageerror = () => {
        disablePointCloudWorker('Worker message decode error')
      }
    } catch (error) {
      disablePointCloudWorker(error)
    }
    return pointCloudWorker
  }

  const flushPointCloudUpdates = () => {
    pointCloudFrameRequest = null
    if (!pendingPointClouds.size) return
    const worker = ensurePointCloudWorker()
    pendingPointClouds.forEach((message, topic) => {
      if (pointCloudDecodesInFlight.has(topic)) return
      pendingPointClouds.delete(topic)

      if (!worker || pointCloudWorkerDisabled) {
        updatePointCloud(topic, message)
        frames.applyFixedFrame(topic, message)
        return
      }

      const generation = ++pointCloudGeneration
      pointCloudDecodesInFlight.set(topic, { generation, message })
      try {
        const transferable = ArrayBuffer.isView(message?.data)
          ? [message.data.buffer]
          : message?.data instanceof ArrayBuffer
            ? [message.data]
            : []
        worker.postMessage({
          topic,
          generation,
          message,
          sampleStep: pointCloudSampleStep(topic)
        }, transferable)
      } catch (error) {
        pointCloudDecodesInFlight.delete(topic)
        disablePointCloudWorker(error)
        updatePointCloud(topic, message)
        frames.applyFixedFrame(topic, message)
      }
    })
  }

  const queuePointCloudUpdate = (topic, message) => {
    pendingPointClouds.set(topic, message)
    schedulePointCloudFlush()
  }

  const cancelPending = topic => {
    pendingPointClouds.delete(topic)
    pointCloudDecodesInFlight.delete(topic)
  }

  const clearPointCloud = topic => {
    cancelPending(topic)
    frames.forget(topic)
    removeVisualization(topic)
    setDisplayStatus(topic)
  }

  const refreshPointClouds = () => {
    const topics = []
    rosSubscriptions.forEach((subscription, topic) => {
      if ((subscription.messageType || '').includes('PointCloud2')) {
        topics.push(topic)
      }
    })

    topics.forEach(clearPointCloud)

    if (topics.length === 0) {
      systemMessage.info('当前没有已订阅的点云话题')
    } else {
      systemMessage.success(`已刷新 ${topics.length} 个点云显示，等待下一帧`)
    }
    return topics.length
  }

  const appendPointCloud = (topic, message) => {
    let object = visualizationObjects.get(topic)
    if (!(object?.geometry instanceof PointCloudHistory)) {
      if (object) removeVisualization(topic)
      const material = createCloudPointsMaterial({ sizeAttenuation: true })
      material.size = Number(displayConfigs.get(topic)?.pointSize) || cloudDefaults.pointSize
      setCloudOpacity(material, 0.8)
      object = new THREE.Points(new PointCloudHistory(), material)
      object.userData = { topic, messageType: 'sensor_msgs/msg/PointCloud2', fixedFrameApplied: true }
      scene.add(object)
      visualizationObjects.set(topic, object)
    }
    const history = object.geometry
    try {
      history.append(message, frames.fixedFrameId, frames.tfBuffer, pointCloudSampleStep(topic))
      object.userData.pointCount = history.drawRange.count
      const notice = history.missingFrames ? `点云序号缺失 ${history.missingFrames} 帧`
        : history.overwritten ? '已达上限，滚动保留最近的点'
          : history.drawRange.count ? '' : '等待新增点'
      setDisplayStatus(topic, '', notice)
    } catch (error) {
      // A bad delta must not erase a valid map.
      setDisplayStatus(topic, error.message || '增量点云解码失败')
    }
  }

  const updateDecodedPointCloud = (topic, message, decoded) => {
    if (decoded?.empty) {
      removeVisualization(topic)
      setDisplayStatus(topic, '', '当前帧无点')
      return
    }
    if (!decoded || decoded.error || decoded.pointCount <= 0) {
      removeVisualization(topic)
      setDisplayStatus(topic, decoded?.error || '点云为空或数据格式无效')
      return
    }

    frames.remember(topic, 'sensor_msgs/msg/PointCloud2', message)
    const displayConfig = displayConfigs.get(topic) || {}
    const renderStyle = displayConfig.renderStyle === 'boxes' ? 'boxes' : 'points'
    pointCloudUpdateCount++
    const positions = decoded.positions
    const pointsProcessed = decoded.pointCount
    const sampleStep = pointCloudSampleStep(topic)
    let visualization = visualizationObjects.get(topic)

    if (renderStyle === 'points') {
      const canReuse = visualization?.isPoints &&
        visualization.userData?.renderStyle === 'points' &&
        visualization.userData?.pointCapacity >= pointsProcessed

      if (!canReuse) {
        if (visualization) removeVisualization(topic)
        const capacity = pointCloudCapacity(pointsProcessed)
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage)
        )
        const material = createCloudPointsMaterial({
          sizeAttenuation: true
        })
        visualization = new THREE.Points(geometry, material)
        visualization.userData.pointCapacity = capacity
        scene.add(visualization)
        visualizationObjects.set(topic, visualization)
      }

      const positionAttribute = visualization.geometry.getAttribute('position')
      positionAttribute.array.set(positions, 0)
      positionAttribute.needsUpdate = true
      visualization.geometry.setDrawRange(0, pointsProcessed)
      applyDecodedBounds(visualization.geometry, decoded)
      visualization.material.size = Number(displayConfig.pointSize) || cloudDefaults.pointSize
    } else {
      const boxSize = displayConfig.boxSize || cloudDefaults.boxSize
      const canReuse = visualization?.isInstancedMesh &&
        visualization.userData?.renderStyle === 'boxes' &&
        visualization.userData?.pointCapacity >= pointsProcessed &&
        visualization.userData?.boxSize === boxSize

      if (!canReuse) {
        if (visualization) removeVisualization(topic)
        const capacity = pointCloudCapacity(pointsProcessed)
        const geometry = new THREE.BoxGeometry(boxSize, boxSize, boxSize)
        const material = createCloudBoxesMaterial({ color: 0xffffff })
        visualization = new THREE.InstancedMesh(geometry, material, capacity)
        visualization.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        visualization.userData.pointCapacity = capacity
        visualization.userData.boxSize = boxSize
        scene.add(visualization)
        visualizationObjects.set(topic, visualization)
      }

      visualization.count = pointsProcessed
      const instanceMatrix = new THREE.Matrix4()
      for (let index = 0; index < pointsProcessed; index++) {
        const offset = index * 3
        instanceMatrix.makeTranslation(
          positions[offset],
          positions[offset + 1],
          positions[offset + 2]
        )
        visualization.setMatrixAt(index, instanceMatrix)
      }
      visualization.instanceMatrix.needsUpdate = true
      visualization.boundingBox = pointCloudBounds(decoded, boxSize / 2)
      if (visualization.boundingBox) {
        const center = visualization.boundingBox.getCenter(new THREE.Vector3())
        visualization.boundingSphere = new THREE.Sphere(
          center,
          center.distanceTo(visualization.boundingBox.max)
        )
      }
    }

    visualization.userData = {
      ...visualization.userData,
      topic,
      messageType: 'sensor_msgs/msg/PointCloud2',
      renderStyle,
      pointCount: pointsProcessed,
      originalPointCount: decoded.totalPoints,
      sampleStep,
      originalMessage: pointCloudTransformMessage(message),
      decodedPointCloud: decoded
    }
    updateSnapshotChannels(visualization, decoded)
    setCloudOpacity(visualization.material, 0.8)
    resetPointCloudTransform(visualization)
    // applyFixedFrame reports status and computes the range in the fixed frame.
    if (pointCloudUpdateCount <= 3) {
      systemMessage.success(`成功显示点云 ${topic}: ${pointsProcessed} 个点`)
    }
  }

  // Use the same decoder and geometry reuse on browsers without workers.
  const updatePointCloud = (topic, message) => {
    try {
      const decoded = decodePointCloudMessage(message, { sampleStep: pointCloudSampleStep(topic) })
      updateDecodedPointCloud(topic, message, decoded)
    } catch (error) {
      removeVisualization(topic)
      setDisplayStatus(topic, error.message || '点云解码失败')
    }
  }

  const configure = (topic, object, previousConfig, nextConfig) => {
    const status = object.userData.status
    setDisplayStatus(topic, status?.error, status?.notice)
    if (object.geometry instanceof PointCloudHistory) {
      object.material.size = Number(nextConfig.pointSize) || object.material.size
      return
    }
    const renderStyle = nextConfig.renderStyle === 'boxes' ? 'boxes' : 'points'
    const currentStyle = object.userData.renderStyle || 'points'
    const boxSizeChanged = renderStyle === 'boxes' && Number(previousConfig.boxSize) !== Number(nextConfig.boxSize)

    if ((renderStyle !== currentStyle || boxSizeChanged) && object.userData.originalMessage) {
      const message = object.userData.originalMessage
      if (object.userData.decodedPointCloud) {
        updateDecodedPointCloud(topic, message, object.userData.decodedPointCloud)
      } else {
        updatePointCloud(topic, message)
      }
      frames.applyFixedFrame(topic, message)
      return
    }

    if (object.isPoints && object.material && nextConfig.pointSize !== undefined) {
      object.material.size = Number(nextConfig.pointSize) || object.material.size
    }
  }

  const cancelAll = () => {
    if (pointCloudFrameRequest !== null) cancelAnimationFrame(pointCloudFrameRequest)
    pointCloudFrameRequest = null
    pointCloudDecodesInFlight.clear()
    pendingPointClouds.clear()
  }

  const dispose = () => {
    cancelAll()
    pointCloudWorker?.terminate()
    pointCloudWorker = null
  }

  return { appendPointCloud, queuePointCloudUpdate, clearPointCloud, refreshPointClouds, configure, cancelPending, cancelAll, dispose }
}
