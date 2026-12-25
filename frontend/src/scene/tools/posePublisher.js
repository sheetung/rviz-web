import { ROS_TOPICS } from '../../config/rosTopics.js'
import { systemMessage } from '../../composables/useSystemMessage.js'

// The native adapter provides the ROS clock. Never stamp with the browser clock.
export function createPosePublisher(rosClient, frames) {
  const submit = async (topic, position, orientation, initial) => {
    const label = initial ? '位置估计' : '目标点'
    if (!rosClient.isConnected) {
      systemMessage.error('ROS 原生未连接，请先连接到ROS系统')
      return false
    }
    if (!topic) {
      systemMessage.warning(initial ? '请先配置位置估计发布话题' : '请先配置期望目标发布话题')
      return false
    }

    const { x, y, z, w } = orientation
    const pose = {
      position: { x: position.x, y: position.y, z: !initial && Number.isFinite(position.z) ? position.z : 0 },
      orientation: { x, y, z, w }
    }
    const msg = { header: { frame_id: frames.fixedFrameId }, pose }
    if (initial) {
      const covariance = Array(36).fill(0)
      covariance[0] = covariance[7] = 0.25
      covariance[35] = 0.06853891909
      msg.pose = { pose, covariance }
    }
    const type = initial ? 'geometry_msgs/msg/PoseWithCovarianceStamped' : 'geometry_msgs/msg/PoseStamped'
    try {
      if (!await rosClient.publish(topic, type, msg)) throw new Error('发布函数返回false')
      const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
      systemMessage.success(`已提交${label}到 ROS: (${position.x.toFixed(2)}, ${position.y.toFixed(2)}) 方向: ${(yaw * 180 / Math.PI).toFixed(1)}°`)
      return true
    } catch (error) {
      systemMessage.error(`发布${label}失败: ${error.message}`)
      return false
    }
  }

  return {
    publishGoalPose: (position, orientation, topic) =>
      submit(typeof topic === 'string' ? topic.trim() : '', position, orientation, false),
    publishPoseEstimate: (position, orientation) =>
      submit(ROS_TOPICS.initialPose, position, orientation, true)
  }
}
