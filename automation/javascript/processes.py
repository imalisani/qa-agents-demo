"""Run fixed subprocesses with bounded streams and explicit cleanup outcomes."""
import os
from pathlib import Path
import signal
import subprocess
import threading
import time


class CleanupUnknown(RuntimeError):
    pass


def stop(process):
    if process is None:
        return
    if os.name == "nt":
        if process.poll() is not None:
            return
        try:
            result = subprocess.run(
                [str(Path(os.environ["SystemRoot"]) / "System32/taskkill.exe"),
                 "/F", "/T", "/PID", str(process.pid)],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10, check=False
            )
            if result.returncode:
                raise CleanupUnknown("taskkill could not confirm tree termination")
        except (OSError, subprocess.TimeoutExpired, CleanupUnknown) as error:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)
            raise CleanupUnknown("tree termination unconfirmed") from error
    else:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    process.wait(timeout=10)


class BoundedProcess:
    def __init__(self, args, cwd, env, limit=1024**2):
        self.process = subprocess.Popen(
            args, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, start_new_session=os.name != 'nt'
        )
        self.limit = limit
        self.output = bytearray()
        self.exceeded = threading.Event()
        self.reader = threading.Thread(target=self._drain, daemon=True)
        self.reader.start()

    def _drain(self):
        with self.process.stdout as stream:
            while chunk := stream.read1(65536):
                if len(self.output) + len(chunk) > self.limit:
                    self.exceeded.set()
                    return
                self.output.extend(chunk)

    def wait(self, seconds):
        deadline = time.monotonic() + seconds
        while self.process.poll() is None:
            if self.exceeded.wait(0.05):
                raise RuntimeError("runner output limit")
            if time.monotonic() >= deadline:
                raise TimeoutError("runner deadline")
        self.reader.join(timeout=2)
        if self.reader.is_alive():
            raise CleanupUnknown("descendant holds runner output")
        if self.exceeded.is_set():
            raise RuntimeError("runner output limit")
        return self.process.returncode

    def stop(self):
        stop(self.process)
        self.reader.join(timeout=2)
        if self.reader.is_alive():
            raise CleanupUnknown("descendant holds runner output")
