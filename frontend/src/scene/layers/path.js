import * as THREE from 'three'

export const isPathLikeMessageType = (messageType = '') => {
  return messageType.includes('Path') || messageType.includes('PositionCommand')
}

export const isPositionCommandMessage = (topic = '', messageType = '', message = null) => {
  if ((messageType || '').includes('PositionCommand')) return true
  if (topic === '/planning/pos_cmd') return true
  return !!(
    message &&
    message.position &&
    (
      Object.prototype.hasOwnProperty.call(message, 'trajectory_flag') ||
      Object.prototype.hasOwnProperty.call(message, 'trajectory_id')
    )
  )
}

const getPositionCommandPoint = (message) => {
  const position = message?.position
  if (!position) return null

  const x = Number(position.x ?? 0)
  const y = Number(position.y ?? 0)
  const z = Number(position.z ?? 0)

  if (![x, y, z].every(Number.isFinite)) return null
  return new THREE.Vector3(x, y, z)
}

export function createPathLayer({ scene, visualizationObjects, displayConfigs, removeVisualization }) {
  const positionCommandPaths = new Map()

  const updatePath = (topic, message) => {
    // 路径可视化实现

    removeVisualization(topic)

    const points = []

    if (message.poses && message.poses.length > 0) {
      message.poses.forEach(pose => {
        points.push(new THREE.Vector3(
          pose.pose.position?.x || 0,
          pose.pose.position?.y || 0,
          pose.pose.position?.z || 0
        ))
      })
    }

    const displayConfig = displayConfigs.get(topic) || {}
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    const material = new THREE.LineBasicMaterial({
      color: displayConfig.color || 0x00ff00,
      linewidth: displayConfig.lineWidth || 2
    })
    const path = new THREE.Line(geometry, material)

    path.userData = { topic, messageType: 'nav_msgs/msg/Path' }

    scene.add(path)
    visualizationObjects.set(topic, path)
  }

  const updatePositionCommandPath = (topic, message, messageType = 'mars_quadrotor_msgs/msg/PositionCommand') => {
    const point = getPositionCommandPoint(message)
    if (!point) {
      console.warn('[Scene3D] Invalid PositionCommand message format:', {
        topic,
        keys: message ? Object.keys(message) : []
      })
      return
    }

    const points = positionCommandPaths.get(topic) || []
    const lastPoint = points[points.length - 1]
    if (!lastPoint || lastPoint.distanceTo(point) > 0.001) {
      points.push(point)
    }
    if (points.length > 1000) {
      points.splice(0, points.length - 1000)
    }
    positionCommandPaths.set(topic, points)

    removeVisualization(topic)

    const displayConfig = displayConfigs.get(topic) || {}
    const color = displayConfig.color || 0x00ff00
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    const material = new THREE.LineBasicMaterial({
      color,
      linewidth: displayConfig.lineWidth || 2,
      depthTest: false
    })
    const path = new THREE.Line(geometry, material)
    const currentPointGeometry = new THREE.SphereGeometry(displayConfig.pointSize || 0.12, 12, 12)
    const currentPointMaterial = new THREE.MeshBasicMaterial({ color, depthTest: false })
    const currentPoint = new THREE.Mesh(currentPointGeometry, currentPointMaterial)
    currentPoint.position.copy(point)

    const group = new THREE.Group()
    group.add(path)
    group.add(currentPoint)
    group.userData = { topic, messageType }
    group.renderOrder = 10

    scene.add(group)
    visualizationObjects.set(topic, group)
  }

  const configure = (object, nextConfig) => {
    const pathColor = nextConfig.color ? new THREE.Color(nextConfig.color) : null
    const applyPathMaterialConfig = (material) => {
      if (!material) return
      if (pathColor && material.color) {
        material.color = pathColor
      }
      if (nextConfig.lineWidth !== undefined && material.linewidth !== undefined) {
        material.linewidth = Number(nextConfig.lineWidth) || material.linewidth
      }
      material.needsUpdate = true
    }

    object.traverse?.((child) => applyPathMaterialConfig(child.material))
  }

  return {
    updatePath, updatePositionCommandPath, configure,
    forget: topic => positionCommandPaths.delete(topic),
    clear: () => positionCommandPaths.clear()
  }
}
