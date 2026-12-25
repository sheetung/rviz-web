// Known paths are available without opening a subscription. Unknown types use
// one live message, through useChartSubscriptions, to discover numeric fields.
const field = (name, path, type) => ({ name, path, type })

const fieldsByType = {
  'nav_msgs/msg/Odometry': [
    field('Linear X', 'twist.twist.linear.x', 'float64'),
    field('Linear Y', 'twist.twist.linear.y', 'float64'),
    field('Linear Z', 'twist.twist.linear.z', 'float64'),
    field('Angular X', 'twist.twist.angular.x', 'float64'),
    field('Angular Y', 'twist.twist.angular.y', 'float64'),
    field('Angular Z', 'twist.twist.angular.z', 'float64'),
    field('Position X', 'pose.pose.position.x', 'float64'),
    field('Position Y', 'pose.pose.position.y', 'float64'),
    field('Position Z', 'pose.pose.position.z', 'float64')
  ],
  'geometry_msgs/msg/Twist': [
    field('Linear X', 'linear.x', 'float64'),
    field('Linear Y', 'linear.y', 'float64'),
    field('Linear Z', 'linear.z', 'float64'),
    field('Angular X', 'angular.x', 'float64'),
    field('Angular Y', 'angular.y', 'float64'),
    field('Angular Z', 'angular.z', 'float64')
  ],
  'sensor_msgs/msg/Imu': [
    field('Accel X', 'linear_acceleration.x', 'float64'),
    field('Accel Y', 'linear_acceleration.y', 'float64'),
    field('Accel Z', 'linear_acceleration.z', 'float64'),
    field('Gyro X', 'angular_velocity.x', 'float64'),
    field('Gyro Y', 'angular_velocity.y', 'float64'),
    field('Gyro Z', 'angular_velocity.z', 'float64')
  ],
  'sensor_msgs/msg/BatteryState': [
    field('Voltage', 'voltage', 'float32'),
    field('Current', 'current', 'float32'),
    field('Percentage', 'percentage', 'float32'),
    field('Temperature', 'temperature', 'float32')
  ],
  'sensor_msgs/msg/Temperature': [
    field('Temperature', 'temperature', 'float64'),
    field('Variance', 'variance', 'float64')
  ],
  'sensor_msgs/msg/LaserScan': [
    field('Min Range', '_computed_min_range', 'computed'),
    field('Max Range', '_computed_max_range', 'computed'),
    field('Avg Range', '_computed_avg_range', 'computed')
  ],
  'sensor_msgs/msg/PointCloud2': [
    field('Point Count', 'width', 'uint32'),
    field('Height', 'height', 'uint32'),
    field('Is Dense', 'is_dense', 'bool'),
    field('Point Step', 'point_step', 'uint32'),
    field('Row Step', 'row_step', 'uint32'),
    field('Data Length', 'data', 'computed')
  ],
  'sensor_msgs/msg/PointCloud': [
    field('Point Count', 'points', 'computed'),
    field('Channel Count', 'channels', 'computed')
  ],
  'nav_msgs/msg/Path': [
    field('Path Length', 'poses', 'computed'),
    field('Header Seq', 'header.seq', 'uint32'),
    field('Header Stamp', 'header.stamp.sec', 'uint32')
  ],
  'nav_msgs/msg/OccupancyGrid': [
    field('Width', 'info.width', 'uint32'),
    field('Height', 'info.height', 'uint32'),
    field('Resolution', 'info.resolution', 'float64'),
    field('Origin X', 'info.origin.position.x', 'float64'),
    field('Origin Y', 'info.origin.position.y', 'float64'),
    field('Origin Z', 'info.origin.position.z', 'float64')
  ],
  'geometry_msgs/msg/Pose': [
    field('Position X', 'position.x', 'float64'),
    field('Position Y', 'position.y', 'float64'),
    field('Position Z', 'position.z', 'float64'),
    field('Orientation X', 'orientation.x', 'float64'),
    field('Orientation Y', 'orientation.y', 'float64'),
    field('Orientation Z', 'orientation.z', 'float64'),
    field('Orientation W', 'orientation.w', 'float64')
  ],
  'geometry_msgs/msg/PoseStamped': [
    field('Position X', 'pose.position.x', 'float64'),
    field('Position Y', 'pose.position.y', 'float64'),
    field('Position Z', 'pose.position.z', 'float64'),
    field('Orientation X', 'pose.orientation.x', 'float64'),
    field('Orientation Y', 'pose.orientation.y', 'float64'),
    field('Orientation Z', 'pose.orientation.z', 'float64'),
    field('Orientation W', 'pose.orientation.w', 'float64'),
    field('Header Seq', 'header.seq', 'uint32')
  ],
  'geometry_msgs/msg/Vector3': [
    field('X', 'x', 'float64'),
    field('Y', 'y', 'float64'),
    field('Z', 'z', 'float64')
  ],
  'geometry_msgs/msg/Quaternion': [
    field('X', 'x', 'float64'),
    field('Y', 'y', 'float64'),
    field('Z', 'z', 'float64'),
    field('W', 'w', 'float64')
  ],
  'geometry_msgs/msg/Transform': [
    field('Translation X', 'translation.x', 'float64'),
    field('Translation Y', 'translation.y', 'float64'),
    field('Translation Z', 'translation.z', 'float64'),
    field('Rotation X', 'rotation.x', 'float64'),
    field('Rotation Y', 'rotation.y', 'float64'),
    field('Rotation Z', 'rotation.z', 'float64'),
    field('Rotation W', 'rotation.w', 'float64')
  ],
  'geometry_msgs/msg/TransformStamped': [
    field('Translation X', 'transform.translation.x', 'float64'),
    field('Translation Y', 'transform.translation.y', 'float64'),
    field('Translation Z', 'transform.translation.z', 'float64'),
    field('Rotation X', 'transform.rotation.x', 'float64'),
    field('Rotation Y', 'transform.rotation.y', 'float64'),
    field('Rotation Z', 'transform.rotation.z', 'float64'),
    field('Rotation W', 'transform.rotation.w', 'float64'),
    field('Header Seq', 'header.seq', 'uint32')
  ],
  'geometry_msgs/msg/Point': [
    field('X', 'x', 'float64'),
    field('Y', 'y', 'float64'),
    field('Z', 'z', 'float64')
  ],
  'geometry_msgs/msg/PointStamped': [
    field('X', 'point.x', 'float64'),
    field('Y', 'point.y', 'float64'),
    field('Z', 'point.z', 'float64'),
    field('Header Seq', 'header.seq', 'uint32')
  ],
  'geometry_msgs/msg/Wrench': [
    field('Force X', 'force.x', 'float64'),
    field('Force Y', 'force.y', 'float64'),
    field('Force Z', 'force.z', 'float64'),
    field('Torque X', 'torque.x', 'float64'),
    field('Torque Y', 'torque.y', 'float64'),
    field('Torque Z', 'torque.z', 'float64')
  ],
  'geometry_msgs/msg/WrenchStamped': [
    field('Force X', 'wrench.force.x', 'float64'),
    field('Force Y', 'wrench.force.y', 'float64'),
    field('Force Z', 'wrench.force.z', 'float64'),
    field('Torque X', 'wrench.torque.x', 'float64'),
    field('Torque Y', 'wrench.torque.y', 'float64'),
    field('Torque Z', 'wrench.torque.z', 'float64'),
    field('Header Seq', 'header.seq', 'uint32')
  ],
  'geometry_msgs/msg/TwistStamped': [
    field('Linear X', 'twist.linear.x', 'float64'),
    field('Linear Y', 'twist.linear.y', 'float64'),
    field('Linear Z', 'twist.linear.z', 'float64'),
    field('Angular X', 'twist.angular.x', 'float64'),
    field('Angular Y', 'twist.angular.y', 'float64'),
    field('Angular Z', 'twist.angular.z', 'float64'),
    field('Header Seq', 'header.seq', 'uint32')
  ],
  'geometry_msgs/msg/Accel': [
    field('Linear X', 'linear.x', 'float64'),
    field('Linear Y', 'linear.y', 'float64'),
    field('Linear Z', 'linear.z', 'float64'),
    field('Angular X', 'angular.x', 'float64'),
    field('Angular Y', 'angular.y', 'float64'),
    field('Angular Z', 'angular.z', 'float64')
  ],
  'geometry_msgs/msg/AccelStamped': [
    field('Linear X', 'accel.linear.x', 'float64'),
    field('Linear Y', 'accel.linear.y', 'float64'),
    field('Linear Z', 'accel.linear.z', 'float64'),
    field('Angular X', 'accel.angular.x', 'float64'),
    field('Angular Y', 'accel.angular.y', 'float64'),
    field('Angular Z', 'accel.angular.z', 'float64'),
    field('Header Seq', 'header.seq', 'uint32')
  ],
  'sensor_msgs/msg/JointState': [
    field('Joint Count', 'name', 'computed'),
    field('Position Count', 'position', 'computed'),
    field('Velocity Count', 'velocity', 'computed'),
    field('Effort Count', 'effort', 'computed')
  ],
  'sensor_msgs/msg/MagneticField': [
    field('Magnetic X', 'magnetic_field.x', 'float64'),
    field('Magnetic Y', 'magnetic_field.y', 'float64'),
    field('Magnetic Z', 'magnetic_field.z', 'float64')
  ],
  'sensor_msgs/msg/FluidPressure': [
    field('Pressure', 'fluid_pressure', 'float64'),
    field('Variance', 'variance', 'float64')
  ],
  'sensor_msgs/msg/Illuminance': [
    field('Illuminance', 'illuminance', 'float64'),
    field('Variance', 'variance', 'float64')
  ],
  'sensor_msgs/msg/Range': [
    field('Range', 'range', 'float32'),
    field('Min Range', 'min_range', 'float32'),
    field('Max Range', 'max_range', 'float32')
  ],
  'sensor_msgs/msg/RelativeHumidity': [
    field('Humidity', 'relative_humidity', 'float64'),
    field('Variance', 'variance', 'float64')
  ],
  'sensor_msgs/msg/TimeReference': [
    field('Time Ref Sec', 'time_ref.sec', 'uint32'),
    field('Time Ref Nsec', 'time_ref.nanosec', 'uint32'),
    field('Source', 'source', 'string')
  ],
  'sensor_msgs/msg/NavSatFix': [
    field('Latitude', 'latitude', 'float64'),
    field('Longitude', 'longitude', 'float64'),
    field('Altitude', 'altitude', 'float64'),
    field('Status', 'status.status', 'int8'),
    field('Service', 'status.service', 'uint16')
  ],
  'sensor_msgs/msg/Joy': [
    field('Button Count', 'buttons', 'computed'),
    field('Axis Count', 'axes', 'computed')
  ],
  'std_msgs/msg/Float64': [
    field('Data', 'data', 'float64')
  ],
  'std_msgs/msg/Float32': [
    field('Data', 'data', 'float32')
  ],
  'std_msgs/msg/Int32': [
    field('Data', 'data', 'int32')
  ],
  'std_msgs/msg/Int64': [
    field('Data', 'data', 'int64')
  ],
  'std_msgs/msg/UInt32': [
    field('Data', 'data', 'uint32')
  ],
  'std_msgs/msg/UInt64': [
    field('Data', 'data', 'uint64')
  ],
  'std_msgs/msg/Bool': [
    field('Data', 'data', 'bool')
  ],
  'std_msgs/msg/String': [
    field('Data', 'data', 'string')
  ],
  'diagnostic_msgs/msg/DiagnosticArray': [
    field('Status Count', 'status', 'computed')
  ],
  'diagnostic_msgs/msg/DiagnosticStatus': [
    field('Level', 'level', 'int8'),
    field('Name', 'name', 'string'),
    field('Message', 'message', 'string'),
    field('Hardware ID', 'hardware_id', 'string')
  ],
  'diagnostic_msgs/msg/KeyValue': [
    field('Key', 'key', 'string'),
    field('Value', 'value', 'string')
  ],
  'control_msgs/msg/JointControllerState': [
    field('Set Point', 'set_point', 'float64'),
    field('Process Value', 'process_value', 'float64'),
    field('Process Value Dot', 'process_value_dot', 'float64'),
    field('Error', 'error', 'float64'),
    field('Time Step', 'time_step', 'float64'),
    field('Command', 'command', 'float64')
  ],
  'control_msgs/msg/PidState': [
    field('Timestamp', 'header.stamp.sec', 'uint32'),
    field('P', 'p', 'float64'),
    field('I', 'i', 'float64'),
    field('D', 'd', 'float64'),
    field('I Clamp', 'i_clamp', 'float64'),
    field('Antiwindup', 'antiwindup', 'bool')
  ],
  'trajectory_msgs/msg/JointTrajectory': [
    field('Joint Count', 'joint_names', 'computed'),
    field('Point Count', 'points', 'computed')
  ],
  'trajectory_msgs/msg/JointTrajectoryPoint': [
    field('Position Count', 'positions', 'computed'),
    field('Velocity Count', 'velocities', 'computed'),
    field('Acceleration Count', 'accelerations', 'computed'),
    field('Effort Count', 'effort', 'computed'),
    field('Time From Start', 'time_from_start.sec', 'int32')
  ]
}

export const defaultChartFields = messageType => fieldsByType[messageType] || [
  { name: '正在解析...', path: '_parsing', type: 'parsing', isParsing: true }
]

// Classify scalar fields, not message types. A scalar from an unknown ROS
// package is just as plottable as one from geometry_msgs.
const types = {
  float: { category: 'numeric', description: '浮点数值', icon: '📊' },
  int: { category: 'numeric', description: '整数值', icon: '📊' },
  bool: { category: 'numeric', description: '布尔值', icon: '📊' },
  text: { category: 'text', description: '文本数据', icon: '📝' },
  computed: { category: 'computed', description: '计算字段', icon: '🧮' },
  unknown: { category: 'unknown', description: '未知类型', icon: '❓' }
}

export function getFieldTypeInfo(type) {
  if (/^(float\d*|double)$/i.test(type)) return types.float
  if (/^u?int\d*$/i.test(type)) return types.int
  if (/^bool(ean)?$/i.test(type)) return types.bool
  if (/^computed$/i.test(type)) return types.computed
  if (/^(string|char|byte)$/i.test(type)) return types.text
  return types.unknown
}

export function isFieldPlottable(type) {
  const kind = getFieldTypeInfo(type)
  return kind.category === 'numeric' || kind === types.computed
}
