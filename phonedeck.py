import argparse
import ipaddress
import json
import os
from contextlib import ExitStack, closing

import desktop_devices
import desktop_media
import desktop_radios
from desktop_monitor import Monitor, MonitorError, MonitorConflict
from desktop_mouse import MouseError
from desktop_playback import PlaybackFeed
import secrets
import socket
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from usb import METRO_PORT, maintain_usb_forward, run_usb

if sys.platform == "win32":
    from windows_bridge import media as playback, shortcuts as windows_shortcuts
    from windows_bridge.mouse import Mouse
    try:
        from windows_bridge.metrics import Metrics, Processes
    except ImportError:
        Metrics = Processes = None
else:
    from desktop_mouse import Mouse
    from pc_metrics import Metrics
    from pc_processes import Processes
    playback = desktop_media

# Each entry is a button label followed by the desktop command and its arguments.
radio_settings = {}
if sys.platform == "win32":
    apps = windows_shortcuts.available
elif sys.platform == "darwin":
    apps = {
        "Files": ["open", str(Path.home())],
        "TextEdit": ["open", "-a", "TextEdit"],
        "Calculator": ["open", "-a", "Calculator"],
    }
else:
    import shutil

    def installed(*commands):
        return next((command for command in commands if shutil.which(command[0])), None)

    gnome = "gnome" in os.getenv("XDG_CURRENT_DESKTOP", "").lower()
    # Let the session manager handle blanking and wake-on-input together.
    screen_off = ["xdg-screensaver", "activate"]
    if gnome:
        screen_off = ["busctl", "--user", "call", "org.gnome.ScreenSaver",
                      "/org/gnome/ScreenSaver", "org.gnome.ScreenSaver", "SetActive", "b", "true"]
    snip = installed(["gnome-screenshot", "-a"], ["spectacle", "-r"], ["xfce4-screenshooter", "-r"])
    if not snip and gnome:
        snip = installed(["gjs", str(Path(__file__).with_name("snip.js").resolve())])
    apps = {
        "Terminal": installed(["x-terminal-emulator"], ["gnome-terminal"], ["konsole"]),
        "VS Code": installed(["code"]),
        "Browser": installed(["x-www-browser"], ["sensible-browser"]),
        "Files": installed(["xdg-open", str(Path.home())]),
        "Spotify": installed(["spotify"], ["xdg-open", "https://open.spotify.com/"]),
        "Discord": installed(["discord"], ["xdg-open", "https://discord.com/app"]),
        "Snip": snip,
        "Task Manager": installed(["gnome-system-monitor"], ["plasma-systemmonitor"], ["xfce4-taskmanager"]),
        "Mute": installed(["wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"],
                          ["pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle"]),
        "Screen Off": installed(screen_off) if gnome or os.getenv("XDG_SESSION_TYPE") == "x11" else None,
        "Lock": installed(["xdg-screensaver", "lock"], ["loginctl", "lock-session"]),
        "Settings": installed(["gnome-control-center"], ["systemsettings"], ["xfce4-settings-manager"]),
        "Wi-Fi": None,
        "Bluetooth": None,
        "Crunchyroll": installed(["xdg-open", "https://www.crunchyroll.com/"]),
        "JioHotstar": installed(["xdg-open", "https://www.hotstar.com/in"]),
    }
    radio_settings = {
        "Wi-Fi": installed(["gnome-control-center", "wifi"]),
        "Bluetooth": installed(["gnome-control-center", "bluetooth"], ["blueman-manager"]),
    }

