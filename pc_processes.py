"""Sample Linux process counters and group processes by executable name."""
import os
import signal
from pathlib import Path
from threading import Lock
from time import monotonic


def executable_name(path, fallback):
    try:
        return (path / "exe").readlink().name.removesuffix(" (deleted)")
    except OSError:
        return fallback


def can_end(path, state):
    return (int(path.name) not in (1, os.getpid()) and state not in ("X", "Z")
            and path.stat().st_uid == os.getuid()
            and hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal"))


def process_ram(path, page_size):
    """Read resident minus shared pages, as in GNOME System Monitor's Memory column."""
    try:
        _, resident, shared = (path / "statm").read_bytes().split()[:3]
        return max(0, int(resident) - int(shared)) * page_size
    except (OSError, ValueError):
        return None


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
                    endable = can_end(path, fields[0])
                except (OSError, ValueError, IndexError):
                    continue  # Exited or became inaccessible during this scan.
                app = executable_name(path, name)
                ram = process_ram(path, page_size)
                current[key] = used
                cpu = None
                if span > 0 and key in self.previous:
                    cpu = max(0, used - self.previous[key]) * 100 / span
                group = groups.setdefault(app, dict(name=app, cpu=None, ram=None, ramComplete=True, members=[]))
                group["members"].append(dict(pid=key[0], start=key[1], name=name, cpu=cpu, ram=ram, endable=endable))
                if ram is None:
                    group["ramComplete"] = False
                else:
                    group["ram"] = (group["ram"] or 0) + ram
                if cpu is not None:
                    group["cpu"] = (group["cpu"] or 0) + cpu
            self.cached = dict(cpu=max(0, 100 * (1 - (idle - self.idle) / span)) if span > 0 else None,
                               count=len(current), groups=list(groups.values()), ramMetric="resident-minus-shared")
            self.total, self.idle = total, idle
            self.previous, self.sampled = current, now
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
        for pid, start in keys:
            path = Path("/proc") / str(pid)
            try:
                # Pin the process before validating so PID reuse cannot redirect the signal.
                fd = os.pidfd_open(pid)
                try:
                    row = (path / "stat").read_bytes().decode(errors="replace")
                    name, _, tail = row.rpartition(")")
                    fields = tail.split()
                    if (int(fields[19]) == start and can_end(path, fields[0])
                            and executable_name(path, name.partition("(")[2]) == group):
                        signal.pidfd_send_signal(fd, signal.SIGTERM)
                        sent += 1
                finally:
                    os.close(fd)
            except (OSError, AttributeError):
                continue
        return {"sent": sent, "skipped": len(keys) - sent}
