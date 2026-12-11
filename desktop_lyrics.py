"""Normalize and cache LRCLIB timelines for the PhoneDeck music screen."""
import hashlib
import json
import os
import re
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

USER_AGENT = "PhoneDeck/1.0 (https://github.com/VMadhav007/PhoneDeck)"
MAX_RECORD = 512 * 1024
MAX_CACHE_ENTRIES = 128
MAX_LINES = 600
MAX_WORDS = 80
CACHE_VERSION = 2
TIME = r"(\d{1,4}):([0-5]\d)(?:[.:](\d{1,3}))?"
LINE_TAG = re.compile(r"\[" + TIME + r"\]")
WORD_TAG = re.compile(r"<" + TIME + r">")
OFFSET = re.compile(r"^\s*\[offset:\s*([+-]?\d{1,7})\s*\]", re.IGNORECASE | re.MULTILINE)

try:
    import yaml
except ImportError:
    yaml = None


def timestamp(match):
    minutes, seconds, fraction = match.groups()
    return (int(minutes) * 60 + int(seconds)) * 1000 + int((fraction or "").ljust(3, "0"))


def lrc_rows(source):
    offset_tag = OFFSET.search(source)
    offset = int(offset_tag[1]) if offset_tag else 0
    for raw in source.splitlines():
        raw = raw.lstrip("\ufeff \t")
        starts = []
        while match := LINE_TAG.match(raw):
            starts.append(timestamp(match) + offset)
            raw = raw[match.end():]
        if not starts:
            continue
        tags = list(WORD_TAG.finditer(raw))
        if not tags:
            for start in starts:
                yield start, None, raw.strip(), []
            continue
        text = WORD_TAG.sub("", raw).strip()
        for start in starts:
            shift = offset + start - starts[0]
            words = []
            if raw[:tags[0].start()].strip():
                words.append((start, timestamp(tags[0]) + shift, raw[:tags[0].start()].lstrip()))
            for index, tag in enumerate(tags):
                next_tag = tags[index + 1] if index + 1 < len(tags) else None
                chunk = raw[tag.end():next_tag.start() if next_tag else len(raw)]
                if chunk.strip():
                    words.append((timestamp(tag) + shift, timestamp(next_tag) + shift if next_tag else None, chunk))
            end = timestamp(tags[-1]) + shift if not raw[tags[-1].end():].strip() else None
            yield start, end, text, words


def lyricsfile_rows(source):
    if not yaml or not isinstance(source, str):
        return
    try:
        loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
        document = yaml.load(source, Loader=loader)
    except (yaml.YAMLError, RecursionError, ValueError, OverflowError):
        return
    rows = document.get("lines") if isinstance(document, dict) else None
    if not isinstance(rows, list):
        return
    for row in rows[:MAX_LINES]:
        if not isinstance(row, dict) or type(row.get("start_ms")) is not int or not isinstance(row.get("text"), str):
            continue
        words = row.get("words")
        words = [(word["start_ms"], word.get("end_ms"), word["text"]) for word in words[:MAX_WORDS]
                 if isinstance(word, dict) and type(word.get("start_ms")) is int
                 and isinstance(word.get("text"), str)] if isinstance(words, list) else []
        yield row["start_ms"], row.get("end_ms"), row["text"].strip(), words


