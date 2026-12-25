import * as THREE from 'three'
import { systemMessage } from '../../composables/useSystemMessage.js'

export function createLaserLayer({ scene, visualizationObjects, removeVisualization, setDisplayStatus }) {
  let firstScan = true

  return function updateLaserScan(topic, message) {
    const { ranges, angle_min: start, angle_increment: increment, range_min: min = 0, range_max: max = 100 } = message
    removeVisualization(topic)
    if ((!Array.isArray(ranges) && !ArrayBuffer.isView(ranges)) ||
        !Number.isFinite(start) || !Number.isFinite(increment)) {
      setDisplayStatus(topic, '激光雷达消息格式无效')
      return
    }

    const positions = []
    const linePositions = []
    for (let i = 0; i < ranges.length; i++) {
      // Missing returns (including JSON null) still occupy an angular slot.
      const range = ranges[i]
      if (!Number.isFinite(range) || range < min || range > max) continue
      const angle = start + i * increment
      const x = range * Math.cos(angle)
      const y = range * Math.sin(angle)
      positions.push(x, y, 0)
      linePositions.push(0, 0, 0, x, y, 0)
    }

    if (!positions.length) {
      setDisplayStatus(topic, '', '当前扫描无有效点')
      return
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))

    const pointMaterial = new THREE.PointsMaterial({
      size: 0.15,
      sizeAttenuation: false,  // 不根据距离缩放，保持固定大小
      alphaTest: 0.5
    })

    const laserPoints = new THREE.Points(geometry, pointMaterial)
    laserPoints.userData = {
      topic,
      messageType: 'sensor_msgs/msg/LaserScan',
      type: 'laser_points',
      pointCount: positions.length / 3
    }
    const lineGeometry = new THREE.BufferGeometry()
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3))

    const lineMaterial = new THREE.LineBasicMaterial({
      color: 0x00ff00,
      opacity: 0.3,
      transparent: true
    })

    const laserLines = new THREE.LineSegments(lineGeometry, lineMaterial)
    laserLines.userData = {
      topic,
      messageType: 'sensor_msgs/msg/LaserScan',
      type: 'laser_lines',
      pointCount: positions.length / 3
    }

    // A scan is one display: rays and returns share a transform and lifetime.
    laserPoints.add(laserLines)
    scene.add(laserPoints)
    visualizationObjects.set(topic, laserPoints)
    if (firstScan) {
      systemMessage.success(`激光雷达 ${topic} 显示成功: ${positions.length / 3} 个点`)
      firstScan = false
    }
  }
}
