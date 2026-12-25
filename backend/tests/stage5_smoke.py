"""ROS2 isolated live checks. Owns all child processes; never uses project .env.

source /opt/ros/humble/setup.bash
backend/management/.venv/bin/python backend/tests/stage5_smoke.py --duration 180
The default synthetic scan fixture needs no local dataset. Pass --data-root
local_data to exercise the outdoor map and trajectory instead.
"""
import argparse
import asyncio
import json
import os
from pathlib import Path
import signal
import socket
import struct
import subprocess
import tempfile
import time
import urllib.request

import psutil
import websockets

ROOT = Path(__file__).resolve().parents[2]
CHILDREN = []
LOGS = []
PORT = 18752
URL = f'ws://127.0.0.1:{PORT}/ws/v2/ros'
HTTP = f'http://127.0.0.1:{PORT}/api/v2/ros'
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def http(path):
    with OPENER.open(f'{HTTP}/{path}', timeout=3) as response:
        return json.load(response)


def start(name, args, env):
    log = (log_dir / f'{name}.log').open('w')
    LOGS.append(log)
    process = subprocess.Popen(args, cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
    CHILDREN.append(process)
    return process


def stop(process):
    if process.poll() is None:
        process.send_signal(signal.SIGTERM)
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


async def ready(process):
    for _ in range(100):
        assert process.poll() is None, f'Native process exited; see {log_dir}'
        try:
            if http('health')['ready']:
                return
        except OSError:
            pass
        await asyncio.sleep(.1)
    raise AssertionError('Native service did not become ready')


async def connect():
    ws = await websockets.connect(URL, proxy=None, max_size=20*1024*1024, max_queue=1)
    assert json.loads(await ws.recv())['capabilities']['stage'] == 5
    return ws


async def request(ws, method, **params):
    rid = str(time.monotonic_ns())
    await ws.send(json.dumps(dict(version=2, id=rid, method=method, params=params)))
    while True:
        frame = await asyncio.wait_for(ws.recv(), 5)
        if isinstance(frame, str):
            event = json.loads(frame)
            if event.get('id') == rid:
                assert event['ok'], event
                return event['result']


async def subscribe(ws, topic, kind='sensor_msgs/msg/PointCloud2'):
    return await request(ws, 'topics.subscribe', topic=topic, type=kind)


async def cloud(ws):
    while True:
        frame = await asyncio.wait_for(ws.recv(), 5)
        if isinstance(frame, bytes):
            n = struct.unpack_from('<I', frame, 8)[0]
            return json.loads(frame[12:12+n]), frame[(12+n+3)&~3:]


async def expect_reader(node, topic, reliability):
    # The ROS graph may briefly show zero or two endpoints during replacement.
    expected = [] if reliability is None else [reliability]
    deadline = time.monotonic() + 5
    while True:
        readers = node.get_subscriptions_info_by_topic(topic)
        policies = [r.qos_profile.reliability.name for r in readers]
        if policies == expected:
            return
        assert time.monotonic() < deadline, (topic, expected, policies)
        await asyncio.sleep(.05)


async def check_delta_burst(node):
    from sensor_msgs.msg import PointCloud2, PointField
    topic = '/v2_test/cloud_burst'
    pub = node.create_publisher(PointCloud2, topic, 64)
    data = struct.pack('<4f', 1, 2, 3, 42) * 1024
    sample = PointCloud2(height=1, width=1024, point_step=16, row_step=len(data), data=data)
    sample.fields = [PointField(name=name, offset=i*4, datatype=7, count=1)
                     for i, name in enumerate(('x', 'y', 'z', 'intensity'))]
    latest, deltas = await connect(), await connect()

    def check_stream(count, depth):
        streams = [s for s in http('metrics')['streams'] if s['topic'] == topic]
        assert len(streams) == 1 and streams[0]['clients'] == count, streams
        assert streams[0]['cloud_history_depth'] == depth, streams

    try:
        await subscribe(latest, topic)
        await expect_reader(node, topic, 'BEST_EFFORT')
        check_stream(1, 1)
        pub.publish(sample)
        await cloud(latest)
        await request(deltas, 'topics.subscribe', topic=topic, type='sensor_msgs/msg/PointCloud2', incremental=True)
        await expect_reader(node, topic, 'RELIABLE')
        check_stream(2, 32)
        for seq in range(1, 33):
            sample.header.stamp.sec = seq
            pub.publish(sample)
        received = []
        while len(received) < 32:
            meta, payload = await cloud(deltas)
            assert payload == data
            seq = meta['msg']['header']['stamp']['sec']
            if seq:  # The cached pre-upgrade snapshot has stamp zero.
                received.append(seq)
        assert received == list(range(1, 33)), received
        assert (await request(deltas, 'session.stats'))['queue']['evicted_frames'] == 0
        await request(deltas, 'topics.unsubscribe', topic=topic)
        await expect_reader(node, topic, 'BEST_EFFORT')
        check_stream(1, 1)
        sample.header.stamp.sec = 33
        pub.publish(sample)
        while (await cloud(latest))[0]['msg']['header']['stamp']['sec'] != 33:
            pass  # Drain any preceding snapshots before checking the new reader.
        # No other ROS traffic should be needed to release an idle DDS reader.
        await request(latest, 'topics.unsubscribe', topic=topic)
        await expect_reader(node, topic, None)
        assert pub.get_subscription_count() == 0
    finally:
        await deltas.close()
        await latest.close()
        node.destroy_publisher(pub)


def synthetic_dataset(root):
    """Generate an XYZ PLY and a TUM route for the actual simulator, not fake ROS packets."""
    import numpy as np

    cloud = root / 'OutdoorRoad_cut0_accumulating_01' / 'map.ply'
    route = root / 'OutdoorRoad_cut0_glim_cpu_01' / 'dump' / 'traj_lidar.txt'
    cloud.parent.mkdir(parents=True)
    route.parent.mkdir(parents=True)
    angle, z = np.meshgrid(np.arange(480) * (2 * np.pi / 480), np.arange(96) * .08 - 2)
    radius = 11 + np.sin(angle * 7)
    points = np.stack([radius * np.cos(angle), radius * np.sin(angle), z], axis=-1).reshape(-1, 3)
    with cloud.open('xb') as stream:
        stream.write((f'ply\nformat binary_little_endian 1.0\nelement vertex {len(points)}\n'
                      'property float x\nproperty float y\nproperty float z\nend_header\n').encode('ascii'))
        points.astype('<f4').tofile(stream)
    t = np.arange(41)
    trajectory = np.zeros((len(t), 8))
    trajectory[:, 0], trajectory[:, 1], trajectory[:, 2], trajectory[:, 7] = t, t * .2 - 4, np.sin(t * .2), 1
    np.savetxt(route, trajectory)
    return root


async def run(args):
    # Do not inherit a real robot's domain or processing settings.
    env = {k:v for k,v in os.environ.items() if not k.startswith('CLOUDTRACE_POINTCLOUD_')}
    env.update(ROS_DOMAIN_ID='197', ROS_LOCALHOST_ONLY='1', ROS_PUBLISH_TOPIC_ALLOWLIST='',
               OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1')
    os.environ.update(ROS_DOMAIN_ID='197', ROS_LOCALHOST_ONLY='1')
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        probe.bind(("127.0.0.1", PORT))  # Refuse an occupied test port.
    native_path = str(ROOT/'backend/build/ros2/cloudtrace_native')
    native = start('native', [native_path, '--port', str(PORT)], env)
    await ready(native)
    fixture = start('fixture', [str(ROOT/'backend/build/ros2/ros_fixture')], env)
    # Existing byte-fidelity, control, unsubscribe and origin checks.
    smoke = start('baseline', [str(ROOT/'backend/management/.venv/bin/python'), 'backend/tests/smoke.py', '--url', URL, '--middleware', 'ros2'], env)
    deadline = time.monotonic()+60
    while smoke.poll() is None:
        assert time.monotonic()<deadline, 'Baseline smoke timed out'
        await asyncio.sleep(.1)
    assert smoke.returncode == 0, 'Baseline smoke failed'
    first, second = await connect(), await connect()
    await subscribe(first, '/v2_test/points')
    await cloud(first)
    await subscribe(second, '/v2_test/points')
    await cloud(second)
    streams = http('metrics')['streams']
    assert len(streams) == 1 and streams[0]['clients'] == 2, streams
    import rclpy
    from sensor_msgs.msg import PointCloud2, PointField
    rclpy.init()
    node = rclpy.create_node('cloudtrace_stage5_observer')
    await expect_reader(node, '/v2_test/points', 'BEST_EFFORT')
    # The fixture offers best-effort only. Incremental mode must still match it.
    await request(first, 'topics.unsubscribe', topic='/v2_test/points')
    await request(first, 'topics.subscribe', topic='/v2_test/points',
                  type='sensor_msgs/msg/PointCloud2', incremental=True)
    await cloud(first)
    await cloud(first)  # not just snapshot replay
    await expect_reader(node, '/v2_test/points', 'BEST_EFFORT')
    await first.close()
    await cloud(second)
    await second.close()
    stop(fixture)
    await asyncio.wait_for(check_delta_burst(node), timeout=20)
    # A malformed sample emits a bounded error and a valid subsequent sample recovers.
    publisher = node.create_publisher(PointCloud2, '/v2_test/invalid', 1)
    client = await connect()
    await subscribe(client, '/v2_test/invalid')
    bad = PointCloud2(height=1, width=1, point_step=12, row_step=12, data=b'x')
    good = PointCloud2(height=1, width=1, point_step=12, row_step=12, data=bytes(12))
    good.fields = [PointField(name=n, offset=i*4, datatype=7, count=1) for i,n in enumerate('xyz')]
    for _ in range(30):
        rclpy.spin_once(node, timeout_sec=.05)
        if publisher.get_subscription_count():
            break
    publisher.publish(bad)
    event = json.loads(await asyncio.wait_for(client.recv(), 5))
    assert event['event'] == 'topic.error' and event['error']['code'] == 'conversion_failed'
    publisher.publish(good)
    await cloud(client)
    assert http('metrics')['streams'][0]['conversion_errors'] == 1
    await client.close()
    node.destroy_node()
    rclpy.shutdown()
    stop(native)
    # Explicit filtering and rate limiting, retaining intensity and original timestamp.
    filtered_env = dict(env, CLOUDTRACE_POINTCLOUD_MAX_HZ='2', CLOUDTRACE_POINTCLOUD_VOXEL_SIZE='1',
                        CLOUDTRACE_POINTCLOUD_CROP='0,0,0,3,3,3', CLOUDTRACE_POINTCLOUD_TOPICS='/v2_test/points')
    native = start('filtered', [native_path, '--port', str(PORT)], filtered_env)
    await ready(native)
    fixture = start('fixture-filtered', [str(ROOT/'backend/build/ros2/ros_fixture')], env)
    client = await connect()
    await subscribe(client, '/v2_test/points')
    metadata, data = await cloud(client)
    assert metadata['msg']['width'] == 1 and metadata['msg']['row_step'] == 16
    assert data == struct.pack('<4f', 1,2,3,42)
    assert metadata['msg']['header']['stamp'] == {'sec':777, 'nanosec':1234}
    await asyncio.sleep(2)
    metrics = http('metrics')['streams'][0]
    assert metrics['throttled'] > 0 and metrics['encoded'] <= 6, metrics
    await client.close()
    stop(fixture)
    stop(native)
    # Three reading clients and one deliberately stalled socket.
    native = start('soak-native', [native_path, '--port', str(PORT)], env)
    await ready(native)
    data_root = args.data_root or synthetic_dataset(log_dir / 'data')
    simulator = start('simulator', [
        str(ROOT / 'backend/management/.venv/bin/python'), 'tools/simulation/simulate_uav.py',
        '--no-config', '--data-root', str(data_root)
    ], env)
    clients = [await connect() for _ in range(3)]
    for ws in clients:
        await subscribe(ws, '/sim/uav/points')
        await subscribe(ws, '/sim/uav/odom', 'nav_msgs/msg/Odometry')
    slow = await connect()
    slow.transport.get_extra_info('socket').setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4096)
    await subscribe(slow, '/sim/uav/points')
    counts = [0]*3
    async def reader(index):
        async for frame in clients[index]:
            if isinstance(frame, bytes):
                counts[index] += 1
    tasks = [asyncio.create_task(reader(i)) for i in range(3)]
    observer = await connect()
    memory, pings = [], []
    started = time.monotonic()
    while time.monotonic()-started < args.duration:
        assert native.poll() is None, f'Native service exited; see {log_dir}/soak-native.log'
        assert simulator.poll() is None, f'Simulator exited; see {log_dir}/simulator.log'
        assert all(not task.done() for task in tasks)
        memory.append(psutil.Process(native.pid).memory_info().rss)
        t = time.monotonic()
        await request(observer, 'ping')
        pings.append((time.monotonic()-t)*1000)
        await asyncio.sleep(1)
    metrics = http('metrics')
    points = next(s for s in metrics['streams'] if s['topic']=='/sim/uav/points')
    assert len(metrics['streams']) == 2 and points['clients'] in (3,4), metrics
    assert all(n > args.duration*3 for n in counts), counts
    assert points['conversion_errors'] == 0 and max(pings) < 2000, metrics
    report = dict(duration_seconds=args.duration, fast_client_clouds=counts, shared_streams=metrics,
                  rss_min_mb=min(memory)/2**20, rss_max_mb=max(memory)/2**20,
                  ping_max_ms=max(pings), ping_p95_ms=sorted(pings)[int(.95*(len(pings)-1))],
                  dds_subscription_count_verified=1, delta_burst_passed=True, baseline_passed=True, error_recovery_passed=True,
                  filtering_passed=True, rate_limit_passed=True)
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    for ws in clients+[observer]:
        await ws.close()
    slow.transport.abort()
    await asyncio.sleep(.5)
    assert http('metrics')['shared_streams'] == 0, 'Stream leak after disconnect'
    report['all_streams_released'] = True
    Path(args.output).write_text(json.dumps(report, indent=2)+'\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--data-root', type=Path, help='Use an existing outdoor dataset instead of synthetic geometry')
    parser.add_argument('--duration', type=int, default=180)
    parser.add_argument('--output', help='JSON report (defaults to the run directory)')
    args = parser.parse_args()
    if args.duration < 10:
        parser.error('duration must be at least 10 seconds')
    log_dir = Path(tempfile.mkdtemp(prefix='cloudtrace-stage5-'))
    print(f'Run directory: {log_dir}', flush=True)
    if not args.output:
        args.output = log_dir / 'results.json'
    try:
        asyncio.run(run(args))
    finally:
        for process in reversed(CHILDREN):
            stop(process)
        for log in LOGS:
            log.close()