def legacy_estimated_words(text, start, end):
    tokens = re.findall(r"\S+\s*", text)
    if len(tokens) > MAX_WORDS:
        return []
    weights = [max(1, min(10, len(token.strip()))) for token in tokens]
    span = min(end - start, 750 * len(tokens))
    total = sum(weights)
    words = []
    elapsed = 0
    for token, weight in zip(tokens, weights):
        begin = start + span * elapsed // total
        elapsed += weight
        words.append((begin, start + span * elapsed // total, token))
    return words


def normalize(rows, duration):
    # Duplicate timestamps are common in translations. Keep one line per cue.
    unique = {}
    for start, end, text, words in rows:
        if 0 <= start < duration or (start < 0 and abs(start) <= 30000):
            start = max(0, start)
            existing = unique.get(start)
            if not existing or (text and (not existing[1] or words and not existing[2])):
                unique[start] = (end, text, words)
    starts = sorted(unique)[:MAX_LINES]
    result = []
    for index, start in enumerate(starts):
        end, text, raw_words = unique[start]
        limit = starts[index + 1] if index + 1 < len(starts) else duration
        end = min(end, limit) if type(end) is int and end > start else limit
        text = text[:1000]
        words = sorted(((max(start, at), until, chunk[:1000]) for at, until, chunk in raw_words[:MAX_WORDS]
                        if at < end and chunk.strip()), key=lambda word: word[0])
        timed = []
        for word_index, (at, until, chunk) in enumerate(words):
            next_at = words[word_index + 1][0] if word_index + 1 < len(words) else end
            until = min(next_at, until) if type(until) is int and until > at else next_at
            timed.append((at, until, chunk))
        if "".join(word[2] for word in timed).split() != text.split():
            timed = []
        result.append({"start": start, "end": end, "text": text, "words": timed})
    return result if any(row["text"] for row in result) else []


def cache_key(media):
    match = [media["title"], media["artist"], media.get("album", ""), round(media["length"] / 1e6)]
    return hashlib.sha256(json.dumps(match, ensure_ascii=False).casefold().encode()).hexdigest()


class Lyrics:
    def __init__(self, directory=None):
        cache = Path(os.getenv("XDG_CACHE_HOME") or Path.home() / ".cache")
        self.directory = Path(directory) if directory is not None else cache / "phonedeck" / "lyrics-v1"

    def fetch(self, media):
        path = self.directory / (cache_key(media) + ".json")
        try:
            with path.open("rb") as cached:
                body = cached.read(MAX_RECORD + 1)
            if len(body) <= MAX_RECORD:
                result = json.loads(body)
                if isinstance(result, dict) and result.get("status") == "ready" and isinstance(result.get("lines"), list):
                    if result.pop("version", None) != CACHE_VERSION:
                        # Older caches stored estimated and supplied timings in the same format.
                        for line in result["lines"]:
                            if not isinstance(line, dict) or not isinstance(line.get("text"), str):
                                continue
                            start, end = line.get("start"), line.get("end")
                            if type(start) is int and type(end) is int:
                                estimated = legacy_estimated_words(line["text"], start, end)
                                if line.get("words") == [list(word) for word in estimated]:
                                    line["words"] = []
                    return result
        except (OSError, ValueError):
            pass
        duration = round(media["length"] / 1000)
        seconds = round(duration / 1000)
        if not 1 <= seconds <= 3600:
            return {"status": "unavailable"}
        artists = media.get("artists") or [media["artist"]]
        query = {"track_name": media["title"], "duration": seconds}
        if media.get("album"):
            query["album_name"] = media["album"]
        try:
            # MPRIS can list collaborators separately, while some releases are
            # indexed under the lead artist alone.
            for artist in dict.fromkeys((", ".join(artists), artists[0])):
                query["artist_name"] = artist
                request = Request("https://lrclib.net/api/get?" + urlencode(query), headers={"User-Agent": USER_AGENT})
                try:
                    with urlopen(request, timeout=3) as response:
                        body = response.read(MAX_RECORD + 1)
                    break
                except HTTPError as error:
                    error.close()
                    if error.code != 404:
                        return {"status": "unavailable" if error.code == 400 else "offline"}
            else:
                return {"status": "unavailable"}
            if len(body) > MAX_RECORD:
                return {"status": "unavailable"}
            record = json.loads(body)
            if not isinstance(record, dict):
                return {"status": "offline"}
        except (OSError, ValueError):
            return {"status": "offline"}
        if record.get("instrumental"):
            return {"status": "instrumental"}
        lrc = record.get("syncedLyrics")
        source = [] if record.get("hasWordSync") is False and lrc else list(lyricsfile_rows(record.get("lyricsfile")))
        # Prefer word-synced Lyricsfile, then enhanced or regular LRC.
        lines = normalize(source, duration) if any(row[3] for row in source) else []
        if not lines and isinstance(lrc, str):
            lines = normalize(lrc_rows(lrc), duration)
        if not lines:
            lines = normalize(source, duration)
        if not lines:
            return {"status": "unavailable"}
        result = {"status": "ready", "lines": lines}
        self.save(path, {**result, "version": CACHE_VERSION})
        return result

    def save(self, path, result):
        data = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()
        if len(data) > MAX_RECORD:
            return
        temporary = None
        try:
            self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=self.directory, delete=False) as handle:
                temporary = Path(handle.name)
                handle.write(data)
            temporary.replace(path)
            entries = sorted(self.directory.glob("*.json"), key=lambda entry: entry.stat().st_mtime, reverse=True)
            for entry in entries[MAX_CACHE_ENTRIES:]:
                entry.unlink(missing_ok=True)
        except OSError:
            if temporary:
                temporary.unlink(missing_ok=True)
