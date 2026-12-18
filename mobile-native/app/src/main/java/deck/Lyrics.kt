@file:OptIn(
    androidx.compose.foundation.ExperimentalFoundationApi::class,
    androidx.compose.foundation.layout.ExperimentalLayoutApi::class,
)

package deck

import androidx.compose.runtime.*
import androidx.compose.ui.graphics.Color
import kotlinx.coroutines.*
import org.json.JSONObject

data class Cue(val at: Long, val text: String, val emphasis: Boolean = false)

fun cues(data: JSONObject): List<Cue> =
    buildList {
            data.rows("lines").forEachIndexed { i, line ->
                val words = line.optJSONArray("words")
                val entries =
                    if (words == null || words.length() == 0)
                        splitWords(line.optLong("start"), line.optLong("end"), line.s("text"))
                    else
                        List(words.length()) { k ->
                            words.getJSONArray(k).let {
                                Triple(it.getLong(0), it.getLong(1), it.getString(2))
                            }
                        }
                val valid =
                    entries
                        .map { it.copy(third = it.third.trim().trimEnd(',', '.', '!', '?')) }
                        .filter { it.third.isNotEmpty() }
                var j = 0
                while (j < valid.size) {
                    val (at, end, word) = valid[j]
                    var next = j + 1
                    while (
                        next < valid.size &&
                            valid[next].first - at < 140 &&
                            (next - j < 3 || valid[next].first == at)
                    ) next++
                    add(
                        Cue(
                            at,
                            valid.subList(j, next).joinToString(" ") { it.third },
                            i % 2 == 0 && next == valid.size,
                        )
                    )
                    if (i % 2 == 1 && next == valid.size && next == j + 1) {
                        val t = maxOf(at + (end - at) * 6 / 10, line.optLong("end") - 650, at + 140)
                        if (line.optLong("end") - t >= 140) add(Cue(t, "($word)"))
                    }
                    j = next
                }
            }
        }
        .sortedBy { it.at }

@Composable
fun Lyrics(reading: Reading, problem: String) {
    val b = Link.current
    val active = Active.current
    val d = reading.data
    val track = d.s("trackKey")
    var data by remember(track) { mutableStateOf(JSONObject()) }
    var palette by remember(track) { mutableStateOf(JSONObject()) }
    LaunchedEffect(track, b, active) {
        if (!active || track == "") return@LaunchedEffect
        val query = "?track=" + android.net.Uri.encode(track)
        data =
            runCatching { b.get("/media/lyrics$query") }
                .getOrElse {
                    ensureActive()
                    JSONObject().put("status", "offline")
                }
        if (d.s("art") != "")
            runCatching { palette = b.get("/media/lyrics/palette$query") }
    }
    fun color(key: String, fallback: Color) =
        runCatching { Color(android.graphics.Color.parseColor(palette.s(key))) }
            .getOrDefault(fallback)
    val accent = color("accent", Color(0xffe10600))
    val secondary = color("secondary", Color(0xffc8920a))
    val status =
        problem.ifBlank {
            when {
                d.s("player") == "" -> "Start playback on your PC."
                track == "" -> "Synchronized lyrics are unavailable."
                else ->
                    when (data.s("status")) {
                        "ready" -> ""
                        "instrumental" -> "This track is instrumental."
                        "offline" -> "Lyrics are offline and this track is not cached."
                        "stale" -> "Waiting for the current track…"
                        "" -> "Looking for synchronized lyrics…"
                        else -> "No synchronized lyrics for this track."
                    }
            }
        }
    val timeline by produceState(VerseTimeline.EMPTY, data) {
        value = withContext(Dispatchers.Default) { VerseTimeline.from(data) }
    }
    VerseScreen(reading, timeline, status, accent, secondary)
}
