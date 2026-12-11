"""Send relative pointer input to the signed-in Windows desktop."""
import ctypes
from ctypes import wintypes
from threading import Lock

from desktop_mouse import BUTTONS, MouseError, parse_events

MOVE = 0x0001
LEFT_DOWN, LEFT_UP = 0x0002, 0x0004
RIGHT_DOWN, RIGHT_UP = 0x0008, 0x0010
WHEEL, HORIZONTAL_WHEEL = 0x0800, 0x1000


class MouseInput(ctypes.Structure):
    _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD),
                ("dwExtraInfo", ctypes.c_size_t)]


class Input(ctypes.Structure):
    # MOUSEINPUT is the largest member of the native INPUT union.
    _fields_ = [("type", wintypes.DWORD), ("mouse", MouseInput)]


def packet(flags, dx=0, dy=0, data=0):
    return Input(0, MouseInput(dx, dy, data, flags, 0, 0))


class Mouse:
    error = None

    def __init__(self):
        self.lock = Lock()
        self.remainder = (0.0, 0.0)
        self.send = ctypes.windll.user32.SendInput
        self.send.argtypes = (wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int)
        self.send.restype = wintypes.UINT

    def command(self, fields):
        events = parse_events(fields)
        packets = []
        with self.lock:
            rx, ry = self.remainder
            for kind, *values in events:
                if kind == "move":
                    x, y = values
                    dx, dy = round(x + rx), round(y + ry)
                    rx, ry = x + rx - dx, y + ry - dy
                    if dx or dy:
                        packets.append(packet(MOVE, dx, dy))
                elif kind == "scroll":
                    x, y = values
                    # One wheel detent is 120 units. Positive vertical means up.
                    for flags, amount in ((HORIZONTAL_WHEEL, x), (WHEEL, -y)):
                        if delta := round(amount * 3):
                            packets.append(packet(flags, data=delta))
                elif kind == "click":
                    down, up = (LEFT_DOWN, LEFT_UP) if values[0] == BUTTONS["left"] else (RIGHT_DOWN, RIGHT_UP)
                    packets.extend((packet(down), packet(up)))
            if packets:
                batch = (Input * len(packets))(*packets)
                sent = self.send(len(batch), batch, ctypes.sizeof(Input))
                if sent != len(batch):
                    if sent and packets[sent - 1].mouse.dwFlags in (LEFT_DOWN, RIGHT_DOWN):
                        self.send(1, ctypes.byref(packets[sent]), ctypes.sizeof(Input))
                    raise MouseError("Windows could not send pointer input to the active desktop window.")
            self.remainder = rx, ry

    def close(self):
        pass
