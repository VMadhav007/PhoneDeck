import unittest
from io import BytesIO
from unittest.mock import patch

from desktop_playback import PlaybackFeed, artwork_palette

try:
    from PIL import Image
except ImportError:
    Image = None


@unittest.skipUnless(Image, "Pillow is optional for album palettes")
class ArtworkPaletteTests(unittest.TestCase):
    def test_reads_thumbnail_colors_from_spotify_art(self):
        body = BytesIO()
        image = Image.new("RGB", (32, 32), "#ff3300")
        image.paste("#0033ff", (0, 0, 8, 32))
        image.save(body, "PNG")
        body.seek(0)
        with patch("desktop_playback.build_opener") as opener:
            opener.return_value.open.return_value = body
            palette = artwork_palette("https://i.scdn.co/image/cover")
        self.assertRegex(palette["accent"], r"^#[0-9a-f]{6}$")
        self.assertRegex(palette["secondary"], r"^#[0-9a-f]{6}$")
        self.assertNotEqual(palette["accent"], palette["secondary"])

    def test_monochrome_cover_keeps_a_neutral_palette(self):
        for minor_color in ("#777777", "#ff3300"):
            with self.subTest(minor_color=minor_color):
                body = BytesIO()
                image = Image.new("RGB", (32, 32), "#aaaaaa")
                image.paste("#151515", (0, 0, 12, 32))
                image.paste(minor_color, (0, 0, 4, 4))
                image.save(body, "PNG")
                body.seek(0)
                with patch("desktop_playback.build_opener") as opener:
                    opener.return_value.open.return_value = body
                    palette = artwork_palette("https://i.scdn.co/image/cover")
                self.assertEqual(palette, {"accent": "#d8d8d8", "secondary": "#929292"})

    def test_does_not_fetch_non_spotify_urls(self):
        with patch("desktop_playback.build_opener") as opener:
            self.assertEqual(artwork_palette("https://i.scdn.co.example.com/cover"), {})
            opener.assert_not_called()


class PlaybackTrackTests(unittest.TestCase):
    def test_switching_tracks_invalidates_old_lyrics_and_palette_keys(self):
        feed = PlaybackFeed()
        before = {"player": "org.mpris.MediaPlayer2.spotify", "title": "First",
                  "track": "/track/first", "artist": "Artist", "length": 2000000}
        after = {**before, "title": "Second", "track": "/track/second"}
        with patch.object(feed, "_listen"), patch("desktop_media.state", side_effect=[before, after]):
            first = feed.wait("")
            feed.invalidate()
            second = feed.wait(first["event"])
        feed.close()
        self.assertNotEqual(first["trackKey"], second["trackKey"])
        self.assertEqual(feed.track_lyrics(first["trackKey"]), {"status": "stale"})
        self.assertEqual(feed.track_lyrics(first["trackKey"], palette=True), {"status": "stale"})
