"""Sample Linux process counters and group processes by executable name."""
import os
from pathlib import Path
from threading import Lock
from time import monotonic


class Processes:
    def __init__(self):
        self.previous = {}
        self.total = self.idle = 0
        self.cached = None
        self.sampled = 0
        self.lock = Lock()

    def sample(self):
        with self.lock:
            now = monotonic()
            if self.cached is not None and now - self.sampled < 1:
                return self.cached
            proc = Path("/proc")
            with (proc / "stat").open() as stats:
                ticks = list(map(int, stats.readline().split()[1:9]))
            total, idle = sum(ticks), sum(ticks[3:5])
            span = total - self.total if self.cached is not None else 0
            page_size = os.sysconf("SC_PAGE_SIZE")
            groups = {}
            current = {}
            for path in proc.iterdir():
                if not path.name.isdigit():
                    continue
                try:
                    row = (path / "stat").read_bytes().decode(errors="replace")
                    end = row.rindex(")")
                    name = row[row.index("(") + 1:end]
                    fields = row[end + 2:].split()
                    key = (int(path.name), int(fields[19]))  # PID and start time
                    used = int(fields[11]) + int(fields[12])
                    ram = max(0, int(fields[21])) * page_size
                except (OSError, ValueError, IndexError):
                    continue  # Exited or became inaccessible during this scan.
                try:
                    app = (path / "exe").readlink().name.removesuffix(" (deleted)")
                except OSError:
                    app = name
                current[key] = used
                cpu = None
                if span > 0 and key in self.previous:
                    cpu = max(0, used - self.previous[key]) * 100 / span
                group = groups.setdefault(app, dict(name=app, cpu=None, ram=0, members=[]))
                group["members"].append(dict(pid=key[0], name=name, cpu=cpu, ram=ram))
                group["ram"] += ram
                if cpu is not None:
                    group["cpu"] = (group["cpu"] or 0) + cpu
            self.cached = dict(cpu=max(0, 100 * (1 - (idle - self.idle) / span)) if span > 0 else None,
                               count=len(current), groups=list(groups.values()))
            self.total, self.idle = total, idle
            self.previous, self.sampled = current, now
            return self.cached
