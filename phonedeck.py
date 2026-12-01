import argparse
import html
import json

import desktop_media
import secrets
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

# Each entry is a button label followed by the desktop command and its arguments.
if sys.platform == "win32":
    apps = {
        "Files": ["explorer.exe", str(Path.home())],
        "Notepad": ["notepad.exe"],
        "Calculator": ["calc.exe"],
    }
elif sys.platform == "darwin":
    apps = {
        "Files": ["open", str(Path.home())],
        "TextEdit": ["open", "-a", "TextEdit"],
        "Calculator": ["open", "-a", "Calculator"],
    }
else:
    import shutil

    apps = {"Files": ["xdg-open", str(Path.home())]}
    for label, command in [
        ("Terminal", "x-terminal-emulator"),
        ("Calculator", "gnome-calculator"),
        ("VS Code", "code"),
    ]:
        if shutil.which(command):
            apps[label] = [command]

token = secrets.token_hex(32)
style = """
body { background: #14201c; color: #f3f7ef; font: 18px sans-serif;
       max-width: 42rem; margin: auto; padding: 1.5rem; }
header { color: #a7dbaf; font-weight: bold; }
button { width: 46%; min-height: 6rem; margin: 1%; padding: .8rem;
         background: #253c32; color: inherit; border: 1px solid #587361;
         border-radius: .8rem; font: inherit; font-weight: bold; }
button:active { background: #42634e; }
button:disabled { opacity: .45; }
button:focus-visible, input:focus-visible { outline: 3px solid #a7dbaf; }
.music { margin-top: 2rem; background: #212623; border-radius: 1rem; padding: 1.25rem; }
.music h2 { font-size: .85rem; color: #a7dbaf; margin: 0; }
#title { font-size: 1.45rem; margin: .5rem 0; overflow-wrap: anywhere; }
#artist { color: #c1cbc3; }
#art { width: 4rem; height: 4rem; object-fit: cover; float: right; border-radius: .5rem; }
.music input { width: 100%; accent-color: #a7dbaf; }
.music button { width: auto; min-height: 3rem; }
.transport { display: flex; flex-wrap: wrap; justify-content: center; }
#time { display: block; font-variant-numeric: tabular-nums; }
"""

music_player = r"""
<section class="music" aria-label="PC media player">
<img id="art" hidden alt="" referrerpolicy="no-referrer">
<h2 id="source">PC playback</h2>
<h3 id="title">Connecting…</h3><div id="artist"></div>
<input type="range" id="position" aria-label="Playback position" min="0" max="1" disabled>
<small id="time"></small>
<div class="transport">
<button type="button" id="previous" disabled>Previous</button>
<button type="button" id="toggle" disabled>Play</button>
<button type="button" id="next" disabled>Next</button>
</div>
<label for="volume">Player volume</label>
<input type="range" id="volume" min="0" max="100" disabled>
<div id="media-notice" role="status"></div>
</section>
<script>
(() => {
  const el = id => document.getElementById(id);
  let player = {};
  let revision = 0;
  let sending = false;
  let dragging = null;
  const clock = us => {
    const sec = Math.floor(Math.max(0, us || 0) / 1000000);
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  };
  function render(data, error) {
    player = data;
    el('source').textContent = data.source || 'PC playback';
    el('title').textContent = data.title || error || 'Start playback on your PC';
    el('artist').textContent = data.artist || '';
    const art = el('art');
    const url = /^https:\/\//i.test(data.art || '') ? data.art : '';
    if (art.getAttribute('src') !== url) {
      if (url) art.src = url;
      else art.removeAttribute('src');
      art.hidden = !url;
    }
    for (const key of ['previous', 'toggle', 'next']) el(key).disabled = !data[key];
    el('toggle').textContent = data.status === 'Playing' ? 'Pause' : 'Play';
    el('position').disabled = !data.seek;
    el('position').max = Math.max(1, data.length || 0);
    el('position').value = data.position || 0;
    el('time').textContent = data.length ? clock(data.position) + ' / ' + clock(data.length) : '';
    el('volume').disabled = !data.adjustVolume;
    el('volume').value = Math.round((data.volume || 0) * 100);
  }
  el('art').onerror = () => { el('art').hidden = true; };
  async function refresh() {
    if (sending || dragging) return;
    const id = ++revision;
    try {
      const response = await fetch('/media');
      const data = await response.json();
      if (id === revision) render(data, data.error);
    } catch {
      if (id === revision) render({}, 'PC connection unavailable');
    }
  }
  async function send(action, value = '') {
    if (sending) return;
    sending = true;
    ++revision;
    try {
      const body = new URLSearchParams({action, value, player: player.player,
        track: player.track, token: document.querySelector('[name=token]').value});
      const response = await fetch('/media', {method: 'POST', body});
      if (!response.ok) throw new Error();
      el('media-notice').textContent = '';
    } catch {
      el('media-notice').textContent = 'The PC could not apply that control.';
    } finally {
      sending = false;
      await refresh();
    }
  }
  el('previous').onclick = () => send('Previous');
  el('next').onclick = () => send('Next');
  el('toggle').onclick = () => send(player.status === 'Playing' ? 'Pause' : 'Play');
  for (const id of ['position', 'volume']) {
    el(id).onpointerdown = () => { dragging = id; ++revision; };
    el(id).onlostpointercapture = el(id).onpointercancel = () => { dragging = null; };
    el(id).onchange = () => {
      dragging = null;
      send(id === 'volume' ? 'volume' : 'seek',
           id === 'volume' ? el(id).value / 100 : el(id).value);
    };
  }
  async function poll() {
    await refresh();
    setTimeout(poll, 1500);
  }
  poll();
  const shortcuts = document.querySelector('form[action="/launch"]');
  shortcuts.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fields = new URLSearchParams(new FormData(shortcuts));
    fields.set('app', event.submitter.value);
    const notice = document.getElementById('notice');
    try {
      const response = await fetch(shortcuts.action, { method: 'POST', body: fields });
      if (!response.ok) throw new Error('Launch failed');
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      notice.textContent = page.getElementById('notice').textContent;
    } catch (error) {
      notice.textContent = 'Could not launch the shortcut. Check the connection and try again.';
    }
  });
})();
</script>
"""


