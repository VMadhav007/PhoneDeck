package deck

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class LyricsTest {
    @Test
    fun timing() {
        val actual =
            cues(
                JSONObject(
                    """{"lines":[{"words":[[0,80,"Hi,"],[80,140,"you!"],[250,300,"go"]]},
            {"start":500,"end":1800,"text":"again."}]}"""
                )
            )
        assertEquals(
            listOf(Cue(0, "Hi you"), Cue(250, "go", true), Cue(500, "again"), Cue(1280, "(again)")),
            actual,
        )
    }

    @Test
    fun verseTimingAndSeek() {
        val tl = VerseTimeline.from(JSONObject("""{"lines":[
            {"start":200,"end":1200,"text":"one two three"},
            {"start":3000,"end":4400,"words":[[3000,3200,"a"],[3000,3300,"b"],[3300,4400,"c"]]}
        ]}"""))
        assertEquals(listOf(200L,534L,867L,3000L,3000L,3300L),tl.beats.map { it.at })
        assertEquals(listOf(0,1,2,0,1,2),tl.beats.map { it.star })
        assertEquals(4,tl.index(3000))
        assertEquals(-1,tl.index(199))
        assertEquals(2,tl.index(867))
        assertEquals(0,tl.index(200,true))
        assertEquals(-1,VerseTimeline.EMPTY.index(0))
    }

    @Test
    fun constellationWrapsAndSplitsPhrases() {
        val line = (1..23).joinToString(" ")
        val timeline = VerseTimeline.from(JSONObject("""{"lines":[
            {"start":0,"end":4600,"words":[[0,4600,"$line"]]}
        ]}"""))
        assertEquals(23,timeline.beats.size)
        assertEquals(0,timeline.beats[20].star)
        assertEquals(4400L,timeline.beats.last().at)
    }
}
