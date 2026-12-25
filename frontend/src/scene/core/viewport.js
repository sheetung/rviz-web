import * as THREE from 'three'
import { getThemeColor } from '../../utils/theme.js'

export function createViewport(scene, containerRef, emit) {
  let camera = null
  let perspectiveCamera = null
  let orthographicCamera = null
  let renderer = null
  let controls = null
  let containerResizeObserver = null

  // 场景对象
  let gridHelper = null
  let axesHelper = null
  let coordinateLabels = null
  let ambientLight = null
  let directionalLight = null
  let disposed = false

  // Smooth camera fly-to transition state
  let transition = null
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3)

  const cancelTransition = () => {
    transition = null
  }

  const startTransition = (targetPos, targetLookAt, targetUp, duration = 320) => {
    if (!camera || !controls) return
    transition = {
      startPos: camera.position.clone(),
      endPos: targetPos.clone(),
      startTarget: controls.target.clone(),
      endTarget: targetLookAt.clone(),
      startUp: camera.up.clone(),
      endUp: targetUp.clone().normalize(),
      elapsed: 0,
      duration
    }
  }

  const updateCameraTransition = (deltaMs) => {
    if (!transition || !camera || !controls) return false
    transition.elapsed += Math.max(0, deltaMs)
    const raw = Math.min(1, transition.elapsed / transition.duration)
    const k = easeOutCubic(raw)
    camera.position.lerpVectors(transition.startPos, transition.endPos, k)
    controls.target.lerpVectors(transition.startTarget, transition.endTarget, k)
    camera.up.lerpVectors(transition.startUp, transition.endUp, k).normalize()
    camera.lookAt(controls.target)
    if (raw >= 1) transition = null
    return true
  }

  const createRadarGrid = () => {
    const isLight = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'
    const geometry = new THREE.PlaneGeometry(240, 240, 1, 1)
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uMinorColor: { value: new THREE.Color(isLight ? 0x94a3b8 : 0x334155) },
        uMajorColor: { value: new THREE.Color(isLight ? 0x64748b : 0x475569) },
        uRingColor: { value: new THREE.Color(isLight ? 0x4f46e5 : 0x6366f1) },
        uAxisXColor: { value: new THREE.Color(isLight ? 0xdc2626 : 0xf87171) },
        uAxisYColor: { value: new THREE.Color(isLight ? 0x059669 : 0x34d399) },
        uOpacityScale: { value: isLight ? 0.34 : 0.72 }
      },
      vertexShader: `
        varying vec2 vWorldXY;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldXY = worldPos.xy;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying vec2 vWorldXY;
        uniform vec3 uMinorColor;
        uniform vec3 uMajorColor;
        uniform vec3 uRingColor;
        uniform vec3 uAxisXColor;
        uniform vec3 uAxisYColor;
        uniform float uOpacityScale;

        float gridLine(vec2 coord, float stepSize, float width) {
          vec2 g = abs(fract(coord / stepSize - 0.5) - 0.5) / (fwidth(coord / stepSize) + 1e-5);
          return 1.0 - min(min(g.x, g.y) / width, 1.0);
        }

        void main() {
          float dist = length(vWorldXY);
          float fade = 1.0 - smoothstep(14.0, 62.0, dist);
          if (fade <= 0.004) discard;

          float minor = gridLine(vWorldXY, 1.0, 1.05) * 0.28;
          float major = gridLine(vWorldXY, 5.0, 1.25) * 0.52;

          // Polar radar range rings at 5, 10, 20, 40m
          float fwDist = fwidth(dist) + 1e-5;
          float r5  = (1.0 - smoothstep(0.0, fwDist * 1.4, abs(dist - 5.0)))  * 0.34;
          float r10 = (1.0 - smoothstep(0.0, fwDist * 1.5, abs(dist - 10.0))) * 0.42;
          float r20 = (1.0 - smoothstep(0.0, fwDist * 1.6, abs(dist - 20.0))) * 0.36;
          float r40 = (1.0 - smoothstep(0.0, fwDist * 1.8, abs(dist - 40.0))) * 0.28;
          float ring = max(max(r5, r10), max(r20, r40));

          // Subtle origin axis guide lines
          vec2 fw = fwidth(vWorldXY) + 1e-5;
          float axisX = (1.0 - smoothstep(0.0, fw.y * 1.5, abs(vWorldXY.y))) * 0.48 * (1.0 - smoothstep(0.0, 38.0, abs(vWorldXY.x)));
          float axisY = (1.0 - smoothstep(0.0, fw.x * 1.5, abs(vWorldXY.x))) * 0.48 * (1.0 - smoothstep(0.0, 38.0, abs(vWorldXY.y)));

          vec3 col = uMinorColor;
          float alpha = minor;
          if (major > alpha) { col = uMajorColor; alpha = major; }
          if (ring > alpha * 0.85) { col = mix(col, uRingColor, clamp(ring * 1.35, 0.0, 0.8)); alpha = max(alpha, ring); }
          if (axisX > alpha) { col = uAxisXColor; alpha = axisX; }
          if (axisY > alpha) { col = uAxisYColor; alpha = axisY; }

          gl_FragColor = vec4(col, alpha * fade * uOpacityScale);
        }
      `
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(0, 0, -0.002)
    mesh.renderOrder = -10
    mesh.userData = { type: 'radar_grid' }
    return mesh
  }

  const initialize = async () => {
    const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js')
    if (disposed || !containerRef.value) return false
    scene.background = new THREE.Color(getThemeColor('--scene-background'))

    // 创建相机 - 设置为俯视XY平面的视角
    const aspect = (containerRef.value.clientWidth || 1) / (containerRef.value.clientHeight || 1)
    perspectiveCamera = new THREE.PerspectiveCamera(75, aspect, 0.1, 1000)
    const orthoHeight = 20
    orthographicCamera = new THREE.OrthographicCamera(
      (-orthoHeight * aspect) / 2,
      (orthoHeight * aspect) / 2,
      orthoHeight / 2,
      -orthoHeight / 2,
      0.1,
      1000
    )
    camera = perspectiveCamera
    // Default angled map view: keep world X axis horizontal on screen.
    camera.up.set(0, 0, 1)
    camera.position.set(0, -14, 10)
    camera.lookAt(0, 0, 0)

    // 创建渲染器
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true
    })
    renderer.setSize(containerRef.value.clientWidth, containerRef.value.clientHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    containerRef.value.appendChild(renderer.domElement)

    if (window.ResizeObserver) {
      containerResizeObserver = new ResizeObserver(() => {
        onWindowResize()
      })
      containerResizeObserver.observe(containerRef.value)
    }

    controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.05
    controls.touches.ONE = THREE.TOUCH.ROTATE
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE
    controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN
    controls.mouseButtons.RIGHT = THREE.MOUSE.NONE
    controls.addEventListener('start', cancelTransition)
    controls.addEventListener('end', onCameraChange)

    // 创建光照
    ambientLight = new THREE.AmbientLight(0x404040, 0.6)
    scene.add(ambientLight)

    directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
    directionalLight.position.set(10, 10, 5)
    directionalLight.castShadow = true
    directionalLight.shadow.mapSize.width = 2048
    directionalLight.shadow.mapSize.height = 2048
    scene.add(directionalLight)
    // Infinite radial-fade GLSL radar ground grid in XY plane
    gridHelper = createRadarGrid()
    scene.add(gridHelper)
    axesHelper = new THREE.AxesHelper(2)
    axesHelper.position.set(0, 0, 0)
    scene.add(axesHelper)

    // 添加坐标系标签
    createCoordinateSystemLabels()
    window.addEventListener('resize', onWindowResize)
    return true
  }

  const createCoordinateSystemLabels = () => {
    try {
      coordinateLabels = new THREE.Group()
      coordinateLabels.userData = { type: 'coordinate_labels' }

      // 为每个标签创建独立的canvas
      const createLabelSprite = (text, color, position) => {
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')
        canvas.width = 64
        canvas.height = 64

        context.clearRect(0, 0, 64, 64)
        context.fillStyle = color
        context.font = 'Bold 24px Arial'
        context.textAlign = 'center'
        context.fillText(text, 32, 40)

        const texture = new THREE.CanvasTexture(canvas)
        const material = new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          alphaTest: 0.01,
          depthTest: false,
          depthWrite: false
        })
        const sprite = new THREE.Sprite(material)
        sprite.renderOrder = 1000
        sprite.position.copy(position)
        sprite.scale.set(0.5, 0.5, 1)
        return sprite
      }

      // X轴标签 (红色) - 水平方向
      const xSprite = createLabelSprite('X', getThemeColor('--axis-x'), new THREE.Vector3(2.5, 0, 0))
      coordinateLabels.add(xSprite)

      // Y轴标签 (绿色) - 向上方向
      const ySprite = createLabelSprite('Y', getThemeColor('--axis-y'), new THREE.Vector3(0, 2.5, 0))
      coordinateLabels.add(ySprite)

      // Z轴标签 (蓝色) - 深度方向
      const zSprite = createLabelSprite('Z', getThemeColor('--axis-z'), new THREE.Vector3(0, 0, 2.5))
      coordinateLabels.add(zSprite)

      scene.add(coordinateLabels)
    } catch (error) {
      console.warn('创建坐标系标签失败:', error)
    }
  }

  const onWindowResize = () => {
    if (!containerRef.value || !camera || !renderer) return

    const width = containerRef.value.clientWidth
    const height = containerRef.value.clientHeight
    if (width <= 0 || height <= 0 || !perspectiveCamera || !orthographicCamera) return

    const aspect = width / height
    perspectiveCamera.aspect = aspect
    perspectiveCamera.updateProjectionMatrix()

    const orthoHeight = 20
    orthographicCamera.left = (-orthoHeight * aspect) / 2
    orthographicCamera.right = (orthoHeight * aspect) / 2
    orthographicCamera.top = orthoHeight / 2
    orthographicCamera.bottom = -orthoHeight / 2
    orthographicCamera.updateProjectionMatrix()

    renderer.setSize(width, height)
  }

  /**
   * 相机变化事件
   */
  const onCameraChange = () => {
    const cameraState = getCameraState()
    if (cameraState) {
      emit('camera-moved', cameraState)
    }
  }

  const activateCamera = (projection = 'perspective') => {
    const nextCamera = projection === 'orthographic' ? orthographicCamera : perspectiveCamera
    if (!nextCamera || camera === nextCamera) return
    const target = controls?.target.clone() || new THREE.Vector3()
    camera = nextCamera
    if (controls) {
      controls.object = camera
      controls.target.copy(target)
    }
  }

  // 公共方法
  const resetCamera = () => {
    activateCamera('perspective')
    if (camera && controls) {
      // Consume pending orbit/pan damping before installing the reset pose.
      const damping = controls.enableDamping
      controls.enableDamping = false
      controls.update()
      controls.enableDamping = damping
      // Reset to angled map view while keeping world X horizontal.
      camera.up.set(0, 0, 1)
      camera.position.set(0, -14, 10)
      camera.zoom = 1
      camera.updateProjectionMatrix()
      controls.target.set(0, 0, 0)
      camera.lookAt(controls.target)
      controls.update()
    }
  }

  const setGridVisible = (visible) => {
    if (gridHelper) {
      gridHelper.visible = visible
    }
  }

  const setAxesVisible = (visible) => {
    if (axesHelper) {
      axesHelper.visible = visible
    }
    if (coordinateLabels) {
      coordinateLabels.visible = visible
    }
  }

  const getCameraState = () => {
    if (!camera || !controls) return null
    return {
      position: {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z
      },
      target: {
        x: controls.target.x,
        y: controls.target.y,
        z: controls.target.z
      },
      up: {
        x: camera.up.x,
        y: camera.up.y,
        z: camera.up.z
      },
      zoom: camera.zoom,
      projection: camera.isOrthographicCamera ? 'orthographic' : 'perspective'
    }
  }

  const applyCameraState = (cameraState) => {
    if (!controls || !cameraState?.position || !cameraState?.target) return
    cancelTransition()
    const currentProjection = camera?.isOrthographicCamera ? 'orthographic' : 'perspective'
    activateCamera(cameraState.projection || currentProjection)
    const up = cameraState.up || { x: 0, y: 0, z: 1 }
    camera.up.set(up.x, up.y, up.z)
    camera.position.set(
      cameraState.position.x,
      cameraState.position.y,
      cameraState.position.z
    )
    controls.target.set(
      cameraState.target.x,
      cameraState.target.y,
      cameraState.target.z
    )
    if (Number.isFinite(cameraState.zoom)) {
      camera.zoom = cameraState.zoom
      camera.updateProjectionMatrix()
    }
    camera.lookAt(controls.target)
    controls.update()
  }

  const updateGridTheme = () => {
    if (!gridHelper?.material?.uniforms) return
    const isLight = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'
    const u = gridHelper.material.uniforms
    u.uMinorColor.value.setHex(isLight ? 0x94a3b8 : 0x334155)
    u.uMajorColor.value.setHex(isLight ? 0x64748b : 0x475569)
    u.uRingColor.value.setHex(isLight ? 0x4f46e5 : 0x6366f1)
    u.uAxisXColor.value.setHex(isLight ? 0xdc2626 : 0xf87171)
    u.uAxisYColor.value.setHex(isLight ? 0x059669 : 0x34d399)
    u.uOpacityScale.value = isLight ? 0.34 : 0.72
  }

  const getCameraQuaternion = () => (
    camera ? [camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w] : [0, 0, 0, 1]
  )

  const flyToAxis = (axis) => {
    if (!camera || !controls) return
    const target = controls.target.clone()
    const dist = Math.max(8, camera.position.distanceTo(target))
    const dirs = {
      '+x': { dir: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 0, 1) },
      '-x': { dir: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 0, 1) },
      '+y': { dir: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(0, 0, 1) },
      '-y': { dir: new THREE.Vector3(0, -1, 0), up: new THREE.Vector3(0, 0, 1) },
      '+z': { dir: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) },
      '-z': { dir: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) },
      iso: { dir: new THREE.Vector3(0, -14, 10).normalize(), up: new THREE.Vector3(0, 0, 1) }
    }
    const spec = dirs[axis] || dirs.iso
    activateCamera('perspective')
    startTransition(target.clone().addScaledVector(spec.dir, dist), target, spec.up, 340)
  }

  const setBackgroundColor = color => {
    scene.background = color && typeof color === 'object' && 'r' in color
      ? new THREE.Color(color.r, color.g, color.b)
      : new THREE.Color(color ?? getThemeColor('--scene-background'))
    updateGridTheme()
  }

  const updateRenderSettings = settings => {
    if (renderer && settings.shadows !== undefined) renderer.shadowMap.enabled = settings.shadows
    if (settings.backgroundColor !== undefined) setBackgroundColor(settings.backgroundColor)
  }

  const setViewPreset = (preset, animate = false) => {
    if (!perspectiveCamera || !orthographicCamera) return

    const target = new THREE.Vector3(0, 0, 0)
    let nextPos = null
    let nextUp = new THREE.Vector3(0, 0, 1)

    switch (preset) {
      case 'top':
        activateCamera('orthographic')
        nextUp.set(0, 1, 0)
        nextPos = new THREE.Vector3(0, 0, 20)
        camera.zoom = 1
        camera.updateProjectionMatrix()
        break

      case 'side':
        activateCamera('perspective')
        nextUp.set(0, 0, 1)
        nextPos = new THREE.Vector3(0, -20, 5)
        break

      case 'front':
        activateCamera('perspective')
        nextUp.set(0, 0, 1)
        nextPos = new THREE.Vector3(20, 0, 5)
        break

      case 'iso':
        activateCamera('perspective')
        nextUp.set(0, 0, 1)
        nextPos = new THREE.Vector3(0, -14, 10)
        break

      default:
        resetCamera()
        return
    }

    if (animate && controls) {
      startTransition(nextPos, target, nextUp, 340)
      return
    }
    cancelTransition()
    camera.up.copy(nextUp)
    camera.position.copy(nextPos)
    camera.lookAt(target)
    if (controls) {
      controls.target.copy(target)
      controls.update()
    }
  }

  const fitCameraToMap = (mapMesh) => {
    if (!camera || !controls || !mapMesh) return

    try {
      const box = new THREE.Box3().setFromObject(mapMesh)
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      // 对于XY平面上的地图，计算合适的俯视距离
      const maxDim = Math.max(size.x, size.y)
      const distance = maxDim * 1.2  // 适当的观察距离

      // 从正上方俯视地图（适合XY平面地图）
      const cameraX = center.x
      const cameraY = center.y
      const cameraZ = Math.max(distance, 10)  // 确保有足够的高度

      // 设置相机位置
      camera.position.set(cameraX, cameraY, cameraZ)

      // 设置相机目标为地图中心
      const targetPoint = new THREE.Vector3(center.x, center.y, 0.01)  // 地图表面
      camera.lookAt(targetPoint)

      if (controls) {
        controls.target.copy(targetPoint)
        controls.update()
      }
    } catch (error) {
      console.error('[Scene3D] 相机适配到地图失败:', error)
    }
  }

  const fitCameraToPointCloud = (pointCloud) => {
    if (!camera || !controls || !pointCloud?.geometry) return

    try {
      // InstancedMesh 的完整边界框保存在对象上，普通点云保存在几何体上。
      if (pointCloud.isInstancedMesh) {
        pointCloud.computeBoundingBox()
      } else if (!pointCloud.geometry.boundingBox) {
        pointCloud.geometry.computeBoundingBox()
      }
      const localBox = pointCloud.isInstancedMesh
        ? pointCloud.boundingBox
        : pointCloud.geometry.boundingBox

      if (!localBox || localBox.isEmpty()) return
      pointCloud.updateMatrixWorld(true)
      const box = localBox.clone().applyMatrix4(pointCloud.matrixWorld)

      // 计算点云的中心和大小
      const center = new THREE.Vector3()
      box.getCenter(center)

      const size = new THREE.Vector3()
      box.getSize(size)
      const maxDim = Math.max(size.x, size.y, size.z)

      // 计算相机距离（确保能看到整个点云）
      const distance = maxDim * 2

      // 设置相机位置（从斜上方观察）
      const cameraPosition = new THREE.Vector3(
        center.x + distance * 0.5,
        center.y + distance * 0.5,
        center.z + distance * 0.7
      )

      camera.position.copy(cameraPosition)
      camera.lookAt(center)

      if (controls) {
        controls.target.copy(center)
        controls.update()
      }
    } catch (error) {
      console.error('调整相机视角失败:', error)
    }
  }

  const configure = settings => {
    updateRenderSettings(settings)
    if (settings.showGrid !== undefined) setGridVisible(settings.showGrid)
    if (settings.showAxes !== undefined) setAxesVisible(settings.showAxes)
    if (settings.viewPreset) setViewPreset(settings.viewPreset)
    if (settings.camera) applyCameraState(settings.camera)
  }

  const dispose = () => {
    disposed = true
    cancelTransition()
    window.removeEventListener('resize', onWindowResize)
    containerResizeObserver?.disconnect()
    controls?.removeEventListener('start', cancelTransition)
    controls?.removeEventListener('end', onCameraChange)
    controls?.dispose()
    if (gridHelper) {
      scene.remove(gridHelper)
      gridHelper.geometry?.dispose?.()
      gridHelper.material?.dispose?.()
      gridHelper = null
    }
    renderer?.dispose()
    renderer?.domElement.remove()
  }

  return {
    scene,
    get camera() { return camera },
    get controls() { return controls },
    get renderer() { return renderer },
    initialize, dispose, onWindowResize, configure, resetCamera, setGridVisible, setAxesVisible,
    getCameraState, applyCameraState, getCameraQuaternion, updateCameraTransition, flyToAxis,
    setBackgroundColor, updateRenderSettings, setViewPreset,
    fitCameraToMap, fitCameraToPointCloud
  }
}
