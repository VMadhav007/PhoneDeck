from math import isfinite

BUTTONS = {"left": 0x110, "right": 0x111}


class MouseError(Exception):
    pass


def parse_events(fields):
    raw = fields.get("event", [])
    if not 0 < len(raw) <= 16:
        raise ValueError("Invalid event count.")
    events = []
    for value in raw:
        kind, *parts = value.split(",")
        if kind in ("move", "scroll") and len(parts) == 2:
            dx, dy = map(float, parts)
            if not all(isfinite(delta) and abs(delta) <= 1600 for delta in (dx, dy)):
                raise ValueError("Invalid pointer displacement.")
            events.append((kind, dx, dy))
        elif kind == "click" and len(parts) == 1 and parts[0] in BUTTONS:
            events.append((kind, BUTTONS[parts[0]]))
        elif kind == "end-scroll" and not parts:
            events.append((kind,))
        else:
            raise ValueError("Invalid pointer event.")
    return events
