import { ref } from 'vue'
import { createNavigationPointer } from '../../utils/navigationPointer.js'
import { shouldUseNonTypingSelect } from '../../utils/inputCapabilities.js'
import { shouldHandleSceneShortcut } from '../../utils/sceneShortcuts.js'
import * as THREE from 'three'
import { systemMessage } from '../../composables/useSystemMessage.js'
import { disposeSceneObject } from '../core/resources.js'

const GOAL_COLOR = 0xfbbf24 // Warm aviation amber-gold
const GOAL_CORE_COLOR = 0xfde68a
const POSE_COLOR = 0x38bdf8 // Crisp telemetry cyan
const POSE_CORE_COLOR = 0xbae6fd

function buildReticleGroup(color) {
  const group = new THREE.Group()

  // Ground pulsing outer ring
  const outerRingGeo = new THREE.RingGeometry(0.46, 0.52, 48)
  const outerRingMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false
  })
  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat)
  outerRing.position.z = 0.016
  outerRing.renderOrder = 950
  group.add(outerRing)

  // Ground inner crisp ring
  const innerRingGeo = new THREE.RingGeometry(0.18, 0.22, 36)
  const innerRingMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false
  })
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat)
  innerRing.position.z = 0.017
  innerRing.renderOrder = 951
  group.add(innerRing)

  // 4 hairline crosshair ticks on the ground
  const tickPts = [
    new THREE.Vector3(-0.72, 0, 0.018), new THREE.Vector3(-0.34, 0, 0.018),
    new THREE.Vector3(0.34, 0, 0.018), new THREE.Vector3(0.72, 0, 0.018),
    new THREE.Vector3(0, -0.72, 0.018), new THREE.Vector3(0, -0.34, 0.018),
    new THREE.Vector3(0, 0.34, 0.018), new THREE.Vector3(0, 0.72, 0.018)
  ]
  const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts)
  const tickMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.75,
    depthTest: false
  })
  const ticks = new THREE.LineSegments(tickGeo, tickMat)
  ticks.renderOrder = 951
  group.add(ticks)

  // Center ground dot
  const dotGeo = new THREE.CircleGeometry(0.06, 20)
  const dotMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false
  })
  const dot = new THREE.Mesh(dotGeo, dotMat)
  dot.position.z = 0.019
  dot.renderOrder = 952
  group.add(dot)

  // Vertical altitude drop-column (from ground z=0.016 up to target z)
  const stemGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0.016),
    new THREE.Vector3(0, 0, 1.5)
  ])
  const stemMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.65,
    depthTest: false
  })
  const stem = new THREE.Line(stemGeo, stemMat)
  stem.renderOrder = 952
  group.add(stem)

  // Floating target-altitude ring
  const altRingGeo = new THREE.RingGeometry(0.24, 0.28, 36)
  const altRingMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false
  })
  const altRing = new THREE.Mesh(altRingGeo, altRingMat)
  altRing.position.z = 1.5
  altRing.renderOrder = 953
  group.add(altRing)

  group.userData = { outerRing, innerRing, ticks, dot, stem, altRing, color }
  return group
}

