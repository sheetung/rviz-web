export const flightIndicators = [
  { key: 'mode', label: '遥控器模式', types: ['px4_msgs/msg/VehicleStatus', 'mavros_msgs/msg/State'] },
  { key: 'battery', label: '电池电量', types: ['px4_msgs/msg/BatteryStatus', 'sensor_msgs/msg/BatteryState'] }
]

export const lowBatteryPercent = 20
const modes = {
  0: '手动', 1: '定高', 2: '定点', 3: '自动任务', 4: '自动悬停',
  5: '返航', 6: '低速定点', 10: '特技', 12: '下降', 13: '飞行终止',
  14: '板外 Offboard 模式', 15: '自稳', 17: '起飞', 18: '降落', 19: '跟随',
  20: '精准降落', 21: '环绕', 22: 'VTOL 起飞'
}

// Match the PX4 names carried by MAVROS, not the topic path. Other autopilots
// may report different names: show those verbatim instead of guessing a mode.
const mavrosModes = new Map(Object.entries({
  MANUAL: 0, ALTCTL: 1, POSCTL: 2, 'AUTO.MISSION': 3, 'AUTO.LOITER': 4,
  'AUTO.RTL': 5, ACRO: 10, OFFBOARD: 14, STABILIZED: 15,
  'AUTO.TAKEOFF': 17, 'AUTO.LAND': 18, 'AUTO.FOLLOW_TARGET': 19,
  'AUTO.PRECLAND': 20, 'AUTO.ORBIT': 21, 'AUTO.VTOL_TAKEOFF': 22
}))

function batteryReading(remaining, present) {
  if (present === false) return { text: '电池未连接' }
  if (!Number.isFinite(remaining) || remaining < 0 || remaining > 1) return { text: '电量未知' }
  const percent = Math.round(remaining * 100)
  return { percent, text: `${percent}%`, tone: percent <= lowBatteryPercent ? 'danger' : percent <= 40 ? 'warning' : 'success' }
}

function modeReading(state, armed, rawMode) {
  const arming = typeof armed !== 'boolean' ? { text: '状态未知' }
    : armed ? { armed, text: '已解锁', tone: 'warning' } : { armed, text: '已上锁' }
  if (!Number.isInteger(state)) {
    return rawMode ? { text: rawMode, state: rawMode, clip: 'mode-unknown', arming } : { text: '模式未知', arming }
  }
  let tone = modes[state] ? 'info' : undefined
  if ([0, 1, 2, 6, 10, 15].includes(state)) tone = 'success'
  if ([5, 12, 18, 20].includes(state)) tone = 'warning'
  if (state === 13) tone = 'danger'
  return { state, text: modes[state] ?? `模式 ${state}`, clip: modes[state] ? `mode-${state}` : 'mode-unknown', tone, arming }
}

export function flightReading(type, msg) {
  switch (type) {
    case 'mavros_msgs/msg/State': {
      if (msg.connected !== true) return { text: '飞控未连接' }
      const name = typeof msg.mode === 'string' ? msg.mode.trim() : ''
      return modeReading(mavrosModes.get(name.toUpperCase()), msg.armed, name)
    }
    case 'px4_msgs/msg/VehicleStatus':
      return modeReading(msg.nav_state_user_intention ?? msg.nav_state,
        msg.arming_state === 2 ? true : msg.arming_state === 1 ? false : undefined)
    case 'sensor_msgs/msg/BatteryState':
      return batteryReading(msg.percentage, msg.present)
    case 'px4_msgs/msg/BatteryStatus':
      return batteryReading(msg.remaining, msg.connected)
    default:
      return { text: '不支持的消息类型' }
  }
}
