"""Batch relative pointer packets into a single SendInput call."""
import ctypes as c
from threading import Lock

from mouse_protocol import BUTTONS, MouseError, parse_events


class Input(c.Structure):
    # MOUSEINPUT is the largest member of the INPUT union.
    _fields_ = [("type", c.c_uint32), ("padding", c.c_uint32 * (c.sizeof(c.c_void_p) == 8)),
                ("x", c.c_int32), ("y", c.c_int32), ("data", c.c_uint32),
                ("flags", c.c_uint32), ("time", c.c_uint32), ("extra", c.c_size_t)]


class Mouse:
    error = None

    def __init__(self):
        self.lock = Lock()
        self.remainder = [0., 0.]

    def command(self, fields):
        events = parse_events(fields)
        with self.lock:
            packets = []
            for kind, *values in events:
                if kind == "click":
                    down = 2 if values[0] == BUTTONS["left"] else 8
                    packets.extend([Input(flags=down), Input(flags=down * 2)])
                elif kind == "move":
                    x, y = (v + r for v, r in zip(values, self.remainder))
                    self.remainder = [x - round(x), y - round(y)]
                    if round(x) or round(y):
                        packets.append(Input(x=round(x), y=round(y), flags=1))
                elif kind == "scroll":
                    for flag, delta in ((0x1000, values[0]), (0x800, -values[1])):
                        if round(delta * 3):
                            packets.append(Input(data=round(delta * 3), flags=flag))
            if packets:
                batch = (Input * len(packets))(*packets)
                if c.windll.user32.SendInput(len(batch), batch, c.sizeof(Input)) != len(batch):
                    raise MouseError("Windows blocked pointer input. Check the active desktop.")

    def close(self):
        pass
