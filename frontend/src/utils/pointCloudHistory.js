import * as THREE from 'three'
import { frameIdFromMessage, messageTimestampMs } from './tfBuffer.js'
import { createCloudAttribute, writeCloudAttribute } from './pointCloudAttributes.js'
import { decodePointCloudMessage } from './pointCloudDecoder.js'

// Grow on demand up to 48 MiB of XYZ per display. A rolling ring avoids
// copying the entire map for each tiny delta or retaining ROS messages.
export const HISTORY_LIMIT = 4 * 1024 * 1024

export class PointCloudHistory extends THREE.BufferGeometry {
  constructor(limit = HISTORY_LIMIT) {
    super()
    this.limit = limit
    this.boundingBox = new THREE.Box3()
    this.boundingSphere = new THREE.Sphere()
    this.reset()
  }

  reset() {
    this.setDrawRange(0, 0)
    this.cursor = 0
    this.overwritten = false
    this.lastStamp = null
    this.lastSeq = null
    this.missingFrames = 0
    this.firstStamp = null
    this.elapsed = 0
    this.frames = 0
    this.timeSource = null
    this.written = 0
    this.lastColor = this.lastIntensity = this.lastAlpha = this.lastPlain = 0
    this.initialMask = null
    this.boundingBox.makeEmpty()
    this.boundingSphere.makeEmpty()
  }

  reserve(count, mask) {
    const current = this.getAttribute('position')
    const capacity = Math.min(this.limit, 2 ** Math.ceil(Math.log2(Math.max(4096, count))))
    if (!current || current.count < count) {
      if (current) this.dispose() // release WebGL buffers before replacing them
      for (const name of current ? Object.keys(this.attributes) : ['position', 'cloudTime']) {
        const next = createCloudAttribute(name, capacity)
        const old = this.getAttribute(name)
        if (old) next.array.set(old.array)
        this.setAttribute(name, next)
      }
    }
    const add = name => this.setAttribute(name, createCloudAttribute(name, this.attributes.position.count))
    if ((mask & 1) && !this.hasAttribute('cloudColor')) add('cloudColor')
    if ((mask & 2) && !this.hasAttribute('cloudIntensity')) add('cloudIntensity')
    // Only publishers that change field layout mid-map need a validity mask.
    this.initialMask ??= mask
    if (this.initialMask !== mask && !this.hasAttribute('cloudMask')) {
      add('cloudMask')
      this.attributes.cloudMask.array.fill(this.initialMask, 0, this.drawRange.count)
    }
  }

  get timeRange() {
    const n = this.drawRange.count
    if (!n) return null
    const times = this.attributes.cloudTime.array
    return [times[n === this.limit ? this.cursor : 0], times[(this.cursor + this.limit - 1) % this.limit]]
  }

  append(message, fixedFrame, tfBuffer, sampleStep = 1) {
    const decoded = decodePointCloudMessage(message, { sampleStep })
    if (decoded.error) throw new Error(decoded.error)
    const source = frameIdFromMessage(message)
    const stamp = messageTimestampMs(message)
    const seq = message.header?.seq
    let transform
    if (decoded.pointCount && source !== fixedFrame.replace(/^\/+/, '')) {
      transform = source && tfBuffer.lookupTransform(fixedFrame, source, stamp)
      if (!transform) throw new Error(source ? `缺少 ${source} → ${fixedFrame} 的 TF` : '增量点云缺少坐标系')
    }
    // Zero stamps are common on ROS 1 map deltas. Never deduplicate by stamp.
    if ((stamp && this.lastStamp && stamp < this.lastStamp - 500) ||
        (!stamp && Number.isInteger(seq) && seq < this.lastSeq)) this.reset()
    if (Number.isInteger(seq) && this.lastSeq !== null && seq > this.lastSeq + 1) {
      this.missingFrames += seq - this.lastSeq - 1
    }
    this.lastStamp = stamp
    this.lastSeq = Number.isInteger(seq) ? seq : null
    if (decoded.empty) return

    const count = Math.min(this.limit, decoded.pointCount)
    const nextCount = this.drawRange.count + decoded.pointCount
    if (nextCount > this.limit) this.overwritten = true
    const mask = (decoded.colors ? 1 : 0) | (decoded.intensities ? 2 : 0)
    this.reserve(Math.min(nextCount, this.limit), mask)
    const start = this.cursor
    const end = start + count
    const attribute = this.attributes.position
    writeCloudAttribute(attribute, start, count, decoded.positions)
    this.written += count
    if (decoded.colors) {
      writeCloudAttribute(this.attributes.cloudColor, start, count, decoded.colors)
      this.lastColor = this.written
      if (decoded.hasAlpha) this.lastAlpha = this.written
    } else {
      this.lastPlain = this.written
    }
    if (decoded.intensities) {
      writeCloudAttribute(this.attributes.cloudIntensity, start, count, decoded.intensities)
      this.lastIntensity = this.written
    }
    if (this.attributes.cloudMask) writeCloudAttribute(this.attributes.cloudMask, start, count, mask)

    // Keep GPU values relative. Float32 epoch seconds would collapse whole
    // minutes into one color. Unstamped maps use actual append order instead.
    this.timeSource ??= stamp ? 'seconds' : 'frames'
    if (this.timeSource === 'seconds' && stamp) {
      this.firstStamp ??= stamp
      this.elapsed = Math.max(this.elapsed, (stamp - this.firstStamp) / 1000)
    }
    writeCloudAttribute(this.attributes.cloudTime, start, count,
      this.timeSource === 'seconds' ? this.elapsed : this.frames)
    this.frames++

    const bounds = new THREE.Box3(
      new THREE.Vector3(...decoded.bounds.minimum), new THREE.Vector3(...decoded.bounds.maximum))
    if (transform) {
      // Freeze each delta in the fixed frame using its own acquisition time.
      const point = new THREE.Vector3()
      for (let i = start; i < end; ++i) {
        const offset = (i % this.limit) * 3
        point.fromArray(attribute.array, offset).applyMatrix4(transform).toArray(attribute.array, offset)
      }
      bounds.applyMatrix4(transform)
    }
    // Conservative bounds avoid rescanning millions of points on overwrite.
    this.boundingBox.union(bounds).getBoundingSphere(this.boundingSphere)
    this.cursor = end % this.limit
    this.setDrawRange(0, Math.min(nextCount, this.limit))
  }
}
