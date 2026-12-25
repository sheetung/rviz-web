#!/usr/bin/env python3
"""Check or start a ROS1 Master and supervise native registrations across restarts."""
import argparse
import os
import signal
import subprocess
import threading
from urllib.parse import urlparse
from xmlrpc.client import Error, ServerProxy, Transport
from xml.parsers.expat import ExpatError


class TimeoutTransport(Transport):
    def make_connection(self, host):
        connection = super().make_connection(host)
        connection.timeout = 2
        return connection


def local_port(uri):
    parsed = urlparse(uri)
    if parsed.scheme != 'http' or parsed.hostname not in ('localhost', '127.0.0.1', '::1'):
        raise ValueError('Automatic Master startup requires a loopback ROS_MASTER_URI')
    return parsed.port or 11311


def master_pid(uri):
    try:
        with ServerProxy(uri, transport=TimeoutTransport()) as master:
            code, _, pid = master.getPid('/cloudtrace_start')
            if code == 1 and isinstance(pid, int) and pid > 0:
                return pid
    except (OSError, Error, ExpatError):
        pass
    return None


def supervise_native(uri, command, stopped):
    """Only replace our own native process after a Master outage or PID change."""
    child = None
    previous = None
    failures = 0
    try:
        while not stopped.is_set():
            pid = master_pid(uri)
            if stopped.is_set():
                break
            if child is not None and child.poll() is not None:
                return child.returncode  # Don't hide unrelated backend failures.
            failures = failures + 1 if pid is None else 0
            # A dropped probe alone does not invalidate TCPROS peer connections.
            if child is not None and (failures >= 2 or (pid and pid != previous)):
                print('ROS1 Master lost or restarted; resetting native registrations', flush=True)
                stop_native(child)
                child = None
            if pid and child is None and not stopped.is_set():
                previous = pid
                child = subprocess.Popen(command)
            stopped.wait(1)
    finally:
        if child is not None:
            stop_native(child)
    return 0


def stop_native(child):
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=1.5)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=('check', 'validate-local', 'run', 'supervise'))
    parser.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    uri = os.environ.get('ROS_MASTER_URI', 'http://127.0.0.1:11311')
    try:
        if args.action in ('supervise', 'run'):
            stopped = threading.Event()
            for sig in (signal.SIGINT, signal.SIGTERM):
                signal.signal(sig, lambda *_: stopped.set())
        if args.action == 'supervise':
            if not args.command:
                parser.error('supervise needs a native command')
            return supervise_native(uri, args.command, stopped)
        if args.action == 'check':
            with ServerProxy(uri, transport=TimeoutTransport()) as master:
                code, reason, _ = master.getUri('/cloudtrace_start')
                if code != 1:
                    raise RuntimeError(reason)
        else:
            port = local_port(uri)
            if args.action == 'validate-local':
                return 0
            from rosmaster.master import Master
            master = Master(port)
            try:
                master.start()
                print(f'Local ROS1 Master ready: {uri}', flush=True)
                stopped.wait()
            finally:
                master.stop()
    except Exception as error:
        print(f'ROS1 Master {uri}: {error}', flush=True)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
