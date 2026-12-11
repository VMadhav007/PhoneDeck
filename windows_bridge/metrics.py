"""Sample Windows hardware counters and process working sets."""
from threading import Lock
from time import monotonic

import psutil


class CpuUsage:
    def __init__(self):
        self.previous = None

    def read(self):
        # Windows includes idle in kernel time at the native API level.
        # psutil already subtracts it from the system field.
        cpu = psutil.cpu_times()
        total = cpu.user + cpu.system + cpu.idle
        previous = self.previous
        self.previous = total, cpu.idle
        if previous and total > previous[0]:
            return min(100, max(0, 100 * (1 - (cpu.idle - previous[1]) / (total - previous[0]))))
        return None


class Metrics:
    def __init__(self):
        self.lock = Lock()
        self.cpu = CpuUsage()
        self.network = None
        self.sampled = None
        self.cached = {}

    def sample(self):
        with self.lock:
            now = monotonic()
            if self.sampled is not None and now - self.sampled < 0.75:
                return self.cached
            memory = psutil.virtual_memory()
            result = dict(cpu=self.cpu.read(), memoryTotal=memory.total, memoryUsed=memory.total - memory.available)
            net = psutil.net_io_counters()
            if net and self.network:
                elapsed = now - self.sampled
                result["download"] = max(0, net.bytes_recv - self.network.bytes_recv) / elapsed
                result["upload"] = max(0, net.bytes_sent - self.network.bytes_sent) / elapsed
            self.network, self.sampled, self.cached = net, now, result
            return result


class Processes:
    def __init__(self):
        self.lock = Lock()
        self.cpu = CpuUsage()
        self.previous = {}
        self.sampled = None
        self.cached = None

    def sample(self):
        with self.lock:
            now = monotonic()
            if self.sampled is not None and now - self.sampled < 1:
                return self.cached
            span = (now - self.sampled) * (psutil.cpu_count() or 1) if self.sampled is not None else 0
            current = {}
            groups = {}
            attrs = ["pid", "name", "create_time", "cpu_times", "memory_info"]
            for process in psutil.process_iter(attrs):
                info = process.info
                if not info["pid"] or not info["name"]:
                    continue
                name = info["name"]
                start = round(info["create_time"] * 1000000) if info["create_time"] is not None else None
                key = (info["pid"], start)
                times = info["cpu_times"]
                cpu = None
                if times and start is not None:
                    current[key] = times.user + times.system
                    if span and key in self.previous:
                        cpu = min(100, max(0, 100 * (current[key] - self.previous[key]) / span))
                memory = info["memory_info"]
                ram = memory.rss if memory else None
                group = groups.setdefault(name, dict(name=name, cpu=None, ram=None, ramComplete=True, members=[]))
                group["members"].append(dict(pid=info["pid"], start=start, name=name, cpu=cpu, ram=ram, endable=False))
                if ram is None:
                    group["ramComplete"] = False
                else:
                    group["ram"] = (group["ram"] or 0) + ram
                if cpu is not None:
                    group["cpu"] = (group["cpu"] or 0) + cpu
            self.previous, self.sampled = current, now
            self.cached = dict(cpu=self.cpu.read(), count=sum(len(g["members"]) for g in groups.values()),
                               groups=list(groups.values()), ramMetric="working-set")
            return self.cached
