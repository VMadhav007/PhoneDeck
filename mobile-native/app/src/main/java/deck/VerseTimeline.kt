package deck

import org.json.JSONObject

private val spaces = Regex("\\s+")
internal fun splitWords(start: Long, end: Long, text: String): List<Triple<Long, Long, String>> {
    val parts = text.trim().split(spaces).filter { it.isNotEmpty() }
    fun time(i: Int) = start + ((end - start).coerceAtLeast(0) * i + parts.size - 1) / parts.size
    return parts.mapIndexed { i, part -> Triple(time(i), time(i + 1), part) }
}

internal data class Beat(val at: Long, val end: Long, val text: String, val line: Int,
                         val start: Int, val until: Int, val lineEnd: Long, val star: Int)

internal class VerseTimeline(val beats: List<Beat>, val aura: List<Cue>) {
    companion object {
        val EMPTY = VerseTimeline(emptyList(), emptyList())
        fun from(data: JSONObject): VerseTimeline {
            val beats = ArrayList<Beat>()
            var slot = 0
            data.rows("lines").sortedBy { it.optLong("start") }.forEachIndexed { line, item ->
                val words = item.optJSONArray("words")
                val parts = if (words == null || words.length() == 0)
                    splitWords(item.optLong("start"), item.optLong("end"), item.s("text"))
                else (0 until words.length()).flatMap { i ->
                    val w = words.getJSONArray(i)
                    splitWords(w.getLong(0), w.getLong(1), w.getString(2))
                }
                val start = beats.size
                val end = maxOf(item.optLong("end"), parts.lastOrNull()?.second ?: 0)
                for ((at, until, word) in parts) {
                    if (at - (beats.lastOrNull()?.end ?: 0) >= 1800) slot = 0
                    beats.add(Beat(at, until, word, line, start, start + parts.size, end, slot))
                    slot = (slot + 1) % 20
                }
            }
            return VerseTimeline(beats, cues(data))
        }
    }

    // Upper bound reveals every word sharing a timestamp on the same frame.
    fun index(ms: Long, stack: Boolean = false): Int {
        var lo = 0
        var hi = if (stack) aura.size else beats.size
        while (lo < hi) {
            val mid = (lo + hi) ushr 1
            if ((if (stack) aura[mid].at else beats[mid].at) <= ms) lo = mid + 1 else hi = mid
        }
        return lo - 1
    }
}
