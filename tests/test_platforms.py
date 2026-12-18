"""Protocol and provider tests that are safe to run without desktop hardware."""
import asyncio
import ctypes
import json
import subprocess
import sys
import unittest
from datetime import timedelta
from http.client import HTTPConnection
from threading import Thread
from types import SimpleNamespace as Record
from unittest.mock import AsyncMock, Mock, patch
from urllib.parse import urlencode

import phonedeck
from monitor_core import MonitorConflict
from playback_core import artwork_palette
from windows_backend import devices, media, mouse, monitor


class Selection(unittest.TestCase):
    def test_only_native_providers_loaded(self):
        # A fresh interpreter checks the actual entry point before test imports.
        subprocess.run([sys.executable, "-c", """
import sys, phonedeck
if sys.platform == 'win32':
    assert not set(sys.modules).intersection({'desktop_media', 'desktop_mouse', 'desktop_monitor',
        'desktop_devices', 'desktop_radios', 'pc_processes', 'pc_metrics', 'desktop_playback',
        'linux_shortcuts', 'gi'})
    assert 'winrt' not in sys.modules
else:
    assert 'windows_backend' not in sys.modules
"""], check=True)

    @unittest.skipUnless(sys.platform == "linux", "Linux host simulation")
    def test_windows_branch_without_linux_providers(self):
        subprocess.run([sys.executable, "-c", """
import asyncio, ctypes, http.server, sys, urllib.request, shutil, types
shutil.which = lambda name: None
sys.modules["psutil"] = types.ModuleType("psutil")
sys.platform = 'win32'
import phonedeck
assert phonedeck.Mouse.__module__ == 'windows_backend.mouse'
assert phonedeck.Monitor.__module__ == 'windows_backend.monitor'
assert not any(m.startswith(('desktop_', 'pc_')) and m != 'desktop_lyrics' for m in sys.modules)
assert 'winrt' not in sys.modules and 'gi' not in sys.modules
"""], check=True)

    def test_local_connection_and_authentication(self):
        with phonedeck.ThreadingHTTPServer(("127.0.0.1", 0), phonedeck.Panel) as server:
            server.token = "test"
            server.wifi_key = None
            server.mouse = Record(error=None)
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                def request(path, form=None, headers=None):
                    client = HTTPConnection(*server.server_address, timeout=4)
                    try:
                        client.request("GET" if form is None else "POST", path,
                                       None if form is None else urlencode(form),
                                       {"X-PhoneDeck": "app"} if headers is None else headers)
                        response = client.getresponse()
                        return response.status, json.loads(response.read())
                    finally:
                        client.close()
                self.assertEqual(request("/connection", headers={})[0], 403)
                status, data = request("/connection")
                self.assertEqual(status, 200)
                self.assertEqual(data["platform"], sys.platform)
                labels = {item["label"] for item in data["shortcuts"]}
                self.assertTrue({"Files", "Mute", "Wi-Fi", "Bluetooth", "Snip"} <= labels)
                self.assertEqual(request("/launch", {"app": "Lock", "token": "wrong"})[0], 403)
                server.wifi_key = "key"
                self.assertEqual(request("/connection")[0], 403)
                headers = {"X-PhoneDeck": "app", "X-PhoneDeck-Key": "key"}
                self.assertEqual(request("/devices", {"token": "test", "password": "secret"}, headers)[0], 403)
            finally:
                server.shutdown()


