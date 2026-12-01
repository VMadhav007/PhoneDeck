"""Read desktop hardware counters without elevated permissions."""
from pathlib import Path
from threading import Lock
from time import monotonic

SYS = Path("/sys/class")


def read(path):
    try:
        return path.read_text().strip()
    except OSError:
        return ""


def number(path):
    try:
        return int(read(path))
    except ValueError:
        return None


def temperature(sensor):
    for label in sorted(sensor.glob("temp*_label")):
        if read(label) in ("Package id 0", "Tctl", "edge"):
            break
    else:
        return number(sensor / "temp1_input")
    return number(label.with_name(label.name.replace("label", "input")))


class Metrics:
    def __init__(self):
        self.lock = Lock()
        self.last = {}
        self.sampled = None
        self.cached = {}
        self.sensors = {read(p / "name"): p for p in (SYS / "hwmon").glob("hwmon*")}

    def delta(self, key, value):
        previous = self.last.get(key)
        self.last[key] = value
        if previous is not None and value is not None and value >= previous:
            return value - previous
        return None

    def sample(self):
        with self.lock:
            now = monotonic()
            elapsed = now - self.sampled if self.sampled is not None else 0
            if self.sampled is not None and elapsed < 0.75:
                return self.cached
            self.cached = self.collect(elapsed)
            self.sampled = now
            return self.cached

    def collect(self, elapsed):
        result = {}
        cpu = read(Path("/proc/stat")).splitlines()
        if cpu:
            ticks = list(map(int, cpu[0].split()[1:9]))
            total = self.delta("ticks", sum(ticks))
            idle = self.delta("idle", sum(ticks[3:5]))
            if total and idle is not None:
                result["cpu"] = max(0, 100 * (1 - idle / total))
        for name in ("coretemp", "k10temp", "zenpower"):
            if name in self.sensors:
                result["cpuTemp"] = temperature(self.sensors[name])
                break
        energy = self.delta("energy", number(SYS / "powercap/intel-rapl:0/energy_uj"))
        if elapsed and energy is not None:
            result["cpuWatts"] = energy / elapsed / 1e6
        memory = {row.split(':')[0]: int(row.split()[1]) for row in
                  read(Path("/proc/meminfo")).splitlines() if row.startswith(("MemTotal:", "MemAvailable:"))}
        if memory.get("MemTotal") and "MemAvailable" in memory:
            result["memoryTotal"] = memory["MemTotal"] * 1024
            result["memoryUsed"] = result["memoryTotal"] - memory["MemAvailable"] * 1024

        for card in sorted((SYS / "drm").glob("card[0-9]*")):
            if not card.name[4:].isdigit():
                continue
            device = card / "device"
            busy = number(device / "gpu_busy_percent")
            frequency = number(card / "gt_act_freq_mhz")
            residency = number(card / "gt/gt0/rc6_residency_ms")
            if all(v is None for v in (busy, frequency, residency)):
                continue
            result["gpuMHz"] = frequency
            if busy is not None:
                result["gpu"] = busy
            elif residency is not None:
                # RC6 measures deep idle time, not engine utilization.
                result["gpuAwake"] = True
                idle_ms = self.delta(card.name, residency)
                if elapsed and idle_ms is not None:
                    result["gpu"] = max(0, min(100, 100 * (1 - idle_ms / (1000 * elapsed))))
            for sensor in device.glob("hwmon/hwmon*"):
                result["gpuTemp"] = temperature(sensor)
                power = number(sensor / "power1_average")
                if power is not None:
                    result["gpuWatts"] = power / 1e6
                break
            break

        interfaces = [p for p in (SYS / "net").glob("*") if (p / "device").exists()]
        for key, counter in (("download", "rx_bytes"), ("upload", "tx_bytes")):
            rates = []
            for interface in interfaces:
                value = number(interface / "statistics" / counter)
                diff = self.delta((interface.name, counter), value)
                if elapsed and diff is not None:
                    rates.append(diff / elapsed)
            if rates:
                result[key] = sum(rates)
        return result