function buildGoalBeaconGroup(isPose = false) {
  const color = isPose ? POSE_COLOR : GOAL_COLOR
  const coreColor = isPose ? POSE_CORE_COLOR : GOAL_CORE_COLOR
  const group = new THREE.Group()
  group.userData.ignoreSelection = true

  // 1. Ground landing target reticle (always pinned to z=0)
  const base = buildReticleGroup(color)
  base.userData.outerRing.scale.set(1.12, 1.12, 1)
  group.add(base)

  // 2. Elevated waypoint assembly (translated to target.z, rotated by yaw)
  const headGroup = new THREE.Group()

  // Glowing waypoint ring at target altitude
  const haloGeo = new THREE.RingGeometry(0.26, 0.31, 40)
  const haloMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false
  })
  const halo = new THREE.Mesh(haloGeo, haloMat)
  halo.renderOrder = 960
  headGroup.add(halo)

  // Faceted diamond / octahedron beacon core
  const coreGeo = new THREE.OctahedronGeometry(0.14, 0)
  const coreMat = new THREE.MeshBasicMaterial({
    color: coreColor,
    transparent: true,
    opacity: 0.96,
    depthTest: false
  })
  const core = new THREE.Mesh(coreGeo, coreMat)
  core.renderOrder = 962
  headGroup.add(core)

  // Sleek directional heading arrow group (points along +X)
  const arrowGroup = new THREE.Group()
  const shaftMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    depthTest: false
  })
  const shaftGeo = new THREE.CylinderGeometry(0.028, 0.042, 1, 14)
  const shaft = new THREE.Mesh(shaftGeo, shaftMat)
  shaft.rotation.z = -Math.PI / 2
  shaft.renderOrder = 961
  arrowGroup.add(shaft)

  const tipGeo = new THREE.ConeGeometry(0.14, 0.38, 16)
  const tip = new THREE.Mesh(tipGeo, shaftMat)
  tip.rotation.z = -Math.PI / 2
  tip.renderOrder = 963
  arrowGroup.add(tip)

  // Subtle side chevron fin for aviation-style crispness
  const finGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.08, -0.22, 0),
    new THREE.Vector3(0.04, 0, 0),
    new THREE.Vector3(-0.08, 0.22, 0)
  ])
  const finMat = new THREE.LineBasicMaterial({
    color: coreColor,
    transparent: true,
    opacity: 0.88,
    depthTest: false
  })
  const fin = new THREE.Line(finGeo, finMat)
  fin.renderOrder = 963
  arrowGroup.add(fin)

  headGroup.add(arrowGroup)
  group.add(headGroup)

  group.userData = {
    ignoreSelection: true,
    base,
    headGroup,
    halo,
    core,
    arrowGroup,
    shaft,
    tip,
    fin,
    isPose,
    color
  }
  return group
}

