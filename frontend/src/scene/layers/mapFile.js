import * as THREE from 'three'
import { systemMessage } from '../../composables/useSystemMessage.js'
import { parseMapYaml, parsePgmFile } from './mapParser.js'

// File loads belong to a single mounted view. A newer request wins even
// when the older File finishes reading last.
export function createMapLayer({ scene, visualizationObjects, removeVisualization }, fitCameraToMap) {
  const configs = new Map()
  let generation = 0

  const loadMapFiles = async (yaml, pgm) => {
    const request = ++generation
    try {
      const config = parseMapYaml(await yaml.text())
      if (request !== generation) return
      const data = await pgm.arrayBuffer()
      if (request === generation) createMapFromPgmWithConfig(parsePgmFile(data), config, pgm.name)
    } catch (error) {
      if (request === generation) systemMessage.error(`地图文件对加载失败: ${error.message}`)
    }
  }

  const loadMapFile = async file => {
    const request = ++generation
    const name = file.name.replace(/\.[^/.]+$/, '')
    try {
      switch (file.name.toLowerCase().split('.').pop()) {
        case 'yaml': {
          const config = parseMapYaml(await file.text())
          if (request !== generation) return
          configs.set(name, config)
          systemMessage.success(`YAML配置已加载: ${file.name}`)
          if (config.image) systemMessage.info(`请选择对应的图像文件: ${config.image}`)
          break
        }
        case 'pgm': {
          const data = await file.arrayBuffer()
          if (request !== generation) return
          createMapFromPgmWithConfig(parsePgmFile(data), configs.get(name) || parseMapYaml(''), file.name)
          break
        }
        default: systemMessage.error('不支持的地图文件格式。支持的格式：YAML, PGM')
      }
    } catch (error) {
      if (request === generation) systemMessage.error(`地图文件加载失败: ${error.message}`)
    }
  }

  const createMapFromPgmWithConfig = ({ width, height, data, maxVal }, config, filename) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    const imageData = ctx.createImageData(width, height)
    const pixels = imageData.data
    for (let i = 0; i < data.length; i++) {
      const gray = data[i] / maxVal
      const occupancy = config.negate ? gray : 1 - gray
      const occupied = occupancy >= config.occupied_thresh
      const free = occupancy <= config.free_thresh
      const color = occupied ? 0 : free ? 255 : 128
      pixels[4 * i] = pixels[4 * i + 1] = pixels[4 * i + 2] = color
      pixels[4 * i + 3] = occupied ? 255 : free ? 50 : 128
    }
    ctx.putImageData(imageData, 0, 0)

    const w = width * config.resolution
    const h = height * config.resolution
    const texture = new THREE.CanvasTexture(canvas)
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    )
    // ROS map origin is the lower-left corner [x, y, yaw], not a 3D point.
    const [x, y, yaw] = config.origin
    mesh.position.set(x, y, 0)
    mesh.rotation.z = yaw
    mesh.translateX(w / 2)
    mesh.translateY(h / 2)
    mesh.userData = {
      topic: 'loaded_map', messageType: 'loaded_map', filename, config,
      dimensions: { width, height }, physicalSize: { width: w, height: h },
      worldPosition: { ...mesh.position }
    }

    removeVisualization('loaded_map')
    scene.add(mesh)
    visualizationObjects.set('loaded_map', mesh)
    fitCameraToMap(mesh)
    systemMessage.success(`地图加载成功！尺寸: ${w.toFixed(1)}m×${h.toFixed(1)}m`)
  }

  const dispose = () => {
    ++generation
    configs.clear()
  }
  return { loadMapFile, loadMapFiles, dispose }
}
