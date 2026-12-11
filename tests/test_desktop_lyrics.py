import json
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from desktop_lyrics import Lyrics, cache_key, lrc_rows, normalize, yaml


class LyricsTests(unittest.TestCase):
    def test_enhanced_lrc_preserves_words_and_explicit_end(self):
        source = "[offset:+100]\n[00:01.2]<00:01.2>Two <00:01.60>words<00:02.10>\n[00:03]"
        line, gap = normalize(lrc_rows(source), 5000)
        self.assertEqual(line["start"], 1300)
        self.assertEqual(line["end"], 2200)
        self.assertEqual(line["words"], [(1300, 1700, "Two "), (1700, 2200, "words")])
        self.assertEqual(gap["start"], 3100)
        self.assertEqual(gap["text"], "")

    def test_line_only_lyrics_keep_the_supplied_line_times(self):
        source = "[00:06.000][00:02.00]Evening signals\n[00:04.1]We go"
        lines = normalize(lrc_rows(source), 9000)
        self.assertEqual([line["start"] for line in lines], [2000, 4100, 6000])
        self.assertEqual([line["end"] for line in lines], [4100, 6000, 9000])
        self.assertEqual([line["words"] for line in lines], [[], [], []])

    def test_cached_estimates_are_removed_without_losing_real_word_cues(self):
        media = dict(title="Track", artist="Artist", length=8_000_000)
        estimated = {"start": 1000, "end": 3000, "text": "Two words",
                     "words": [[1000, 1562, "Two "], [1562, 2500, "words"]]}
        timed = {"start": 3000, "end": 5000, "text": "We go",
                 "words": [[3250, 3500, "We "], [3500, 4000, "go"]]}
        with TemporaryDirectory() as directory:
            path = Path(directory) / (cache_key(media) + ".json")
            path.write_text(json.dumps({"status": "ready", "lines": [estimated, timed]}))
            with patch("desktop_lyrics.urlopen", side_effect=AssertionError("Network request for cached lyrics")):
                self.assertEqual(Lyrics(directory).fetch(media)["lines"], [{**estimated, "words": []}, timed])

    def test_lookup_tries_lead_artist_and_reuses_cache_without_network(self):
        media = dict(title="Track", artist="Lead · Guest", artists=["Lead", "Guest"], album="Album", length=8_000_000)
        looked_up = []

        def lookup(request, **_kwargs):
            query = parse_qs(urlsplit(request.full_url).query)
            looked_up.append(query["artist_name"][0])
            self.assertEqual(query["duration"], ["8"])
            if len(looked_up) == 1:
                raise HTTPError(request.full_url, 404, "Missing", {}, None)
            return BytesIO(b'{"syncedLyrics": "[00:01.0]Two words"}')

        with TemporaryDirectory() as directory:
            with patch("desktop_lyrics.urlopen", side_effect=lookup):
                response = Lyrics(directory).fetch(media)
            self.assertEqual(looked_up, ["Lead, Guest", "Lead"])
            self.assertEqual(response["status"], "ready")
            cached, = Path(directory).glob("*.json")
            original_mtime = cached.stat().st_mtime_ns
            with patch("desktop_lyrics.urlopen", side_effect=AssertionError("Network request for cached lyrics")):
                self.assertEqual(Lyrics(directory).fetch(media), json.loads(json.dumps(response)))
            self.assertEqual(cached.stat().st_mtime_ns, original_mtime)

    @unittest.skipUnless(yaml, "PyYAML is required for LRCLIB Lyricsfile")
    def test_word_synced_lyricsfile_takes_precedence_over_plain_lrc(self):
        record = {
            "hasWordSync": True,
            "syncedLyrics": "[00:01.0]Two words",
            "lyricsfile": """
lines:
  - text: Two words
    start_ms: 1000
    end_ms: 2500
    words:
      - {text: 'Two ', start_ms: 1150, end_ms: 1400}
      - {text: words, start_ms: 1600, end_ms: 2200}
""",
        }
        media = dict(title="Track", artist="Artist", length=8_000_000)
        with TemporaryDirectory() as directory:
            with patch("desktop_lyrics.urlopen", return_value=BytesIO(json.dumps(record).encode())):
                lyrics = Lyrics(directory).fetch(media)
        self.assertEqual(lyrics["lines"][0]["words"], [(1150, 1400, "Two "), (1600, 2200, "words")])

    def test_unsynced_lyrics_do_not_create_a_cache_entry(self):
        with TemporaryDirectory() as directory:
            with patch("desktop_lyrics.urlopen", return_value=BytesIO(b'{"plainLyrics": "One line"}')):
                result = Lyrics(directory).fetch(dict(title="Track", artist="Artist", length=8_000_000))
            self.assertEqual(result, {"status": "unavailable"})
            self.assertEqual(list(Path(directory).iterdir()), [])
