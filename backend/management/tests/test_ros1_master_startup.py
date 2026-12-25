"""Checks for the opt-in local ROS1 Master launcher; no ROS install needed."""
import importlib.util
import os
from pathlib import Path
import subprocess
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location('ros1_master', ROOT / 'scripts/ros1-master.py')
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


class MasterStartupTests(unittest.TestCase):
    def test_only_explicit_loopback_addresses_allow_autostart(self):
        for uri in ['http://127.0.0.1:11311', 'http://localhost:11311', 'http://[::1]:11311']:
            self.assertEqual(helper.local_port(uri), 11311)
        for uri in ['http://192.168.1.10:11311', 'http://robot:11311', 'https://localhost:11311']:
            with self.assertRaises(ValueError):
                helper.local_port(uri)

    def test_ros2_does_not_require_master(self):
        result = subprocess.run(
            ['bash', '-eu', '-c', 'source "$1"; ROS_VERSION=2; ROS1_AUTOSTART_MASTER=true; ensure_ros_master',
             'bash', str(ROOT / 'start.sh')], capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_supervisor_handles_both_outage_and_fast_restart(self):
        for probes, launches in [
            ([11, None, 11], 1),        # transient transport failure
            ([11, None, None, 11], 2),  # restarted with same PID
            ([11, 12, 12], 2),          # PID changed between probes
            ([None, None], 0),
        ]:
            with self.subTest(probes=probes):
                stop = Mock()
                stop.is_set.return_value = False
                def tick(_):
                    stop.is_set.return_value = stop.wait.call_count >= len(probes)
                stop.wait.side_effect = tick
                children = [Mock() for _ in range(launches)]
                for child in children:
                    child.poll.return_value = None
                with patch.object(helper, 'master_pid', side_effect=probes), \
                     patch.object(helper.subprocess, 'Popen', side_effect=children) as launch:
                    self.assertEqual(helper.supervise_native('test', ['native'], stop), 0)
                self.assertEqual(launch.call_count, launches)
                for child in children:
                    child.terminate.assert_called_once_with()
                    child.wait.assert_called_once()

    def test_supervisor_does_not_restart_failed_native(self):
        child = Mock(returncode=9)
        child.poll.return_value = 9
        stop = Mock()
        stop.is_set.return_value = False
        with patch.object(helper, 'master_pid', return_value=11), \
             patch.object(helper.subprocess, 'Popen', return_value=child) as launch:
            self.assertEqual(helper.supervise_native('test', ['native'], stop), 9)
        launch.assert_called_once()
        child.terminate.assert_not_called()

    def test_remote_master_cannot_be_started(self):
        result = subprocess.run(
            ['python3', str(ROOT / 'scripts/ros1-master.py'), 'validate-local'],
            env={**os.environ, 'ROS_MASTER_URI': 'http://192.0.2.1:11311'},
            capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('loopback', result.stdout)


if __name__ == '__main__':
    unittest.main()
