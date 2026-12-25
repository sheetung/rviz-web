import * as THREE from 'three'
import { frameIdFromMessage, messageTimestampMs } from '../../utils/tfBuffer.js'
import { markerLifetimeMilliseconds, markerTransformTimestamp } from '../../utils/markerState.js'
import { disposeSceneObject } from '../core/resources.js'

const markerMaterial = (message, displayConfig) => {
  const messageOpacity = message.color?.a ?? 1
  const opacity = displayConfig.opacity === undefined
    ? messageOpacity
    : THREE.MathUtils.clamp(Number(displayConfig.opacity), 0, 1)
  const markerColor = displayConfig.color
    ? new THREE.Color(displayConfig.color)
    : new THREE.Color(
      message.color?.r ?? 1,
      message.color?.g ?? 0,
      message.color?.b ?? 0
    )
  return new THREE.MeshLambertMaterial({
    color: markerColor,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1
  })
}

const markerPoints = (message) => (message.points || []).map(point => (
  new THREE.Vector3(point?.x ?? 0, point?.y ?? 0, point?.z ?? 0)
))

const applyMarkerPose = (object, message, applyScale = false) => {
  if (message.pose) {
    object.position.set(
      message.pose.position?.x ?? 0,
      message.pose.position?.y ?? 0,
      message.pose.position?.z ?? 0
    )
    if (message.pose.orientation) {
      const orientation = new THREE.Quaternion(
        message.pose.orientation.x ?? 0,
        message.pose.orientation.y ?? 0,
        message.pose.orientation.z ?? 0,
        message.pose.orientation.w ?? 1
      )
      if (orientation.lengthSq() > Number.EPSILON) {
        object.quaternion.copy(orientation.normalize())
      } else {
        object.quaternion.identity()
      }
    }
  }
  if (applyScale && message.scale) {
    object.scale.set(
      message.scale.x ?? 1,
      message.scale.y ?? 1,
      message.scale.z ?? 1
    )
  }
}

const createMarkerObject = (message, displayConfig) => {
  const material = markerMaterial(message, displayConfig)
  const points = markerPoints(message)
  let object = null
  let applyScale = false

  switch (message.type) {
    case 0: { // ARROW
      const usesPointEndpoints = points.length >= 2
      const start = points[0] || new THREE.Vector3()
      const end = points[1] || new THREE.Vector3(message.scale?.x ?? 1, 0, 0)
      const direction = end.clone().sub(start)
      const length = Math.max(direction.length(), 0.0001)
      const headLength = usesPointEndpoints
        ? (message.scale?.z ?? Math.min(length * 0.25, 0.3))
        : Math.min(length * 0.25, 0.3)
      const headWidth = usesPointEndpoints
        ? (message.scale?.y ?? Math.min(length * 0.12, 0.15))
        : (message.scale?.z ?? Math.min(length * 0.12, 0.15))
      const arrow = new THREE.ArrowHelper(
        direction.normalize(),
        start,
        length,
        material.color.getHex(),
        headLength,
        headWidth
      )
      arrow.traverse(child => {
        if (child.material) {
          child.material.transparent = material.opacity < 1
          child.material.opacity = material.opacity
          child.material.depthWrite = material.opacity >= 1
        }
      })
      // ArrowHelper 自身的 position 表示端点起点，直接应用 Marker pose
      // 会覆盖它；使用外层 Group 才能正确组合局部端点和 Marker pose。
      object = new THREE.Group()
      object.add(arrow)
      material.dispose()
      break
    }
    case 1: // CUBE
      object = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
      applyScale = true
      break
    case 2: // SPHERE
      object = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), material)
      applyScale = true
      break
    case 3: { // CYLINDER，ROS 轴向为 Z
      const geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
      geometry.rotateX(Math.PI / 2)
      object = new THREE.Mesh(geometry, material)
      applyScale = true
      break
    }
    case 4: // LINE_STRIP
    case 5: { // LINE_LIST
      const lineColor = material.color.clone()
      const lineOpacity = material.opacity
      material.dispose()
      const geometry = new THREE.BufferGeometry().setFromPoints(points)
      const lineMaterial = new THREE.LineBasicMaterial({
        color: lineColor,
        transparent: lineOpacity < 1,
        opacity: lineOpacity,
        linewidth: message.scale?.x ?? 1
      })
      object = message.type === 4
        ? new THREE.Line(geometry, lineMaterial)
        : new THREE.LineSegments(geometry, lineMaterial)
      break
    }
    case 6: // CUBE_LIST
    case 7: { // SPHERE_LIST
      object = new THREE.Group()
      const geometry = message.type === 6
        ? new THREE.BoxGeometry(
          message.scale?.x ?? 1,
          message.scale?.y ?? 1,
          message.scale?.z ?? 1
        )
        : new THREE.SphereGeometry(0.5, 16, 12).scale(
          message.scale?.x ?? 1,
          message.scale?.y ?? 1,
          message.scale?.z ?? 1
        )
      points.forEach(point => {
        const item = new THREE.Mesh(geometry.clone(), material.clone())
        item.position.copy(point)
        object.add(item)
      })
      geometry.dispose()
      material.dispose()
      break
    }
    case 8: { // POINTS
      const color = material.color.clone()
      const opacity = material.opacity
      material.dispose()
      object = new THREE.Points(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.PointsMaterial({
          color,
          size: Math.max(message.scale?.x ?? 0.05, 0.001),
          transparent: opacity < 1,
          opacity
        })
      )
      break
    }
    case 9: { // TEXT_VIEW_FACING
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      canvas.width = 512
      canvas.height = 128
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = `#${material.color.getHexString()}`
      context.font = '64px sans-serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(String(message.text || ''), 256, 64)
      const texture = new THREE.CanvasTexture(canvas)
      const opacity = material.opacity
      material.dispose()
      object = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        opacity
      }))
      const height = Math.max(message.scale?.z ?? 1, 0.001)
      object.scale.set(height * 4, height, 1)
      break
    }
    case 11: { // TRIANGLE_LIST
      const geometry = new THREE.BufferGeometry().setFromPoints(points)
      geometry.computeVertexNormals()
      object = new THREE.Mesh(geometry, material)
      break
    }
    default:
      material.dispose()
      return null
  }

  applyMarkerPose(object, message, applyScale)
  return object
}

