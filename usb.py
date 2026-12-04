"""Run the Expo development server and Android USB port forwards."""

import os
import subprocess
from contextlib import ExitStack, contextmanager
from pathlib import Path
from threading import Event, Thread
from time import monotonic, sleep
from urllib.error import URLError
from urllib.request import urlopen

METRO_PORT = 8081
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


def metro_ready(port):
    try:
        with urlopen(f"http://127.0.0.1:{port}/status", timeout=1) as response:
            return response.read() == b"packager-status:running"
    except (OSError, URLError):
        return False


def reverse(port, cleanup):
    endpoint = f"tcp:{port}"
    mappings = subprocess.check_output([*ADB, "reverse", "--list"], text=True)
    if any(row.split()[-2:] == [endpoint, endpoint] for row in mappings.splitlines()):
        return
    subprocess.run([*ADB, "reverse", "--no-rebind", endpoint, endpoint], check=True)
    cleanup.callback(subprocess.run, [*ADB, "reverse", "--remove", endpoint], check=False)


def stop(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def run_usb(server, *, production=False, metro_port=METRO_PORT, clear=False):
    mobile = Path(__file__).resolve().with_name("mobile")
    expo = mobile / "node_modules/expo/bin/cli"
    if not expo.is_file():
        raise OSError("Install the mobile dependencies with npm ci --prefix mobile.")
    if metro_ready(metro_port):
        raise OSError(f"Metro is already running on port {metro_port}. Stop it before launching PhoneDeck.")
    package = subprocess.run(
        [*ADB, "shell", "pm", "path", "host.exp.exponent"], text=True, capture_output=True,
    )
    if package.returncode or not package.stdout.startswith("package:"):
        raise OSError("Connect and authorize one Android phone over USB, then install Expo Go 58 on it.")

    with ExitStack() as cleanup:
        reverse(server.server_port, cleanup)
        reverse(metro_port, cleanup)
        env = {**os.environ, "EXPO_OFFLINE": "1",
               "EXPO_PUBLIC_PHONEDECK_PORT": str(server.server_port)}
        env.pop("CI", None)  # Metro disables file watching in CI mode.
        command = ["node", str(expo), "start", "--go", "--localhost", "--port", str(metro_port)]
        if clear:
            command.append("--clear")
        if production:
            command.extend(["--no-dev", "--minify"])
        process = subprocess.Popen(command, cwd=mobile, env=env)
        cleanup.callback(stop, process)
        deadline = monotonic() + 60
        while not metro_ready(metro_port):
            if process.poll() is not None:
                raise OSError(f"Metro exited with status {process.returncode}.")
            if monotonic() >= deadline:
                raise OSError("Metro did not start within 60 seconds.")
            sleep(0.25)

        bridge = Thread(target=server.serve_forever, daemon=True)
        bridge.start()
        cleanup.callback(bridge.join)
        cleanup.callback(server.shutdown)
        url = f"exp://127.0.0.1:{metro_port}"
        subprocess.run([*ADB, "shell", "am", "start", "-W", "-a", "android.intent.action.VIEW",
                        "-d", f"{url}?__expo_disable_fab=1", "-p", "host.exp.exponent"], check=True)
        print(f"PhoneDeck USB session at {url}. Press Ctrl+C to stop.", flush=True)
        with maintain_usb_forward(server.server_port, metro_port):
            if process.wait():
                raise OSError(f"Metro exited with status {process.returncode}.")
