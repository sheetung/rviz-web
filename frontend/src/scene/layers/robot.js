import * as THREE from 'three'
import { poseDampingAlpha } from '../../utils/poseSmoothing.js'

export function createRobotLayer(
  { scene, visualizationObjects, removeVisualization }, frames, clearSelectionFor
) {
  let positionOdomTopic = ''
  const positionSettings = {
    showRobotModel: false,
    showTrajectory: true,
    trajectoryLength: 100
  }

  // 轨迹记录（用于里程计）
  const trajectoryPoints = []
  const robotPoseTarget = {
    position: new THREE.Vector3(),
    orientation: new THREE.Quaternion()
  }
  let robotPoseInitialized = false
  let lastRobotPoseUpdate = 0
  const ROBOT_POSITION_SMOOTHING_MS = 70
  const ROBOT_ORIENTATION_SMOOTHING_MS = 85
  const ROBOT_POSE_RECONNECT_SNAP_MS = 5000

  const updateGlobalTrajectory = () => {

    const existingTrajectory = scene.children.find(
      child => child.userData?.type === 'global_trajectory'
    )
    if (trajectoryPoints.length < 2) {
      if (existingTrajectory) existingTrajectory.visible = false
      return
    }

    const geometry = new THREE.BufferGeometry().setFromPoints(trajectoryPoints)
    if (existingTrajectory) {
      existingTrajectory.geometry?.dispose()
      existingTrajectory.geometry = geometry
      existingTrajectory.visible = positionSettings.showTrajectory
      return
    }

    const material = new THREE.LineBasicMaterial({
      color: 0xff0000,
      transparent: false,
      linewidth: 6
    })
    const trajectoryLine = new THREE.Line(geometry, material)
    trajectoryLine.userData = { type: 'global_trajectory' }
    trajectoryLine.visible = positionSettings.showTrajectory
    scene.add(trajectoryLine)
  }
  let robotModel = null
  let altitudeDropGroup = null
  let altitudeLine = null
  let groundRing = null
  let groundDot = null
  let pulsePhase = 0

  const createAltitudeDropVisual = () => {
    altitudeDropGroup = new THREE.Group()
    altitudeDropGroup.userData = { type: 'uav_altitude_drop' }
    altitudeDropGroup.visible = false

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 1)
    ])
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55
    })
    altitudeLine = new THREE.Line(lineGeo, lineMat)
    altitudeDropGroup.add(altitudeLine)

    const ringGeo = new THREE.RingGeometry(0.28, 0.34, 48)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false
    })
    groundRing = new THREE.Mesh(ringGeo, ringMat)
    groundRing.position.z = 0.012
    altitudeDropGroup.add(groundRing)

    const dotGeo = new THREE.CircleGeometry(0.06, 20)
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    })
    groundDot = new THREE.Mesh(dotGeo, dotMat)
    groundDot.position.z = 0.014
    altitudeDropGroup.add(groundDot)

    scene.add(altitudeDropGroup)
  }

  const updateAltitudeDrop = (deltaMs) => {
    if (!altitudeDropGroup || !robotModel) return
    const show = robotModel.visible && robotPoseInitialized && Math.abs(robotModel.position.z) > 0.08
    altitudeDropGroup.visible = show
    if (!show) return
    const { x, y, z } = robotModel.position
    const attr = altitudeLine.geometry.getAttribute('position')
    attr.setXYZ(0, x, y, 0.012)
    attr.setXYZ(1, x, y, z)
    attr.needsUpdate = true
    groundRing.position.set(x, y, 0.012)
    groundDot.position.set(x, y, 0.014)
    pulsePhase += deltaMs * 0.004
    const s = 0.9 + 0.25 * (0.5 + 0.5 * Math.sin(pulsePhase))
    groundRing.scale.set(s, s, 1)
    groundRing.material.opacity = 0.28 + 0.28 * (0.5 + 0.5 * Math.cos(pulsePhase))
  }

  const createRobotModel = () => {
    try {
      robotModel = new THREE.Group()

      const bodyMaterial = new THREE.MeshLambertMaterial({ color: 0x2e7d32 })
      const armMaterial = new THREE.MeshLambertMaterial({ color: 0x455a64 })
      const rotorMaterial = new THREE.MeshLambertMaterial({ color: 0x90a4ae, transparent: true, opacity: 0.75 })
      const frontRotorMaterial = new THREE.MeshLambertMaterial({ color: 0xff0000, transparent: true, opacity: 0.75 })
      const lidarMaterial = new THREE.MeshLambertMaterial({ color: 0x1e88e5 })
      // Central UAV body, slightly flattened for a clear top-down silhouette.
      const bodyGeometry = new THREE.BoxGeometry(0.55, 0.42, 0.16)
      const body = new THREE.Mesh(bodyGeometry, bodyMaterial)
      body.position.set(0, 0, 0.02)
      robotModel.add(body)

      // X frame: two diagonal arms for a quadrotor top-down silhouette.
      const armGeometry = new THREE.BoxGeometry(1.65, 0.08, 0.06)
      const armA = new THREE.Mesh(armGeometry, armMaterial)
      const armB = new THREE.Mesh(armGeometry, armMaterial)
      armA.position.set(0, 0, 0.02)
      armB.position.set(0, 0, 0.02)
      armA.rotation.z = Math.PI / 4
      armB.rotation.z = -Math.PI / 4
      robotModel.add(armA)
      robotModel.add(armB)

      // Horizontal discs represent the combined motors and propellers.
      const rotorGeometry = new THREE.CylinderGeometry(0.32, 0.32, 0.035, 40)
      const rotorOffset = 0.58
      const rotorPositions = [
        { x: rotorOffset, y: rotorOffset },
        { x: rotorOffset, y: -rotorOffset },
        { x: -rotorOffset, y: rotorOffset },
        { x: -rotorOffset, y: -rotorOffset }
      ]

      rotorPositions.forEach(pos => {
        const isFrontRotor = pos.x > 0
        const material = isFrontRotor ? frontRotorMaterial : rotorMaterial
        const rotor = new THREE.Mesh(rotorGeometry, material)
        rotor.position.set(pos.x, pos.y, 0.04)
        rotor.rotation.x = Math.PI / 2
        robotModel.add(rotor)
      })

      // Small cylinder on top representing the LiDAR.
      const lidarGeometry = new THREE.CylinderGeometry(0.12, 0.12, 0.12, 32)
      const lidar = new THREE.Mesh(lidarGeometry, lidarMaterial)
      lidar.position.set(0, 0, 0.14)
      lidar.rotation.x = Math.PI / 2
      robotModel.add(lidar)

      const robotAxes = new THREE.AxesHelper(0.45)
      robotAxes.position.set(0, 0, 0.16)
      robotModel.add(robotAxes)

      robotModel.position.set(0, 0, 0)
      robotModel.scale.set(0.5, 0.5, 0.5)
      robotModel.userData = {
        type: 'uav',
        lastUpdate: Date.now()
      }
      robotModel.visible = positionSettings.showRobotModel === true

      scene.add(robotModel)
      createAltitudeDropVisual()
    } catch (error) {
      console.warn('Failed to create UAV model:', error)
    }
  }

  const updateRobotPosition = (position, orientation = null) => {
    if (!robotModel) return

    try {
      // 更新位置
      // X: 水平 (前后), Y: 水平 (左右), Z: 高度
      const x = Number(position.x ?? 0)
      const y = Number(position.y ?? 0)
      const z = Number(position.z ?? 0)

      robotPoseTarget.position.set(x, y, z)

      // 更新方向，归一化有效四元数
      if (orientation) {
        robotPoseTarget.orientation.set(
          Number(orientation.x ?? 0),
          Number(orientation.y ?? 0),
          Number(orientation.z ?? 0),
          Number(orientation.w ?? 1)
        )
        if (robotPoseTarget.orientation.lengthSq() > 0) {
          robotPoseTarget.orientation.normalize()
        } else {
          robotPoseTarget.orientation.identity()
        }
      } else if (!robotPoseInitialized) {
        robotPoseTarget.orientation.copy(robotModel.quaternion)
      }

      const now = performance.now()
      if (!robotPoseInitialized || now - lastRobotPoseUpdate > ROBOT_POSE_RECONNECT_SNAP_MS) {
        robotModel.position.copy(robotPoseTarget.position)
        robotModel.quaternion.copy(robotPoseTarget.orientation)
        robotPoseInitialized = true
      }
      lastRobotPoseUpdate = now
      robotModel.userData.lastUpdate = Date.now()

      // 创建轨迹点（基于机器人位置更新）
      if (positionSettings.showTrajectory) {
        const currentPos = new THREE.Vector3(x, y, z)

        // 只在位置变化超过阈值时添加轨迹点
        if (trajectoryPoints.length === 0 ||
            trajectoryPoints[trajectoryPoints.length - 1].distanceTo(currentPos) > 0.1) {
          trajectoryPoints.push(currentPos)

          // 限制轨迹点数量（由控制面板传入，范围10~100）
          const maxLen = Math.max(10, Math.min(100, positionSettings.trajectoryLength || 100))
          if (trajectoryPoints.length > maxLen) {
            trajectoryPoints.shift()
          }

          // 创建或更新轨迹线
          updateGlobalTrajectory()
        }
      }

    } catch (error) {
      console.warn('更新机器人位置失败:', error)
    }
  }

  const updateRobotPoseAnimation = (deltaMilliseconds) => {
    if (!robotModel || !robotPoseInitialized) {
      if (altitudeDropGroup) altitudeDropGroup.visible = false
      return
    }

    const positionAlpha = poseDampingAlpha(deltaMilliseconds, ROBOT_POSITION_SMOOTHING_MS)
    const orientationAlpha = poseDampingAlpha(deltaMilliseconds, ROBOT_ORIENTATION_SMOOTHING_MS)
    robotModel.position.lerp(robotPoseTarget.position, positionAlpha)
    robotModel.quaternion.slerp(robotPoseTarget.orientation, orientationAlpha)
    updateAltitudeDrop(deltaMilliseconds)
  }

  const setRobotModelVisible = (visible) => {
    const nextVisible = visible === true
    positionSettings.showRobotModel = nextVisible
    if (!robotModel) return
    robotModel.visible = nextVisible
    if (!nextVisible) clearSelectionFor(robotModel)
  }

  const resetTrajectory = () => {
    robotPoseInitialized = false
    lastRobotPoseUpdate = 0
    if (altitudeDropGroup) altitudeDropGroup.visible = false
    trajectoryPoints.length = 0
    const trajectoryLine = scene?.children.find(
      child => child.userData?.type === 'global_trajectory'
    )
    if (trajectoryLine) {
      scene.remove(trajectoryLine)
      trajectoryLine.geometry?.dispose()
      trajectoryLine.material?.dispose()
    }
  }

  const setPositionOdomTopic = topic => {
    const nextTopic = typeof topic === 'string' ? topic.trim() : ''
    if (nextTopic !== positionOdomTopic) resetTrajectory()
    positionOdomTopic = nextTopic
    if (robotModel) robotModel.visible = !!nextTopic && positionSettings.showRobotModel
  }

  // The selected odometry drives the model, not a second arrow on top of it.
  const updateOdometry = (topic, message) => {
    if (topic !== positionOdomTopic) return
    const pose = message?.pose?.pose
    if (!pose?.position) return
    const result = frames.transformPoseToFixed(topic, message, pose.position, pose.orientation)
    if (result) updateRobotPosition(result.position, result.orientation)
  }

  const updatePoseStamped = (topic, message) => {

    try {
      removeVisualization(topic)

      if (!message.pose || !message.pose.position) {
        console.warn('Invalid pose stamped message format')
        return
      }

      const position = message.pose.position
      const orientation = message.pose.orientation

      if (topic === positionOdomTopic) {
        updateRobotPosition(position, orientation)
      }

      // 创建位置指示器（坐标轴）
      const axesHelper = new THREE.AxesHelper(1)
      axesHelper.position.set(position.x, position.y, position.z)

      if (orientation) {
        axesHelper.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w)
      }

      axesHelper.userData = {
        topic,
        messageType: 'geometry_msgs/msg/PoseStamped',
        position: { x: position.x, y: position.y, z: position.z }
      }

      scene.add(axesHelper)
      visualizationObjects.set(topic, axesHelper)

    } catch (error) {
      console.error('Error updating pose stamped:', error)
    }
  }

  const updatePoseWithCovarianceStamped = (topic, message) => {

    try {
      removeVisualization(topic)

      if (!message.pose || !message.pose.pose || !message.pose.pose.position) {
        console.warn('Invalid pose with covariance message format')
        return
      }

      const position = message.pose.pose.position
      const orientation = message.pose.pose.orientation
      const covariance = message.pose.covariance

      // 创建位置指示器
      const axesHelper = new THREE.AxesHelper(1)
      axesHelper.position.set(position.x, position.y, position.z)

      if (orientation) {
        axesHelper.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w)
      }

      // 创建协方差椭圆（显示不确定性）
      let uncertaintyEllipse = null
      if (covariance && covariance.length >= 36) {
        // 提取XY平面的协方差
        const cov_xx = covariance[0]   // 第1行第1列
        const cov_yy = covariance[7]   // 第2行第2列
        const cov_xy = covariance[1]   // 第1行第2列

        // 计算椭圆参数
        const trace = cov_xx + cov_yy
        const det = cov_xx * cov_yy - cov_xy * cov_xy

        if (det > 0 && trace > 0) {
          const lambda1 = (trace + Math.sqrt(Math.max(0, trace * trace - 4 * det))) / 2
          const lambda2 = (trace - Math.sqrt(Math.max(0, trace * trace - 4 * det))) / 2

          const a = Math.sqrt(Math.abs(lambda1)) * 2  // 95%置信间隔
          const b = Math.sqrt(Math.abs(lambda2)) * 2

          // 创建椭圆几何体
          const ellipseGeometry = new THREE.RingGeometry(0, Math.max(a, b), 32)
          const ellipseMaterial = new THREE.MeshBasicMaterial({
            color: 0xff0000,
            transparent: true,
            opacity: 0.3,
            side: THREE.DoubleSide
          })
          uncertaintyEllipse = new THREE.Mesh(ellipseGeometry, ellipseMaterial)
          uncertaintyEllipse.position.set(position.x, position.y, position.z + 0.01)
          uncertaintyEllipse.scale.set(a/Math.max(a,b), b/Math.max(a,b), 1)

          // 旋转椭圆到正确方向
          if (cov_xy !== 0) {
            const angle = 0.5 * Math.atan2(2 * cov_xy, cov_xx - cov_yy)
            uncertaintyEllipse.rotateZ(angle)
          }
        }
      }

      // 组合所有元素
      const group = new THREE.Group()
      group.add(axesHelper)
      if (uncertaintyEllipse) {
        group.add(uncertaintyEllipse)
      }

      group.userData = {
        topic,
        messageType: 'geometry_msgs/msg/PoseWithCovarianceStamped',
        position: { x: position.x, y: position.y, z: position.z },
        hasCovariance: uncertaintyEllipse !== null
      }

      scene.add(group)
      visualizationObjects.set(topic, group)

    } catch (error) {
      console.error('Error updating pose with covariance:', error)
    }
  }

  const configure = settings => {
    if (settings.showRobotModel !== undefined) setRobotModelVisible(settings.showRobotModel)
    if (settings.showTrajectory !== undefined) {
      positionSettings.showTrajectory = settings.showTrajectory === true
    }
    if (settings.trajectoryLength !== undefined) {
      const length = Math.max(10, Math.min(100, settings.trajectoryLength))
      positionSettings.trajectoryLength = length
      if (trajectoryPoints.length > length) trajectoryPoints.splice(0, trajectoryPoints.length - length)
    }
    updateGlobalTrajectory()
  }

  return {
    get robotModel() { return robotModel },
    createRobotModel, updateRobotPoseAnimation, updateOdometry, updatePoseStamped,
    updatePoseWithCovarianceStamped, setRobotModelVisible, setPositionOdomTopic,
    configure, resetTrajectory
  }
}