export function createNavigation({
  containerRef, view, visualizationObjects, robot, emit, connectionStore, publisher,
  refreshPointClouds, addDebugInfo, checkSubscriptionStatus
}) {
  const { scene } = view
  const { publishGoalPose, publishPoseEstimate } = publisher
  const activeTool = ref('move')
  const activeToolLabel = ref('移动相机 (M)')
  const toolHint = ref('左键旋转 · 中键平移 · 滚轮缩放')
  const goalAltitude = ref(1.5)
  const hasGoalPreview = ref(false)
  const hoverCursor = ref({
    visible: false,
    dragging: false,
    x: 0,
    y: 0,
    z: 1.5,
    yawDeg: 0,
    screenX: 0,
    screenY: 0
  })

  let currentNavigationTool = 'move'
  let isDragging = false
  let dragStartPosition = null
  let dragCurrentPosition = null
  let previewBeacon = null
  let hoverReticle = null
  let goalPublishTopic = ''
  let selectedObject = null
  let selectionHelper = null
  let pulsePhase = 0

  const pointerRaycaster = (event) => {
    const raycaster = new THREE.Raycaster()
    raycaster.params.Points.threshold = 0.12
    const rect = containerRef.value.getBoundingClientRect()
    const mouse = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    )
    raycaster.setFromCamera(mouse, view.camera)
    return raycaster
  }

  const intersectGround = (event) => {
    if (!view.camera || !containerRef.value) return null
    const raycaster = pointerRaycaster(event)
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    const hit = new THREE.Vector3()
    return raycaster.ray.intersectPlane(groundPlane, hit) ? hit : null
  }

  const selectableRoot = (object) => {
    let root = object
    while (root?.parent && root.parent !== scene) root = root.parent
    if (!root?.visible || root.userData?.ignoreSelection) return null
    if (root === robot.robotModel) return root.visible ? root : null
    for (const visualizationObject of visualizationObjects.values()) {
      if (visualizationObject === root) return root
    }
    return null
  }

  const clearSelection = () => {
    selectedObject = null
    if (selectionHelper) {
      scene?.remove(selectionHelper)
      selectionHelper.geometry?.dispose()
      selectionHelper.material?.dispose()
      selectionHelper = null
    }
  }

  const clearSelectionFor = object => {
    if (selectedObject !== object) return
    clearSelection()
    emit('object-selected', null)
  }

  const selectObject = (intersection) => {
    const root = selectableRoot(intersection?.object)
    clearSelection()
    if (!root) {
      emit('object-selected', null)
      return
    }
    selectedObject = root
    selectionHelper = new THREE.BoxHelper(root, 0x00d4ff)
    selectionHelper.name = 'cloudtrace-selection-outline'
    selectionHelper.userData.ignoreSelection = true
    selectionHelper.material.depthTest = false
    selectionHelper.renderOrder = 1000
    scene.add(selectionHelper)
    emit('object-selected', {
      object: root,
      point: intersection.point,
      distance: intersection.distance
    })
  }

  const focusSelection = () => {
    if (!selectedObject || !view.camera || !view.controls) {
      systemMessage.info('请先使用选择工具选中对象')
      return false
    }
    const bounds = new THREE.Box3().setFromObject(selectedObject)
    if (bounds.isEmpty()) return false
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    const radius = Math.max(size.length() / 2, 0.5)
    const direction = view.camera.position.clone().sub(view.controls.target).normalize()
    view.controls.target.copy(center)

    if (view.camera.isOrthographicCamera) {
      view.camera.position.copy(center).add(direction.multiplyScalar(Math.max(radius * 2, 10)))
      view.camera.zoom = Math.max(0.1, Math.min(50, 8 / radius))
      view.camera.updateProjectionMatrix()
    } else {
      const distance = radius / Math.tan(THREE.MathUtils.degToRad(view.camera.fov / 2))
      view.camera.position.copy(center).add(direction.multiplyScalar(Math.max(distance * 1.35, 2)))
    }
    view.camera.lookAt(center)
    view.controls.update()
    return true
  }

  // ---- Hover Reticle (pre-click aiming aid) ----
  const hideHoverReticle = () => {
    if (hoverReticle) hoverReticle.visible = false
    hoverCursor.value = { ...hoverCursor.value, visible: false, dragging: false }
  }

  const ensureHoverReticle = (isPose) => {
    const color = isPose ? POSE_COLOR : GOAL_COLOR
    if (hoverReticle && hoverReticle.userData?.color !== color) {
      scene?.remove(hoverReticle)
      disposeSceneObject(hoverReticle)
      hoverReticle = null
    }
    if (!hoverReticle && scene) {
      hoverReticle = buildReticleGroup(color)
      hoverReticle.userData.ignoreSelection = true
      hoverReticle.visible = false
      scene.add(hoverReticle)
    }
    return hoverReticle
  }

  const updateReticleAltitude = (reticle, targetZ) => {
    if (!reticle?.userData) return
    const { stem, altRing } = reticle.userData
    const showAlt = targetZ > 0.05
    stem.visible = showAlt
    altRing.visible = showAlt
    if (!showAlt) return
    const attr = stem.geometry.getAttribute('position')
    attr.setXYZ(0, 0, 0, 0.016)
    attr.setXYZ(1, 0, 0, targetZ)
    attr.needsUpdate = true
    altRing.position.set(0, 0, targetZ)
  }

  const onPointerHoverMove = (event) => {
    if (currentNavigationTool !== '2d_goal' && currentNavigationTool !== '2d_pose') {
      if (hoverCursor.value.visible) hideHoverReticle()
      return
    }
    if (!containerRef.value || isDragging) return
    const hit = intersectGround(event)
    if (!hit) {
      hideHoverReticle()
      return
    }
    const isPose = currentNavigationTool === '2d_pose'
    const targetZ = isPose ? 0 : Math.max(0, Number(goalAltitude.value) || 0)
    const reticle = ensureHoverReticle(isPose)
    if (reticle) {
      reticle.position.set(hit.x, hit.y, 0)
      updateReticleAltitude(reticle, targetZ)
      reticle.visible = true
    }
    const rect = containerRef.value.getBoundingClientRect()
    hoverCursor.value = {
      visible: true,
      dragging: false,
      x: hit.x,
      y: hit.y,
      z: targetZ,
      yawDeg: 0,
      screenX: event.clientX - rect.left,
      screenY: event.clientY - rect.top
    }
  }

  const onPointerHoverLeave = () => {
    if (!isDragging) hideHoverReticle()
  }

  // ---- 3D Waypoint Beacon (drag preview & persistent active goal marker) ----
  const layoutPreviewBeacon = (position, yawRad, length = 1.45) => {
    if (!previewBeacon?.userData) return
    const { base, headGroup, arrowGroup, shaft, tip, fin } = previewBeacon.userData
    const z = Math.max(0, Number(position.z) || 0)
    previewBeacon.position.set(position.x, position.y, 0)
    updateReticleAltitude(base, z)

    headGroup.position.set(0, 0, z)
    headGroup.rotation.z = yawRad

    const arrowLen = Math.max(0.95, Math.min(length, 3.2))
    const shaftLen = Math.max(0.45, arrowLen - 0.34)
    shaft.scale.y = shaftLen
    shaft.position.set(shaftLen / 2, 0, 0)
    tip.position.set(shaftLen + 0.17, 0, 0)
    fin.position.set(shaftLen - 0.04, 0, 0)
    arrowGroup.visible = true
  }

  const ensurePreviewBeacon = (isPose = false) => {
    if (previewBeacon && previewBeacon.userData?.isPose !== isPose) {
      scene?.remove(previewBeacon)
      disposeSceneObject(previewBeacon)
      previewBeacon = null
    }
    if (!previewBeacon && scene) {
      previewBeacon = buildGoalBeaconGroup(isPose)
      scene.add(previewBeacon)
    }
    hasGoalPreview.value = Boolean(previewBeacon)
    return previewBeacon
  }

  const clearGoalPreview = () => {
    if (previewBeacon) {
      scene?.remove(previewBeacon)
      disposeSceneObject(previewBeacon)
      previewBeacon = null
    }
    hasGoalPreview.value = false
  }

  const setGoalAltitude = (z) => {
    const num = Number(z)
    goalAltitude.value = Number.isFinite(num) ? Math.max(0, Math.min(30, Number(num.toFixed(2)))) : 1.5
    if (hoverReticle?.visible && currentNavigationTool === '2d_goal') {
      updateReticleAltitude(hoverReticle, goalAltitude.value)
    }
    if (hoverCursor.value.visible && currentNavigationTool === '2d_goal') {
      hoverCursor.value = { ...hoverCursor.value, z: goalAltitude.value }
    }
  }

  // ---- Pointer Drag Lifecycle ----
  const onMouseDown = (event) => {
    if (event.button !== 0) return
    containerRef.value?.focus()

    if (currentNavigationTool === '2d_goal' || currentNavigationTool === '2d_pose') {
      const hit = intersectGround(event)
      if (!hit) return
      const isPose = currentNavigationTool === '2d_pose'
      const targetZ = isPose ? 0 : Math.max(0, Number(goalAltitude.value) || 0)
      isDragging = true
      hideHoverReticle()
      dragStartPosition = new THREE.Vector3(hit.x, hit.y, targetZ)
      dragCurrentPosition = dragStartPosition.clone()

      const beacon = ensurePreviewBeacon(isPose)
      if (beacon) layoutPreviewBeacon(dragStartPosition, 0, 1.35)

      const rect = containerRef.value.getBoundingClientRect()
      hoverCursor.value = {
        visible: true,
        dragging: true,
        x: hit.x,
        y: hit.y,
        z: targetZ,
        yawDeg: 0,
        screenX: event.clientX - rect.left,
        screenY: event.clientY - rect.top
      }
      event.preventDefault()
      return
    }

    if (currentNavigationTool === 'select') {
      const raycaster = pointerRaycaster(event)
      const intersects = raycaster.intersectObjects(
        scene.children.filter(child => child !== selectionHelper && child !== previewBeacon && child !== hoverReticle),
        true
      )
      selectObject(intersects.find(hit => selectableRoot(hit.object)))
      event.preventDefault()
    }
  }

  const onMouseMove = (event) => {
    if (!isDragging || (currentNavigationTool !== '2d_goal' && currentNavigationTool !== '2d_pose')) return
    event.preventDefault()
    const hit = intersectGround(event)
    if (!hit || !dragStartPosition) return

    dragCurrentPosition = new THREE.Vector3(hit.x, hit.y, dragStartPosition.z)
    const dx = dragCurrentPosition.x - dragStartPosition.x
    const dy = dragCurrentPosition.y - dragStartPosition.y
    const dist = Math.hypot(dx, dy)
    const yaw = dist > 0.08 ? Math.atan2(dy, dx) : 0
    const isPose = currentNavigationTool === '2d_pose'

    const beacon = ensurePreviewBeacon(isPose)
    if (beacon) layoutPreviewBeacon(dragStartPosition, yaw, dist > 0.08 ? dist : 1.35)

    const rect = containerRef.value.getBoundingClientRect()
    hoverCursor.value = {
      visible: true,
      dragging: true,
      x: dragStartPosition.x,
      y: dragStartPosition.y,
      z: dragStartPosition.z,
      yawDeg: Math.round((yaw * 180) / Math.PI),
      screenX: event.clientX - rect.left,
      screenY: event.clientY - rect.top
    }
  }

  const onMouseUp = () => {
    if (!isDragging || (currentNavigationTool !== '2d_goal' && currentNavigationTool !== '2d_pose')) return
    isDragging = false
    const start = dragStartPosition
    const current = dragCurrentPosition
    dragStartPosition = null
    dragCurrentPosition = null
    hideHoverReticle()

    if (!start || !current) return
    const dx = current.x - start.x
    const dy = current.y - start.y
    const dist = Math.hypot(dx, dy)
    const yaw = dist > 0.1 ? Math.atan2(dy, dx) : 0
    const yawDeg = Number(((yaw * 180) / Math.PI).toFixed(1))

    const orientation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), yaw)
    const isPose = currentNavigationTool === '2d_pose'

    if (isPose) {
      clearGoalPreview()
      publishPoseEstimate(start, {
        x: orientation.x, y: orientation.y, z: orientation.z, w: orientation.w
      })
    } else {
      // Keep the crisp 3D waypoint beacon persistent after publishing!
      const beacon = ensurePreviewBeacon(false)
      if (beacon) layoutPreviewBeacon(start, yaw, 1.45)
      emit('goal-selected', {
        x: Number(start.x.toFixed(2)),
        y: Number(start.y.toFixed(2)),
        z: Number(start.z.toFixed(2)),
        yaw: yawDeg
      })
      publishGoalPose(start, {
        x: orientation.x, y: orientation.y, z: orientation.z, w: orientation.w
      }, goalPublishTopic)
    }

    setNavigationTool('move')
  }

  const navigationPointer = createNavigationPointer({
    onStart: (event) => {
      if (!view.camera || !scene || event.target !== view.renderer?.domElement || currentNavigationTool === 'move') return false
      onMouseDown(event)
      return isDragging
    },
    onMove: onMouseMove,
    canFinish: (event) => {
      const rect = containerRef.value?.getBoundingClientRect()
      return rect && event.clientX >= rect.left && event.clientX <= rect.right &&
        event.clientY >= rect.top && event.clientY <= rect.bottom
    },
    onEnd: (event) => {
      onMouseMove(event)
      onMouseUp()
    },
    onCancel: () => {
      isDragging = false
      dragStartPosition = null
      dragCurrentPosition = null
      hideHoverReticle()
      if (currentNavigationTool === '2d_pose') clearGoalPreview()
    }
  })

  const onKeyDown = (event) => {
    const isNavigationActive = currentNavigationTool === '2d_goal' || currentNavigationTool === '2d_pose'
    const isSceneFocused = document.activeElement === containerRef.value ||
      containerRef.value?.contains(document.activeElement)

    if (shouldHandleSceneShortcut(event, isSceneFocused, isNavigationActive)) {
      switch (event.key.toLowerCase()) {
        case 'escape':
          event.preventDefault()
          if (isNavigationActive) cancelNavigationSelection()
          else setNavigationTool('move')
          break
        case 'm':
          event.preventDefault()
          setNavigationTool('move')
          break
        case 's':
          event.preventDefault()
          setNavigationTool('select')
          break
        case 'g':
          event.preventDefault()
          setNavigationTool('2d_goal')
          break
        case 'p':
          event.preventDefault()
          setNavigationTool('2d_pose')
          break
        case 'f':
          event.preventDefault()
          focusSelection()
          break
        case 'd':
          if (import.meta.env.DEV) addDebugInfo()
          break
        case 'r':
          event.preventDefault()
          refreshPointClouds()
          break
        case 'c':
          if (import.meta.env.DEV) checkSubscriptionStatus()
          break
      }
    }
  }

  const focusScene = () => containerRef.value?.focus({ preventScroll: true })
  const focusSceneCanvas = (event) => {
    if (event.target === view.renderer?.domElement) focusScene()
  }

  const setGoalTopic = (topicName) => {
    goalPublishTopic = typeof topicName === 'string' ? topicName.trim() : ''
  }

  const setNavigationTool = (tool) => {
    if (connectionStore.capabilities?.read_only !== false && ['2d_goal', '2d_pose'].includes(tool)) {
      systemMessage.warning('当前 v2 服务仅支持只读显示')
      return
    }
    navigationPointer.cancel()
    const touchInput = shouldUseNonTypingSelect()
    const nextTool = tool === 'none' ? 'move' : tool
    const supportedTools = ['move', 'select', '2d_goal', '2d_pose']
    currentNavigationTool = supportedTools.includes(nextTool) ? nextTool : 'move'
    activeTool.value = currentNavigationTool

    isDragging = false
    dragStartPosition = null
    dragCurrentPosition = null
    hideHoverReticle()

    if (view.controls) {
      view.controls.enabled = currentNavigationTool === 'move'
    }

    if (containerRef.value) {
      containerRef.value.focus()
      switch (currentNavigationTool) {
        case 'move':
          activeToolLabel.value = '移动相机 (M)'
          toolHint.value = touchInput ? '单指旋转 · 双指平移 / 缩放' : '左键旋转 · 中键平移 · 滚轮缩放'
          containerRef.value.style.cursor = 'grab'
          break
        case 'select':
          activeToolLabel.value = '选择 (S)'
          toolHint.value = '单击选中对象 · F 聚焦选中对象 · Esc 返回移动相机'
          containerRef.value.style.cursor = 'default'
          break
        case '2d_goal':
          activeToolLabel.value = '2D 目标'
          toolHint.value = touchInput ? '点选位置并拖动方向' : '左键点选并拖拽方向'
          containerRef.value.style.cursor = 'crosshair'
          break
        case '2d_pose':
          activeToolLabel.value = '2D 位姿估计'
          toolHint.value = touchInput ? '点选位置并拖动方向' : '左键点选并拖拽方向'
          containerRef.value.style.cursor = 'copy'
          break
        default:
          containerRef.value.style.cursor = 'default'
      }
    }
    emit('tool-change', currentNavigationTool)
  }

  const cancelNavigationSelection = () => {
    clearGoalPreview()
    isDragging = false
    dragStartPosition = null
    dragCurrentPosition = null
    hideHoverReticle()
    setNavigationTool('move')
    systemMessage.info('已取消目标点选择')
  }

  const normalizeGoalInput = (goal) => ({
    x: Number(goal?.x) || 0,
    y: Number(goal?.y) || 0,
    z: Number(goal?.z) || 0,
    yaw: Number(goal?.yaw) || 0
  })

  const yawToQuat = (yawDeg) => {
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      (Number(yawDeg) || 0) * Math.PI / 180
    )
    return { x: q.x, y: q.y, z: q.z, w: q.w }
  }

  const previewGoalPoseFromInput = (goal) => {
    if (!scene) return
    const nextGoal = normalizeGoalInput(goal)
    setGoalAltitude(nextGoal.z > 0 ? nextGoal.z : goalAltitude.value)
    const position = new THREE.Vector3(nextGoal.x, nextGoal.y, nextGoal.z)
    const yawRad = nextGoal.yaw * Math.PI / 180
    const beacon = ensurePreviewBeacon(false)
    if (beacon) layoutPreviewBeacon(position, yawRad, 1.45)
  }

  const publishGoalPoseFromInput = (goal, topicName = '') => {
    const nextGoal = normalizeGoalInput(goal)
    const position = new THREE.Vector3(nextGoal.x, nextGoal.y, nextGoal.z)
    previewGoalPoseFromInput(nextGoal)
    return publishGoalPose(position, yawToQuat(nextGoal.yaw), topicName)
  }

  const updateSelection = (deltaMs = 16) => {
    selectionHelper?.update()
    pulsePhase += Math.max(0, deltaMs) * 0.0042
    const scalePulse = 0.96 + 0.16 * (0.5 + 0.5 * Math.sin(pulsePhase))
    const opacityPulse = 0.36 + 0.44 * (0.5 + 0.5 * Math.cos(pulsePhase))

    if (hoverReticle?.visible && hoverReticle.userData?.outerRing) {
      hoverReticle.userData.outerRing.scale.set(scalePulse, scalePulse, 1)
      hoverReticle.userData.outerRing.material.opacity = opacityPulse
    }
    if (previewBeacon?.userData?.base?.userData?.outerRing) {
      const outer = previewBeacon.userData.base.userData.outerRing
      outer.scale.set(1.06 * scalePulse, 1.06 * scalePulse, 1)
      outer.material.opacity = opacityPulse
    }
    if (previewBeacon?.userData?.core) {
      previewBeacon.userData.core.rotation.z = pulsePhase * 0.45
    }
  }

  const dispose = () => {
    window.removeEventListener('keydown', onKeyDown)
    navigationPointer.cancel()
    clearGoalPreview()
    if (hoverReticle) {
      scene?.remove(hoverReticle)
      disposeSceneObject(hoverReticle)
      hoverReticle = null
    }
    clearSelection()
  }

  return {
    activeTool, activeToolLabel, toolHint, goalAltitude, hasGoalPreview, hoverCursor,
    navigationPointer, focusSelection, setGoalAltitude, clearGoalPreview,
    onPointerHoverMove, onPointerHoverLeave,
    setNavigationTool, setGoalTopic, cancelNavigationSelection,
    previewGoalPoseFromInput, publishGoalPoseFromInput,
    focusScene, focusSceneCanvas, onKeyDown, clearSelectionFor,
    updateSelection, dispose
  }
}
