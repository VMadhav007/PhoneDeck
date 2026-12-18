package deck

import okhttp3.FormBody
import org.junit.Assert.*
import org.junit.Test

class BridgeTest {
    private val key = "a".repeat(32)

    @Test
    fun headers() {
        val r = Bridge.wifi("192.168.0.2", key.uppercase()).request("/connection")
        assertEquals("192.168.0.2:8765", r.header("Host"))
        assertEquals(key, r.header("X-PhoneDeck-Key"))
        assertEquals("app", r.header("X-PhoneDeck"))
        assertEquals("close", r.header("Connection"))
        assertEquals("keep-alive", Bridge().request("/mouse").header("Connection"))
        assertNull(Bridge().request("/connection").header("X-PhoneDeck-Key"))
    }

    @Test
    fun validate() {
        for (host in
            listOf(
                "127.0.0.1",
                "0.0.0.0",
                "10.0.0.2:0",
                "10.0.0.2:65536",
                "255.1.2.3",
                "10.0.0.3/path",
            )) assertTrue(runCatching { Bridge.wifi(host, key) }.isFailure)
        assertTrue(
            runCatching {
                    Bridge.wifi("10.0.0.2", key).request("/devices", listOf("password" to "test"))
                }
                .isFailure
        )
    }

    @Test
    fun repeated() {
        val body =
            Bridge().request("/mouse", listOf("event" to "move,1,2", "event" to "click,left")).body
                as FormBody
        assertEquals("click,left", body.value(1))
        assertEquals("event", body.name(0))
    }
}
