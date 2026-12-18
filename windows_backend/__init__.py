"""Native Windows providers. No COM initialization until a feature is used."""

import sys

# Set before pythoncom or comtypes can be imported on any request thread.
if sys.platform == "win32":
    sys.coinit_flags = 0