const markerKey = (message) => `${message.ns || ''}:${message.id ?? 0}`
const markerTimerKey = (topic, key) => `${topic}\u0000${key}`

export function createMarkerLayer(
  { scene, visualizationObjects, displayConfigs, removeVisualization, setDisplayStatus }, frames
) {
  const markerLifetimeTimers = new Map()

  const cancelTimers = topic => {
    const prefix = `${topic}\u0000`
    markerLifetimeTimers.forEach((timer, key) => {
      if (key.startsWith(prefix)) {
        clearTimeout(timer)
        markerLifetimeTimers.delete(key)
      }
    })
  }

  const clearMarkerGroup = (topic, group) => {
    group.children.slice().forEach(child => {
      group.remove(child)
      disposeSceneObject(child)
    })
    cancelTimers(topic)
  }

  const updateMarker = (
    topic,
    message,
    displayConfig = displayConfigs.get(topic) || {},
    reportStatus = true
  ) => {
    const reportMarkerStatus = (error = '') => {
      if (reportStatus) setDisplayStatus(topic, error)
      return error
    }
    let group = visualizationObjects.get(topic)
    if (!group || group.userData?.markerGroup !== true) {
      removeVisualization(topic)
      group = new THREE.Group()
      group.userData = {
        topic,
        messageType: 'visualization_msgs/msg/Marker',
        markerGroup: true,
        fixedFrameApplied: true
      }
      scene.add(group)
      visualizationObjects.set(topic, group)
    }

    if (message.action === 3) { // DELETEALL
      clearMarkerGroup(topic, group)
      return reportMarkerStatus()
    }

    const key = markerKey(message)
    const timerKey = markerTimerKey(topic, key)
    const existing = group.children.find(child => child.userData?.markerKey === key)
    if (existing) {
      group.remove(existing)
      disposeSceneObject(existing)
    }
    if (markerLifetimeTimers.has(timerKey)) {
      clearTimeout(markerLifetimeTimers.get(timerKey))
      markerLifetimeTimers.delete(timerKey)
    }
    if (message.action === 2) { // DELETE
      return reportMarkerStatus()
    }

    const object = createMarkerObject(message, displayConfig)
    if (!object) {
      return reportMarkerStatus(`暂不支持 Marker 类型 ${message.type}`)
    }
    object.userData.markerKey = key
    object.userData.messageType = 'visualization_msgs/msg/Marker'
    object.userData.originalMessage = message
    let transformError = ''
    const transformTimestamp = markerTransformTimestamp(
      message,
      messageTimestampMs(message)
    )
    if (!frames.applyFixedFrame(topic, message, object, false, transformTimestamp)) {
      const frame = frameIdFromMessage(message) || 'unknown'
      transformError = `缺少 ${frame} → ${frames.fixedFrameId} 的 TF`
    }
    group.add(object)

    const lifetimeMs = markerLifetimeMilliseconds(message)
    if (lifetimeMs > 0) {
      markerLifetimeTimers.set(timerKey, setTimeout(() => {
        if (object.parent === group) {
          group.remove(object)
          disposeSceneObject(object)
        }
        markerLifetimeTimers.delete(timerKey)
      }, lifetimeMs))
    }
    return reportMarkerStatus(transformError)
  }

  const updateMarkerArray = (topic, message) => {
    const displayConfig = displayConfigs.get(topic) || {}
    if (!Array.isArray(message.markers)) {
      setDisplayStatus(topic, 'MarkerArray 缺少 markers 数组')
      return
    }
    let firstError = ''
    message.markers.forEach(marker => {
      const error = updateMarker(topic, marker, displayConfig, false)
      if (!firstError && error) firstError = error
    })
    const group = visualizationObjects.get(topic)
    if (group) {
      group.userData.messageType = 'visualization_msgs/msg/MarkerArray'
    }
    setDisplayStatus(topic, firstError)
  }

  const configure = (object, nextConfig) => {
    const markerColor = nextConfig.color ? new THREE.Color(nextConfig.color) : null
    const markerOpacity = nextConfig.opacity === undefined
      ? null
      : THREE.MathUtils.clamp(Number(nextConfig.opacity), 0, 1)
    object.traverse?.((child) => {
      const materials = Array.isArray(child.material) ? child.material : [child.material]
      materials.filter(Boolean).forEach(material => {
        if (markerColor && material.color) material.color.copy(markerColor)
        if (markerOpacity !== null) {
          material.opacity = markerOpacity
          material.transparent = markerOpacity < 1
          material.depthWrite = markerOpacity >= 1
        }
        material.needsUpdate = true
      })
    })
  }

  const dispose = () => {
    markerLifetimeTimers.forEach(timer => clearTimeout(timer))
    markerLifetimeTimers.clear()
  }

  return { updateMarker, updateMarkerArray, configure, cancelTimers, dispose }
}