class WindowsControls(unittest.TestCase):
    def test_mouse_layout_batch_and_rejected_input(self):
        self.assertEqual(ctypes.sizeof(mouse.Input), 40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28)
        sender = Mock(return_value=5)
        with patch.object(ctypes, "windll", Record(user32=Record(SendInput=sender)), create=True):
            pointer = mouse.Mouse()
            pointer.command({"event": ["move,1,-2", "click,right", "scroll,2,-3", "end-scroll"]})
            count, packets, _ = sender.call_args.args
            self.assertEqual(count, 5)
            self.assertEqual([p.flags for p in packets], [1, 8, 16, 4096, 2048])
            self.assertEqual(packets[0].y, -2)
            with self.assertRaises(ValueError):
                pointer.command({"event": ["click,left", "move,nan,2"]})
            sender.assert_called_once()

    def test_ddc_brightness_respects_game_mode(self):
        display = Mock()
        display.read.return_value = {"F9": (2, 0), "10": (30, 100)}
        with self.assertRaises(MonitorConflict):
            monitor.Monitor()._brightness(display, 45)
        display.write.assert_not_called()

    def test_windows_api_receives_vcp_codes(self):
        api = Mock()
        display = monitor.Display(api, 123, None)
        display.write({"F9": 10, "10": 55})
        self.assertEqual([call.args[1:] for call in api.SetVCPFeature.call_args_list],
                         [(249, 10), (16, 55)])

    def test_media_snapshot_and_seek(self):
        session = Mock(source_app_user_model_id="Spotify.exe", try_change_playback_position_async=AsyncMock(return_value=True))
        timeline = Record(start_time=timedelta(seconds=2), end_time=timedelta(seconds=182),
                          position=timedelta(seconds=12))
        props = Record(title="Song", artist="Artist", album_title="Album", track_number=1)
        info = Record(playback_status=Record(name="PAUSED"), playback_rate=None,
                      controls=Record(is_previous_enabled=True, is_next_enabled=True,
                                      is_play_enabled=True, is_play_pause_toggle_enabled=True,
                                      is_playback_position_enabled=True))
        data = media.snapshot(session, info, timeline, props)
        self.assertEqual((data["position"], data["length"]), (10_000_000, 180_000_000))
        sessions = media.Sessions()
        sessions.select = AsyncMock(return_value=(session, data, props, timeline))
        asyncio.run(sessions.control("seek", data["player"], data["track"], 10_000_000))
        session.try_change_playback_position_async.assert_awaited_once_with(120_000_000)
        with self.assertRaises(media.MediaError):
            asyncio.run(sessions.control("seek", data["player"], "stale", 1))

    def test_thumbnail_palette(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("Pillow not installed")
        from io import BytesIO
        import base64
        data = BytesIO()
        Image.new("RGB", (8, 8), "red").save(data, "JPEG")
        url = "data:image/jpeg;base64," + base64.b64encode(data.getvalue()).decode()
        self.assertIn("accent", artwork_palette(url))

    def test_bad_inputs_do_not_reach_windows(self):
        with patch("windows_backend.runtime.run") as run:
            for value in ("-1", "nan", "1.5"):
                with self.assertRaises(ValueError):
                    media.command({"action": ["output-volume"], "value": [value]})
            with self.assertRaises(ValueError):
                devices.command({"kind": ["audio"], "action": ["select"], "id": ["x"], "password": ["x"]})
            run.assert_not_called()

    def test_missing_service_is_recoverable(self):
        with patch("windows_backend.runtime.run", side_effect=TimeoutError):
            with self.assertRaises(media.MediaError):
                media.state()
            for _ in range(2):
                with self.assertRaises(devices.DeviceError):
                    devices.command({"kind": ["wifi"], "action": ["scan"]})

    def test_process_identity_and_deduplication(self):
        try:
            import psutil
        except ImportError:
            self.skipTest("Windows counters require psutil")
        from windows_backend import counters
        processes = counters.Processes()
        processes.previous = {(100, 321): 0}
        with patch.object(counters, "terminate", return_value=True) as terminate:
            self.assertEqual(processes.end("app", ["100:321", "100:321", "100:456"]),
                             {"sent": 1, "skipped": 1})
            terminate.assert_called_once_with((100, 321), "app", processes.owner)


@unittest.skipUnless(sys.platform == "win32", "Requires a Windows desktop")
class NativeWindows(unittest.TestCase):
    def test_native_bindings_and_worker(self):
        from windows_backend import runtime

        async def probe():
            from pycaw.utils import AudioUtilities
            from winrt.windows.devices.radios import Radio
            from winrt.windows.devices.wifi import WiFiAdapter
            from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager
            from winrt.windows.devices.bluetooth import BluetoothDevice
            from winrt.windows.devices.bluetooth.rfcomm import RfcommDeviceServicesResult
            from winrt.windows.devices.bluetooth.genericattributeprofile import GattDeviceServicesResult
            from winrt.windows.storage.streams import DataReader
            self.assertTrue(callable(AudioUtilities.SetDefaultDevice))
            self.assertTrue(callable(GlobalSystemMediaTransportControlsSessionManager.request_async))
            self.assertTrue(callable(BluetoothDevice.get_device_selector_from_pairing_state))
            self.assertTrue(callable(WiFiAdapter.find_all_adapters_async))
            self.assertTrue(callable(DataReader.read_bytes))
            return len(await Radio.get_radios_async())

        self.assertGreaterEqual(runtime.run(probe, timeout=10), 0)

    def test_native_readings(self):
        metrics = phonedeck.pc_metrics.Metrics()
        self.assertGreater(metrics.sample()["memoryTotal"], 0)
        processes = phonedeck.Processes()
        self.assertGreater(processes.sample()["count"], 0)


class FeatureParity(unittest.TestCase):
    def test_custom_fps2_restores_standard_picture(self):
        from monitor_core import MODES, PICTURE
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from contextlib import nullcontext

        class FakePanel(monitor.Display):
            mode = MODES["standard"]

            def read(self, *codes, optional=()):
                picture = presets[self.mode]
                return {key: (self.mode if key == "F9" else picture[key], 100)
                        for key in (*codes, *optional)}

            def write(self, values):
                for key, value in values.items():
                    if key == "F9":
                        self.mode = value
                    else:
                        presets[self.mode][key] = value

        standard = dict.fromkeys(PICTURE, 22)
        fps = dict.fromkeys(PICTURE, 61)
        presets = {MODES["standard"]: dict(standard, **{"10": 36}),
                   MODES["fps2"]: dict(fps, **{"10": 100})}
        with TemporaryDirectory() as directory:
            display = FakePanel(None, 1, Path(directory) / "profile.json")
            panel = monitor.Monitor()
            panel.open_display = lambda: nullcontext(display)
            self.assertEqual(panel.command("mode", "custom")["mode"], "custom")
            self.assertEqual(panel.state()["brightness"], 36)
            self.assertEqual(panel.command("brightness", "19")["brightness"], 19)
            restored = panel.command("mode", "standard")
            self.assertEqual(restored["contrast"], 22)
            self.assertEqual(restored["brightness"], 19)
            self.assertFalse(display.profile.exists())

    def test_windows_feed_never_starts_a_linux_listener(self):
        feed = media.PlaybackFeed()
        with patch.object(media, "state", return_value={"outputVolume": .5}), patch("playback_core.Thread") as worker:
            self.assertEqual(feed.wait("")["outputVolume"], .5)
            worker.assert_not_called()
        feed.close()

    def test_windows_volume_and_seek_validation(self):
        with patch("windows_backend.runtime.run", return_value={"outputMuted": True}) as run:
            media.command({"action": ["output-volume"], "value": ["0.4"]})
            run.assert_called_once_with(media.audio.output, "output-volume", .4)
            with self.assertRaises(ValueError):
                media.command({"action": ["seek"], "value": ["-1"], "track": ["x"], "player": ["p"]})

    def test_one_radio_read_supplies_both_tiles(self):
        from windows_backend import radios
        with patch.object(radios, "_expires", 0), patch.object(radios, "run", return_value={
                "Wi-Fi": True, "Bluetooth": False}) as run:
            self.assertTrue(radios.read_state("Wi-Fi"))
            self.assertFalse(radios.read_state("Bluetooth"))
            run.assert_called_once()


class WorkerLifecycle(unittest.TestCase):
    def test_shared_worker_and_timeout_recovery(self):
        from threading import Event, get_ident
        from windows_backend import runtime
        from types import ModuleType
        stopped = Event()
        bindings = ModuleType("winrt.runtime")
        bindings.ApartmentType = Record(MULTI_THREADED=1)
        bindings.init_apartment = Mock()
        bindings.uninit_apartment = stopped.set

        async def thread_id():
            return get_ident()

        runtime.close()
        with patch.dict(sys.modules, {"winrt.runtime": bindings}):
            try:
                worker = runtime.run(thread_id)
                self.assertNotEqual(worker, get_ident())
                with self.assertRaises(TimeoutError):
                    runtime.run(asyncio.sleep, 5, timeout=.05)
                self.assertEqual(worker, runtime.run(thread_id))
                bindings.init_apartment.assert_called_once()
            finally:
                runtime.close()
            self.assertTrue(stopped.wait(2))