class Panel(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        if code != 200 or (self.command != "GET" and self.path != "/mouse"):
            super().log_request(code, size)

    def respond(self, status, payload):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def respond_mouse(self):
        # Reuse the connection for successive motion batches and send small replies promptly.
        if self.request_version == "HTTP/1.1" and self.headers.get("Connection", "").lower() != "close":
            self.protocol_version = "HTTP/1.1"
            self.close_connection = False
            self.connection.settimeout(5)
            self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        try:
            return self.respond(200, {})
        finally:
            self.protocol_version = type(self).protocol_version

    def valid_client(self):
        # A browser cannot send this header cross-origin without a successful preflight.
        if self.headers.get("X-PhoneDeck") != "app" or self.headers.get("Origin"):
            return False
        if self.headers.get("Host") != f"{self.server.server_address[0]}:{self.server.server_port}":
            return False
        key = self.server.wifi_key
        if key is None:
            return self.client_address[0] == "127.0.0.1"
        supplied = self.headers.get("X-PhoneDeck-Key", "")
        return supplied.isascii() and secrets.compare_digest(supplied, key)

    def do_GET(self):
        if not self.valid_client():
            return self.respond(403, {"error": "Check your PhoneDeck connection settings and Wi-Fi key."})
        if self.path in ("/connection", "/connection?radios=1"):
            shortcuts = []
            for label, command in apps.items():
                shortcut = {
                    "label": label,
                    "available": bool(command) or desktop_radios.available(label),
                    "picker": None if sys.platform == "win32" else desktop_devices.picker(label),
                    "settingsAvailable": bool(radio_settings.get(label)),
                }
                if self.path == "/connection?radios=1" and label in radio_settings:
                    shortcut["enabled"] = desktop_radios.read_state(label)
                shortcuts.append(shortcut)
            return self.respond(200, {
                "token": self.server.token,
                "mouse": self.server.mouse.error,
                "shortcuts": shortcuts,
            })
        if self.path == "/processes":
            if self.server.processes is None:
                return self.respond(503, {"error": "Install requirements-windows.txt for Windows process readings."})
            try:
                return self.respond(200, self.server.processes.sample())
            except OSError:
                return self.respond(503, {"error": "Process readings unavailable."})
        if self.path == "/metrics":
            if self.server.metrics is None:
                return self.respond(503, {"error": "Install requirements-windows.txt for Windows system readings."})
            try:
                readings = self.server.metrics.sample()
            except OSError:
                return self.respond(503, {"error": "System readings unavailable."})
            return self.respond(200, readings)
        if self.path == "/monitor":
            if sys.platform == "win32":
                return self.respond(503, {"error": "R24e monitor controls require the Linux bridge."})
            try:
                return self.respond(200, self.server.monitor.state())
            except MonitorError as error:
                return self.respond(503, {"error": str(error)})
        if self.path == "/media":
            try:
                return self.respond(200, playback.state())
            except desktop_media.MediaError as error:
                return self.respond(503, {"error": str(error)})
        if self.path.startswith("/media/"):
            path = urlsplit(self.path)
            query = parse_qs(path.query)
            if path.path == "/media/events":
                try:
                    return self.respond(200, self.server.playback.wait(query.get("since", [""])[0]))
                except desktop_media.MediaError as error:
                    return self.respond(503, {"error": str(error)})
                except (BrokenPipeError, ConnectionResetError):
                    return  # The phone may leave Music while the request waits for an event.
            if path.path in ("/media/lyrics", "/media/lyrics/palette"):
                track = query.get("track", [""])[0]
                try:
                    return self.respond(200, self.server.playback.track_lyrics(track, palette=path.path.endswith("/palette")))
                except (BrokenPipeError, ConnectionResetError):
                    return
        self.respond(404, {"error": "Unknown endpoint."})

    def do_POST(self):
        if not self.valid_client():
            return self.respond(403, {"error": "Check your PhoneDeck connection settings and Wi-Fi key."})
        if self.path not in ("/launch", "/media", "/monitor", "/mouse", "/processes/end", "/devices"):
            return self.respond(404, {"error": "Unknown endpoint."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= (1024 * 1024 if self.path == "/processes/end" else 2048):
                raise ValueError
            fields = parse_qs(self.rfile.read(length).decode("ascii"))
        except ValueError:
            return self.respond(400, {"error": "Invalid form."})
        if fields.get("token") != [self.server.token]:
            return self.respond(403, {"error": "The desktop bridge restarted. Try again."})
        if self.path == "/devices":
            if sys.platform == "win32":
                return self.respond(503, {"error": "Choose devices in Windows Settings from the App Dock."})
            if self.server.wifi_key and fields.get("password"):
                return self.respond(403, {"error": "Use USB to enter a new desktop Wi-Fi password."})
            try:
                return self.respond(200, desktop_devices.command(fields))
            except ValueError:
                return self.respond(400, {"error": "Invalid device request or Wi-Fi password."})
            except desktop_devices.DeviceError as error:
                return self.respond(503, {"error": str(error)})
        if self.path == "/mouse":
            try:
                self.server.mouse.command(fields)
            except ValueError:
                return self.respond(400, {"error": "Invalid mouse input."})
            except MouseError as error:
                return self.respond(503, {"error": str(error)})
            return self.respond_mouse()
        if self.path == "/monitor":
            if sys.platform == "win32":
                return self.respond(503, {"error": "R24e monitor controls require the Linux bridge."})
            try:
                [action] = fields.get("action", [])
                [value] = fields.get("value", [])
                return self.respond(200, self.server.monitor.command(action, value))
            except ValueError:
                return self.respond(400, {"error": "Invalid monitor command."})
            except MonitorConflict as error:
                return self.respond(409, {"error": str(error)})
            except MonitorError as error:
                return self.respond(503, {"error": str(error)})
        if self.path == "/processes/end":
            if sys.platform == "win32":
                return self.respond(403, {"error": "Windows process monitoring is read-only."})
            try:
                result = self.server.processes.end(fields.get("group", [""])[0], fields.get("target", []))
            except ValueError:
                return self.respond(400, {"error": "Invalid process selection."})
            return self.respond(200, result)
        if self.path == "/media":
            try:
                playback.command(fields)
            except ValueError:
                return self.respond(400, {"error": "Invalid media command."})
            except desktop_media.MediaError as error:
                return self.respond(503, {"error": str(error)})
            self.server.playback.invalidate()
            return self.respond(200, {})

        label = fields.get("app", [""])[0]
        action = fields.get("action", ["open"])
        if sys.platform == "win32":
            if action != ["open"] or not apps.get(label):
                return self.respond(400, {"error": "Unknown Windows shortcut or action."})
            try:
                message = windows_shortcuts.launch(label)
            except desktop_media.MediaError as error:
                return self.respond(503, {"error": str(error)})
            except OSError as error:
                print(error, file=sys.stderr)
                return self.respond(503, {"error": f"Windows could not open {label}."})
            return self.respond(200, {"message": message})
        if action == ["settings"]:
            command = radio_settings.get(label)
            if not command:
                return self.respond(400, {"error": "Settings shortcut unavailable."})
        elif action != ["open"]:
            return self.respond(400, {"error": "Invalid shortcut action."})
        elif label in radio_settings:
            try:
                enabled = desktop_radios.toggle(label)
            except desktop_radios.RadioError as error:
                return self.respond(503, {"error": str(error)})
            return self.respond(200, {
                "message": f"{label} turned {'on' if enabled else 'off'}.",
                "enabled": enabled,
            })
        else:
            command = apps.get(label)
        if not command:
            return self.respond(400, {"error": "Shortcut unavailable."})
        try:
            if label == "Screen Off":
                subprocess.run(command, stdin=subprocess.DEVNULL, check=True, timeout=5)
                message = "Screen blanking requested. Press Shift on the PC to wake it."
            else:
                subprocess.Popen(command, stdin=subprocess.DEVNULL)
                message = f"Opening {label} settings." if action == ["settings"] else f"Launch requested for {label}."
        except (OSError, subprocess.SubprocessError) as error:
            print(error, file=sys.stderr)
            return self.respond(503, {"error": f"Could not launch {label}. Check the desktop terminal."})
        return self.respond(200, {"message": message})


def main():
    if sys.platform == "linux":
        # Linux process monitors read the main thread's comm name.
        from ctypes import CDLL
        pr_set_name = 15
        CDLL(None).prctl(pr_set_name, b"PhoneDeck", 0, 0, 0)

    parser = argparse.ArgumentParser()
    parser.add_argument("--wifi", metavar="PC_IPV4",
                        help="Also listen on this LAN IPv4 address with a Wi-Fi pairing key.")
    parser.add_argument("--usb", action="store_true")
    parser.add_argument("--clear", action="store_true",
                        help="Clear Metro's cache before starting the Expo Go session.")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--metro-port", type=int, default=METRO_PORT,
                        help="Set the Expo Go development server port.")
    parser.add_argument("--production", action="store_true",
                        help="Serve production-mode JavaScript in Expo Go over USB.")
    args = parser.parse_args()
    if args.production and not args.usb:
        parser.error("--production requires --usb")
    if args.clear and not args.usb:
        parser.error("--clear requires --usb")
    if args.usb and (not 1 <= args.metro_port <= 65535 or args.metro_port == args.port):
        parser.error("--metro-port must be between 1 and 65535 and differ from --port")
    if args.wifi:
        try:
            address = ipaddress.IPv4Address(args.wifi)
        except ValueError:
            parser.error("--wifi requires the PC's LAN IPv4 address")
        if address.is_loopback or address.is_unspecified or address.is_multicast:
            parser.error("--wifi requires a specific LAN interface address")

    with ExitStack() as stack:
        server = stack.enter_context(ThreadingHTTPServer(("127.0.0.1", args.port), Panel))
        mouse = stack.enter_context(closing(Mouse()))
        server.processes = Processes() if Processes else None
        server.metrics = Metrics() if Metrics else None
        server.monitor = None if sys.platform == "win32" else Monitor()
        server.mouse = mouse
        server.playback = stack.enter_context(closing(PlaybackFeed(playback)))
        server.token = secrets.token_hex(32)
        server.wifi_key = None
        if args.wifi:
            wifi = stack.enter_context(ThreadingHTTPServer((args.wifi, server.server_port), Panel))
            wifi.processes = server.processes
            wifi.metrics = server.metrics
            wifi.monitor = server.monitor
            wifi.mouse = server.mouse
            wifi.playback = server.playback
            wifi.token = server.token
            wifi.wifi_key = secrets.token_hex(16)
            Thread(target=wifi.serve_forever, daemon=True).start()
            stack.callback(wifi.shutdown)
            print(f"PhoneDeck Wi-Fi address: {args.wifi}:{wifi.server_port}", flush=True)
            print(f"PhoneDeck Wi-Fi key: {wifi.wifi_key}", flush=True)
        print(f"PhoneDeck bridge listening on 127.0.0.1:{server.server_port}.", flush=True)
        if args.usb:
            run_usb(server, production=args.production, metro_port=args.metro_port, clear=args.clear)
        else:
            with maintain_usb_forward(server.server_port):
                server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
