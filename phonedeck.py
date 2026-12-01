import argparse
import html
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
.music { margin-top: 2rem; border-top: 1px solid #587361; }
.music input, audio { display: block; width: 100%; margin: 1rem 0; }
.music button { min-height: 3rem; }
.playlist { padding-left: 1.5rem; max-height: 18rem; overflow-y: auto; }
.playlist button { width: 95%; text-align: left; overflow-wrap: anywhere; }
.playlist button[aria-current="true"] { background: #42634e; border-color: #a7dbaf; }
"""

music_player = """
<section class="music" aria-labelledby="music-heading">
<h2 id="music-heading">Music player</h2>
<p>Play songs on this device. Choose audio files to build a playlist.
The playlist resets when you reload this page.</p>
<label for="songs">Choose songs</label>
<input id="songs" type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac" multiple>
<p id="now-playing" role="status">No songs selected.</p>
<audio id="audio" controls preload="metadata" aria-label="Music playback"></audio>
<div>
<button id="previous" type="button" disabled>Previous</button>
<button id="next" type="button" disabled>Next</button>
</div>
<ol id="playlist" class="playlist" aria-label="Playlist"></ol>
</section>
<script>
(() => {
  const audio = document.getElementById('audio');
  const picker = document.getElementById('songs');
  const playlist = document.getElementById('playlist');
  const status = document.getElementById('now-playing');
  const previous = document.getElementById('previous');
  const next = document.getElementById('next');
  let songs = [];
  let current = -1;
  let objectUrl = null;

  function selectSong(index, play = true) {
    if (index < 0 || index >= songs.length) return;
    audio.pause();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    current = index;
    objectUrl = URL.createObjectURL(songs[current]);
    audio.src = objectUrl;
    status.textContent = songs[current].name;
    previous.disabled = current === 0;
    next.disabled = current === songs.length - 1;
    [...playlist.children].forEach((item, i) => {
      item.firstElementChild.setAttribute('aria-current', String(i === current));
    });
    if (play) {
      audio.play().catch(() => {
        if (current === index) {
          status.textContent = 'Unable to start playback. Press play, or try another audio file.';
        }
      });
    }
  }

  picker.addEventListener('change', () => {
    if (!picker.files.length) return;
    songs = Array.from(picker.files);
    playlist.replaceChildren();
    songs.forEach((file, index) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = file.name;
      button.addEventListener('click', () => selectSong(index));
      item.append(button);
      playlist.append(item);
    });
    selectSong(0, false);
  });
  previous.addEventListener('click', () => selectSong(current - 1));
  next.addEventListener('click', () => selectSong(current + 1));
  audio.addEventListener('ended', () => {
    if (current + 1 < songs.length) selectSong(current + 1);
  });
  audio.addEventListener('error', () => {
    status.textContent = 'This audio file could not be played. Try another song or format.';
  });

  // Keep music playing when a desktop shortcut is launched.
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
    def respond(self, status, body):
        data = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(data)

    def valid_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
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
        if not self.valid_host() or self.path != "/launch":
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
