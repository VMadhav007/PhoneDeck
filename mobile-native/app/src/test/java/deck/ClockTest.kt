package deck

import java.time.ZonedDateTime
import org.junit.Assert.*
import org.junit.Test

class ClockTest {
    @Test
    fun midnight() {
        val now = ZonedDateTime.parse("2026-12-31T23:59:00+05:30")
        assertEquals(now.toInstant().toEpochMilli() + 60000, nextAlarm(0, 0, now))
        assertTrue(runCatching { nextAlarm(24, 0, now) }.isFailure)
    }

    @Test
    fun phases() {
        assertEquals(2 to 4, nextPhase(0, 3, 4, true))
        assertEquals(1 to 3, nextPhase(0, 3, 4, false))
        assertEquals(0 to 4, nextPhase(2, 4, 4, true))
    }
}
