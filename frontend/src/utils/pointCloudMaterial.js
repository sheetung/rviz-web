import * as THREE from 'three'
import { cloudColorSource, palettes, sampledRange } from './pointCloudColors.js'

const modes = { height: 0, rgb: 1, intensity: 2, time: 3, flat: 4 }

const vertex = `
attribute vec4 cloudColor;
attribute float cloudIntensity;
attribute float cloudTime;
attribute float cloudMask;
uniform int cloudMode;
uniform bool cloudMixed;
uniform vec2 cloudRange;
varying vec4 vCloudColor;
varying float vCloudScale;
`

const assignment = `
#ifdef USE_INSTANCING
  vec3 cloudCenter = instanceMatrix[3].xyz;
#else
  vec3 cloudCenter = position;
#endif
float cloudValue = (modelMatrix * vec4(cloudCenter, 1.0)).z;
float channels = cloudMixed ? cloudMask : 3.0;
vCloudColor = cloudColor;
if (cloudMode == 2) cloudValue = cloudIntensity;
if (cloudMode == 3) cloudValue = cloudTime;
vCloudScale = clamp((cloudValue - cloudRange.x) / max(0.0000001, cloudRange.y - cloudRange.x), 0.0, 1.0);
if (cloudMode == 1 && mod(channels, 2.0) > 0.5) vCloudScale = -1.0;
if (cloudMode == 2 && channels < 2.0) {
  vCloudColor = vec4(0.55, 0.55, 0.55, 1.0);
  vCloudScale = -1.0;
}
`

const fragment = `
uniform sampler2D cloudPalette;
uniform int cloudMode;
varying vec4 vCloudColor;
varying float vCloudScale;

// ROS RGB and color ramp stops are display sRGB. Three.js applies its
// output transfer function after lighting, so linearize exactly once.
vec3 cloudLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
`

const colorFragment = `
if (cloudMode != 4) {
  vec4 rgba = vCloudScale < 0.0 ? vCloudColor :
    texture2D(cloudPalette, vec2((0.5 + 255.0 * vCloudScale) / 256.0, 0.5));
  if (rgba.a <= 0.0) discard;
  diffuseColor.rgb = cloudLinear(rgba.rgb);
  diffuseColor.a *= rgba.a;
}
`

function setPalette(texture, name) {
  if (texture.name === name) return
  const stops = palettes[name].stops.map(hex => parseInt(hex.slice(1), 16))
  const { data } = texture.image
  for (let i = 0; i < 256; ++i) {
    const x = i / 255 * (stops.length - 1)
    const k = Math.min(Math.floor(x), stops.length - 2)
    for (let c = 0; c < 3; ++c) {
      const shift = (2 - c) * 8
      const a = (stops[k] >>> shift) & 255
      const b = (stops[k + 1] >>> shift) & 255
      data[i * 4 + c] = Math.round(a + (b - a) * (x - k))
    }
    data[i * 4 + 3] = 255
  }
  texture.name = name
  texture.needsUpdate = true
}

function installCloudShader(material, points) {
  const ramp = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1)
  ramp.magFilter = ramp.minFilter = THREE.LinearFilter
  setPalette(ramp, 'turbo')
  material.addEventListener('dispose', () => ramp.dispose())
  material.toneMapped = false
  material.defaultAttributeValues = { cloudColor: [0, 0, 0, 1], cloudTime: [0], cloudIntensity: [0], cloudMask: [3] }
  const uniforms = {
    cloudMode: { value: modes.height },
    cloudRange: { value: new THREE.Vector2(-1, 1) },
    cloudMixed: { value: false },
    cloudPalette: { value: ramp }
  }
  material.userData.cloud = uniforms
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + vertex)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + assignment)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + fragment)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + colorFragment)
    if (points) {
      // A circle can discard the only covered sample of a subpixel point.
      const diameter = 'varying float vCloudDiameter;\n'
      shader.vertexShader = diameter + shader.vertexShader.replace('#include <logdepthbuf_vertex>',
        'gl_PointSize = max(1.0, gl_PointSize);\nvCloudDiameter = gl_PointSize;\n#include <logdepthbuf_vertex>')
      shader.fragmentShader = diameter + shader.fragmentShader.replace('#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (vCloudDiameter > 2.0 && length(gl_PointCoord - 0.5) > 0.5) discard;')
    }
  }
  material.customProgramCacheKey = () => points ? 'pointcloud-points-v2' : 'pointcloud-boxes-v2'
  return material
}

export const createCloudPointsMaterial = options => installCloudShader(new THREE.PointsMaterial(options), true)
export const createCloudBoxesMaterial = options => installCloudShader(new THREE.MeshBasicMaterial(options), false)

export function setCloudOpacity(material, opacity) {
  const transparent = opacity < 1 || material.userData.hasAlpha === true
  material.opacity = opacity
  if (material.transparent !== transparent) {
    material.transparent = transparent
    material.depthWrite = !transparent
    material.needsUpdate = true
  }
}

// Only uniforms change when a layer is recolored. Reuse all geometry and
// retain the current colors, including after the publisher has stopped.
export function updateCloudColors(object, config = {}) {
  const { material, geometry, userData } = object
  const { decodedPointCloud: decoded, pointCount } = userData
  if (!pointCount) return null
  const { mode, palette, hasAlpha, flatColor, reason, mixed } = cloudColorSource(object, config)
  const uniforms = material.userData.cloud
  uniforms.cloudMode.value = modes[mode]
  uniforms.cloudMixed.value = geometry.hasAttribute('cloudMask')
  material.userData.hasAlpha = hasAlpha
  setCloudOpacity(material, material.opacity)
  if (mode === 'flat') material.color.set(flatColor)
  if (mode === 'flat' || (mode === 'rgb' && !mixed)) return { mode, reason }
  setPalette(uniforms.cloudPalette.value, palette)
  let range
  if (mode === 'time') {
    range = geometry.timeRange
  } else if (mode === 'intensity') {
    range = sampledRange(decoded?.intensities || geometry.attributes.cloudIntensity.array, pointCount, {
      mask: geometry.attributes.cloudMask?.array
    })
  } else {
    range = sampledRange(decoded?.positions || geometry.attributes.position.array, pointCount, {
      height: true, matrix: decoded ? object.matrix : null
    })
  }
  uniforms.cloudRange.value.set(...range)
  const unit = mode === 'time' ? (geometry.timeSource === 'frames' ? '帧' : 's') : mode === 'intensity' ? '' : 'm'
  return { mode, palette, reason, range, unit }
}
