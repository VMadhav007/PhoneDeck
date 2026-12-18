"""Maintain the native Android client's ADB reverse mapping."""

import subprocess
from contextlib import contextmanager
from threading import Event, Thread

ADB = ["adb", "-d"]


@contextmanager
def maintain_usb_forward(*ports):
    endpoints = [f"tcp:{port}" for port in ports]
    stopped = Event()

    def watch():
        while not stopped.is_set():
            try:
                mappings = subprocess.run([*ADB, "reverse", "--list"], capture_output=True,
                                          text=True, timeout=3)
                if mappings.returncode == 0:
                    active = {tuple(row.split()[-2:]) for row in mappings.stdout.splitlines()}
                    for endpoint in endpoints:
                        if stopped.is_set():
                            break
                        if (endpoint, endpoint) in active:
                            continue
                        result = subprocess.run([*ADB, "reverse", endpoint, endpoint],
                                                capture_output=True, timeout=3)
                        if result.returncode == 0:
                            print(f"PhoneDeck USB forwarding ready on {endpoint}.", flush=True)
            except FileNotFoundError:
                print("Install adb to enable automatic USB connection.", flush=True)
                return
            except (OSError, subprocess.TimeoutExpired):
                pass
            stopped.wait(2)

    worker = Thread(target=watch, daemon=True)
    worker.start()
    try:
        yield
    finally:
        stopped.set()
        worker.join()
