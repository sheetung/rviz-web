import { ref } from 'vue'
import { createNavigationPointer } from '../../utils/navigationPointer.js'
import { shouldUseNonTypingSelect } from '../../utils/inputCapabilities.js'
import { shouldHandleSceneShortcut } from '../../utils/sceneShortcuts.js'
import * as THREE from 'three'
import { systemMessage } from '../../composables/useSystemMessage.js'
import { disposeSceneObject } from '../core/resources.js'

export function createNavigation({
  containerRef, view, visualizationObjects, robot, emit, connectionStore, publisher,
  refreshPointClouds, addDebugInfo, checkSubscriptionStatus
}) {
  const { scene } = view
  const { publishGoalPose, publishPoseEstimate } = publisher
  const activeTool = ref('move')
  const activeToolLabel = ref('移动相机 (M)')
  const toolHint = ref('左键旋转 · 中键平移 · 滚轮缩放')
  let currentNavigationTool = 'move'
  let isDragging = false
  let dragStartPosition = null
  let dragCurrentPosition = null
  let previewArrow = null
  let goalPublishTopic = ''
  let selectedObject = null
  let selectionHelper = null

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

  const selectableRoot = (object) => {
    let root = object
    while (root?.parent && root.parent !== scene) root = root.parent
    if (!root?.visible) return null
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

  /**
   * 鼠标点击事件
   */
  const onMouseDown = (event) => {
    if (event.button === 0) { // 左键点击
      containerRef.value?.focus()
      const raycaster = pointerRaycaster(event)

      // 检查是否使用导航工具
      if (currentNavigationTool === '2d_goal' || currentNavigationTool === '2d_pose') {
        // 与地面相交检测（假设地面在z=0平面）
        const groundPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
        const intersection = new THREE.Vector3()
        if (raycaster.ray.intersectPlane(groundPlane, intersection)) {
          // 开始拖拽以设置方向
          isDragging = true
          dragStartPosition = intersection.clone()
          dragCurrentPosition = intersection.clone()
          event.preventDefault()
        }
        return
      }

      if (currentNavigationTool === 'select') {
        const intersects = raycaster.intersectObjects(
          scene.children.filter(child => child !== selectionHelper && child !== previewArrow),
          true
        )
        selectObject(intersects.find(hit => selectableRoot(hit.object)))
        event.preventDefault()
      }
    }
  }

  /**
   * 鼠标移动事件
   */
  const onMouseMove = (event) => {
    if (isDragging && (currentNavigationTool === '2d_goal' || currentNavigationTool === '2d_pose')) {
      event.preventDefault()

      const raycaster = pointerRaycaster(event)

      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
      const intersection = new THREE.Vector3()
      if (raycaster.ray.intersectPlane(groundPlane, intersection)) {
        dragCurrentPosition = intersection.clone()

        // 计算方向并更新预览箭头
        if (dragStartPosition) {
          const direction = new THREE.Vector2(
            dragCurrentPosition.x - dragStartPosition.x,
            dragCurrentPosition.y - dragStartPosition.y
          )

          // 只有在拖拽了足够距离时才显示箭头
          if (direction.length() > 0.1) {
            if (!previewArrow) {
              createPreviewArrow(dragStartPosition, direction)
            } else {
              updatePreviewArrow(dragStartPosition, direction)
            }
          }
        }
      }
    }
  }

  /**
   * 鼠标释放事件
   */
  const onMouseUp = () => {
    if (isDragging && (currentNavigationTool === '2d_goal' || currentNavigationTool === '2d_pose')) {
      isDragging = false

      // 清除预览箭头
      clearPreviewArrow()

      if (dragStartPosition && dragCurrentPosition) {
        // 计算方向
        const direction = new THREE.Vector2(
          dragCurrentPosition.x - dragStartPosition.x,
          dragCurrentPosition.y - dragStartPosition.y
        )

        // 只有在拖拽了足够距离时才发布消息
        if (direction.length() > 0.1) {
          // 计算角度（从拖拽方向）
          const yaw = Math.atan2(direction.y, direction.x)

          // 创建四元数
          const orientation = new THREE.Quaternion()
          orientation.setFromAxisAngle(new THREE.Vector3(0, 0, 1), yaw)

          // 发布导航消息
          handleNavigationToolClick(dragStartPosition, {
            x: orientation.x,
            y: orientation.y,
            z: orientation.z,
            w: orientation.w
          })
        } else {
          // 如果拖拽距离太短，使用默认方向
          handleNavigationToolClick(dragStartPosition, { x: 0, y: 0, z: 0, w: 1 })
        }
      }

      dragStartPosition = null
      dragCurrentPosition = null
    }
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
      clearPreviewArrow()
    }
  })

  /**
   * 场景快捷键
   */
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

    clearPreviewArrow()
    isDragging = false
    dragStartPosition = null
    dragCurrentPosition = null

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
          activeToolLabel.value = '2D 目标 (G)'
          toolHint.value = touchInput ? '按下选位置，拖动设方向，松开发布 · 双指取消' : '左键按下选位置，拖动设方向，松开发布 · Esc 取消'
          containerRef.value.style.cursor = 'crosshair'
          break
        case '2d_pose':
          activeToolLabel.value = '2D 位姿估计 (P)'
          toolHint.value = touchInput ? '按下选位置，拖动设方向，松开发布 · 双指取消' : '左键按下选位置，拖动设方向，松开发布 · Esc 取消'
          containerRef.value.style.cursor = 'copy'
          break
        default:
          containerRef.value.style.cursor = 'default'
      }
    }
    emit('tool-change', currentNavigationTool)
  }

  const cancelNavigationSelection = () => {
    clearPreviewArrow()
    isDragging = false
    dragStartPosition = null
    dragCurrentPosition = null
    setNavigationTool('move')
    systemMessage.info('已取消本次目标点')
  }

  const getPreviewArrowLength = (direction) => {
    return Math.max(0.8, Math.min(direction.length(), 3.0))
  }

  const layoutPreviewArrow = (position, direction) => {
    if (!previewArrow) return

    const length = getPreviewArrowLength(direction)
    const shaftLength = Math.max(0.35, length - 0.28)
    const angle = Math.atan2(direction.y, direction.x)
    const shaft = previewArrow.userData.shaft
    const arrowHead = previewArrow.userData.arrowHead

    previewArrow.position.copy(position)
    previewArrow.rotation.z = angle

    if (shaft) {
      shaft.scale.y = shaftLength
      shaft.position.set(shaftLength / 2, 0, 0.04)
    }

    if (arrowHead) {
      arrowHead.position.set(shaftLength + 0.2, 0, 0.04)
    }
  }

  const createPreviewArrow = (position, direction, color = null) => {
    clearPreviewArrow()

    const arrowMaterial = new THREE.MeshBasicMaterial({
      color: color || (currentNavigationTool === '2d_goal' ? 0xff6b35 : 0x4dabf7),
      transparent: true,
      opacity: 0.85,
      depthTest: false
    })

    const shaftGeometry = new THREE.CylinderGeometry(0.035, 0.035, 1, 12)
    const shaft = new THREE.Mesh(shaftGeometry, arrowMaterial)
    shaft.rotation.z = -Math.PI / 2

    const arrowGeometry = new THREE.ConeGeometry(0.14, 0.36, 12)
    const arrowHead = new THREE.Mesh(arrowGeometry, arrowMaterial)
    arrowHead.rotation.z = -Math.PI / 2

    previewArrow = new THREE.Group()
    previewArrow.userData = { shaft, arrowHead }
    previewArrow.add(shaft)
    previewArrow.add(arrowHead)
    scene.add(previewArrow)

    layoutPreviewArrow(position, direction)
  }

  const updatePreviewArrow = (position, direction) => {
    layoutPreviewArrow(position, direction)
  }

  const clearPreviewArrow = () => {
    if (previewArrow) {
      scene.remove(previewArrow)
      disposeSceneObject(previewArrow)
      previewArrow = null
    }
  }

  const handleNavigationToolClick = async (position, orientation) => {
    switch (currentNavigationTool) {
      case '2d_goal':
        await publishGoalPose(position, orientation, goalPublishTopic)
        break
      case '2d_pose':
        await publishPoseEstimate(position, orientation)
        break
    }

    // 发布后重置工具
    setNavigationTool('move')
  }

  const normalizeGoalInput = (goal) => ({
    x: Number(goal?.x) || 0,
    y: Number(goal?.y) || 0,
    z: Number(goal?.z) || 0
  })

  const getDefaultGoalOrientation = () => ({
    x: 0,
    y: 0,
    z: 0,
    w: 1
  })

  const previewGoalPoseFromInput = (goal) => {
    if (!scene) return
    const nextGoal = normalizeGoalInput(goal)
    const position = new THREE.Vector3(nextGoal.x, nextGoal.y, nextGoal.z)
    const direction = new THREE.Vector3(1, 0, 0)
    createPreviewArrow(position, direction, 0xff6b35)
  }

  const publishGoalPoseFromInput = (goal, topicName = '') => {
    const nextGoal = normalizeGoalInput(goal)
    const position = new THREE.Vector3(nextGoal.x, nextGoal.y, nextGoal.z)
    previewGoalPoseFromInput(nextGoal)
    return publishGoalPose(position, getDefaultGoalOrientation(), topicName)
  }

  const dispose = () => {
    window.removeEventListener('keydown', onKeyDown)
    navigationPointer.cancel()
    clearPreviewArrow()
    clearSelection()
  }

  return {
    activeTool, activeToolLabel, toolHint, navigationPointer, focusSelection,
    setNavigationTool, setGoalTopic, cancelNavigationSelection, previewGoalPoseFromInput,
    publishGoalPoseFromInput, focusScene, focusSceneCanvas, onKeyDown, clearSelectionFor,
    updateSelection: () => selectionHelper?.update(), dispose
  }
}
