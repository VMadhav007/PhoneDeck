"""Demand-sampled Windows counters. CPU deltas span HTTP request threads."""
import ctypes
import math
import os
from threading import Lock, Thread
from queue import Queue, Empty
from time import monotonic

try:
    import psutil
except ImportError:
    raise SystemExit("Install Windows dependencies with py -3.12 -m pip install -r requirements-windows.txt")


def cpu_ticks():
    times = psutil.cpu_times()
    return times.user + times.system + times.idle, times.idle


def utilization(previous, current):
    if previous and (span := current[0] - previous[0]) > 0:
        return min(100, max(0, 100 * (1 - (current[1] - previous[1]) / span)))


class Metrics:
    def __init__(self):
        self.lock = Lock()
        self.last = self.network = self.cached = None
        self.sampled = self.retry = 0
        self.gpu_retry = 0
        self.requests = Queue(maxsize=1)
        self.worker = None
        self.readings = (0, {})

    def sample(self):
        with self.lock:
            now = monotonic()
            elapsed = now - self.sampled
            if self.cached is not None and elapsed < .75:
                return self.cached
            mem = psutil.virtual_memory()
            ticks = cpu_ticks()
            result = dict(cpu=utilization(self.last, ticks), memoryTotal=mem.total,
                          memoryUsed=mem.total - mem.available)
            net = psutil.net_io_counters()
            if net and self.network:
                result.update(download=max(0, net.bytes_recv - self.network.bytes_recv) / elapsed,
                              upload=max(0, net.bytes_sent - self.network.bytes_sent) / elapsed)
            self.network, self.last = net, ticks
            # A slow or stalled WMI provider must never block the HTTP response.
            if self.worker is None or not self.worker.is_alive():
                self.worker = Thread(target=self._sensor_worker, name="PhoneDeck sensors", daemon=True)
                self.worker.start()
            if self.requests.empty():
                self.requests.put_nowait(now)
            stamp, readings = self.readings
            if now - stamp < 5:
                result.update(readings)
            self.sampled, self.cached = now, result
            return result

    def _sensor_worker(self):
        while True:
            try:
                now = self.requests.get(timeout=30)
            except Empty:
                return
            result = {}
            self.sensors(result, now)
            self.readings = now, result

    def sensors(self, result, now):
        # WMI providers are optional. Do not probe unavailable namespaces every second.
        try:
            import pythoncom
            from win32com.client import GetObject
            pythoncom.CoInitialize()
        except Exception:
            return
        try:
            if now >= self.retry:
                try:
                    service = GetObject(r"winmgmts:root\LibreHardwareMonitor")
                    rows = service.ExecQuery("SELECT Name,SensorType,Value FROM Sensor")
                    for row in rows:
                        key = {("cpu package", "temperature"): "cpuTemp",
                               ("cpu package", "power"): "cpuWatts",
                               ("gpu core", "temperature"): "gpuTemp",
                               ("gpu core", "clock"): "gpuMHz",
                               ("gpu core", "load"): "gpu",
                               ("gpu package", "power"): "gpuWatts",
                               ("gpu power", "power"): "gpuWatts"}.get(
                                   (row.Name.lower(), row.SensorType.lower()))
                        if key and row.Value is not None and math.isfinite(row.Value):
                            result[key] = row.Value * (1000 if key.endswith("Temp") else 1)
                except Exception:
                    self.retry = now + 60
            if "gpu" not in result and now >= self.gpu_retry:
                try:
                    service = GetObject(r"winmgmts:root\cimv2")
                    engines = {}
                    for row in service.ExecQuery("SELECT Name,UtilizationPercentage FROM "
                                                 "Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine"):
                        engine = row.Name.partition("_luid_")[2]
                        engines[engine] = engines.get(engine, 0) + int(row.UtilizationPercentage)
                    if engines:
                        result["gpu"] = min(100, max(engines.values()))
                except Exception:
                    self.gpu_retry = now + 60
        finally:
            pythoncom.CoUninitialize()


def identity(process):
    return process.pid, round(process.create_time() * 1_000_000)


def eligible(process, owner):
    return (owner is not None and process.pid > 4 and process.pid != os.getpid() and process.username() == owner
            and process.name().casefold() not in {"csrss.exe", "winlogon.exe", "wininit.exe",
                                                "lsass.exe", "services.exe", "smss.exe"})


def terminate(key, group, owner):
    # Hold the same handle from validation through termination, including on PID reuse.
    from ctypes import wintypes as w
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.restype = w.HANDLE
    handle = kernel.OpenProcess(0x1001, False, key[0])  # QUERY_LIMITED_INFORMATION | TERMINATE
    if not handle:
        return False
    handle = w.HANDLE(handle)
    try:
        critical = w.BOOL()
        if not kernel.IsProcessCritical(handle, ctypes.byref(critical)) or critical.value:
            return False
        process = psutil.Process(key[0])
        if identity(process) != key or process.name() != group or not eligible(process, owner):
            return False
        return bool(kernel.TerminateProcess(handle, 1))
    finally:
        kernel.CloseHandle(handle)


class Processes:
    def __init__(self):
        self.lock = Lock()
        self.last = self.cached = None
        self.previous = {}
        self.sampled = 0
        try:
            self.owner = psutil.Process().username()
        except (psutil.Error, OSError):
            self.owner = None

    def sample(self):
        with self.lock:
            now = monotonic()
            if self.cached is not None and now - self.sampled < 1:
                return self.cached
            ticks = cpu_ticks()
            span = ticks[0] - self.last[0] if self.last else 0
            groups, current = {}, {}
            # psutil 6+ caches Process instances without checking for PID reuse.
            if hasattr(psutil.process_iter, "cache_clear"):
                psutil.process_iter.cache_clear()
            for process in psutil.process_iter():
                if process.pid == 0:
                    continue
                try:
                    with process.oneshot():
                        key = identity(process)
                        name = process.name()
                        times = process.cpu_times()
                        used = times.user + times.system
                        try:
                            ram = process.memory_info().rss
                        except psutil.AccessDenied:
                            ram = None
                        try:
                            endable = eligible(process, self.owner)
                        except psutil.AccessDenied:
                            endable = False
                except (psutil.Error, OSError):
                    continue
                current[key] = used
                cpu = None
                if span > 0 and key in self.previous:
                    cpu = min(100, max(0, 100 * (used - self.previous[key]) / span))
                group = groups.setdefault(name, dict(name=name, cpu=None, ram=None,
                                                     ramComplete=True, members=[]))
                group["members"].append(dict(pid=key[0], start=key[1], name=name,
                                             cpu=cpu, ram=ram, endable=endable))
                if ram is None:
                    group["ramComplete"] = False
                else:
                    group["ram"] = (group["ram"] or 0) + ram
                if cpu is not None:
                    group["cpu"] = (group["cpu"] or 0) + cpu
            self.cached = dict(cpu=utilization(self.last, ticks), count=len(current),
                               groups=list(groups.values()), ramMetric="working-set")
            self.last, self.previous, self.sampled = ticks, current, now
            return self.cached

    def end(self, group, targets):
        keys = set()
        for target in targets:
            pid, start = map(int, target.split(":"))
            if not 1 < pid < 2**31 or start < 0:
                raise ValueError
            keys.add((pid, start))
        if not keys or not group:
            raise ValueError
        sent = 0
        with self.lock:
            for key in keys.intersection(self.previous):
                try:
                    sent += terminate(key, group, self.owner)
                except (psutil.Error, OSError):
                    continue
            if sent:
                self.cached = None
        return dict(sent=sent, skipped=len(keys) - sent)