class Panel(BaseHTTPRequestHandler):
    def respond(self, status, body, content_type="text/html; charset=utf-8"):
        data = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(data)

    def valid_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if self.valid_host() and self.path == "/media":
            try:
                return self.respond(200, json.dumps(desktop_media.state()), "application/json")
            except desktop_media.MediaError as error:
                return self.respond(503, json.dumps({"error": str(error)}), "application/json")
        if not self.valid_host() or self.path != "/":
            return self.respond(404, "Page unavailable")
        buttons = "".join(
            f'<button name="app" value="{html.escape(label, quote=True)}">'
            f'{html.escape(label)}</button>'
            for label in apps
        )
        self.respond(200, f"""<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PhoneDeck · Shortcuts &amp; Music</title><style>{style}</style>
<header>PhoneDeck</header><h1>Shortcuts</h1>
<form method="post" action="/launch">
<input type="hidden" name="token" value="{token}">{buttons}
</form><p id="notice" role="status">{html.escape(self.server.notice)}</p>
{music_player}</html>""")

    def do_POST(self):
        if not self.valid_host() or self.path not in ("/launch", "/media"):
            return self.respond(403, "Invalid launch request")
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                raise ValueError
            fields = parse_qs(self.rfile.read(length).decode("ascii"))
        except ValueError:
            return self.respond(400, "Invalid form")
        if fields.get("token") != [token]:
            return self.respond(403, "Reload the panel and try again.")
        if self.path == "/media":
            try:
                desktop_media.command(fields)
            except ValueError:
                return self.respond(400, "Invalid media command")
            except desktop_media.MediaError as error:
                return self.respond(503, str(error))
            return self.respond(200, "OK", "text/plain")
        label = fields.get("app", [""])[0]
        if label not in apps:
            return self.respond(400, "Unknown shortcut")
        try:
            subprocess.Popen(apps[label], stdin=subprocess.DEVNULL)
            self.server.notice = f"Launch requested for {label}."
        except OSError as error:
            print(error, file=sys.stderr)
            self.server.notice = f"Could not launch {label}. Check the desktop terminal."
        self.send_response(303)
        self.send_header("Location", "/")
        self.end_headers()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--usb", action="store_true")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Panel) as server:
        server.notice = ""
        port = server.server_port
        url = f"http://127.0.0.1:{port}/"
        if args.usb:
            subprocess.run(["adb", "-d", "reverse", f"tcp:{port}", f"tcp:{port}"],
                           check=True)
            subprocess.run(["adb", "-d", "shell", "am", "start", "-a",
                            "android.intent.action.VIEW", "-d", url], check=True)
        print(f"PhoneDeck is running at {url}. Press Ctrl+C to stop.", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
