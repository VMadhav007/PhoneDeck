package deck

import java.net.InetAddress
import java.net.ServerSocket
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class ProtocolTest {
    private fun local() = ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"))

    @Test
    fun restartAndRepeatedFields() = runBlocking {
        val key = "5".repeat(32)
        val address = local().use { "127.0.0.1:${it.localPort}" }
        val link = Bridge(address, key)
        assertTrue(runCatching { link.get("/connection") }.isFailure)
        ServerSocket(address.substringAfter(':').toInt(), 4, InetAddress.getByName("127.0.0.1"))
            .use { server ->
                server.soTimeout = 5000
                val responder =
                    async(Dispatchers.IO) {
                        List(5) { step ->
                            server.accept().use { socket ->
                                socket.soTimeout = 3000
                                val input = socket.getInputStream().bufferedReader()
                                val lines =
                                    generateSequence { input.readLine() }
                                        .takeWhile { it.isNotEmpty() }
                                        .toList()
                                val n =
                                    lines
                                        .find { it.startsWith("Content-Length:") }
                                        ?.substringAfter(": ")
                                        ?.toInt() ?: 0
                                val fields = CharArray(n)
                                if (n > 0) input.read(fields)
                                val status = if (step == 0) "403 Forbidden" else "200 OK"
                                val body =
                                    when (step) {
                                        0 -> """{"error":"Invalid key"}"""
                                        1 -> """{"token":"first"}"""
                                        3 -> """{"token":"second"}"""
                                        else -> "{}"
                                    }
                                socket
                                    .getOutputStream()
                                    .write(
                                        "HTTP/1.1 $status\r\nConnection: close\r\nContent-Length: ${body.length}\r\n\r\n$body"
                                            .toByteArray()
                                    )
                                lines to String(fields)
                            }
                        }
                    }
                assertEquals(
                    403,
                    (runCatching { link.copy(key = "").get("/connection") }.exceptionOrNull()
                            as BridgeError)
                        .status,
                )
                link.send(
                    "/processes/end",
                    listOf("group" to "a & b", "target" to "2:4", "target" to "3:5"),
                )
                link.send("/media", listOf("action" to "Play"))
                val results = responder.await()
                assertTrue(
                    results[1]
                        .first
                        .containsAll(
                            listOf("Host: $address", "X-PhoneDeck: app", "X-PhoneDeck-Key: $key")
                        )
                )
                assertEquals(
                    "group=a%20%26%20b&target=2%3A4&target=3%3A5&token=first",
                    results[2].second,
                )
                assertEquals("action=Play&token=second", results[4].second)
            }
    }

    @Test
    fun cancelLongPoll() = runBlocking {
        local().use { server ->
            server.soTimeout = 3000
            val job = launch { Bridge("127.0.0.1:${server.localPort}").get("/media/events?since=") }
            withContext(Dispatchers.IO) { server.accept() }
                .use { socket ->
                    socket.soTimeout = 3000
                    withTimeout(2000) { job.cancelAndJoin() }
                    assertTrue(job.isCancelled)
                    while (socket.getInputStream().read() != -1) {}
                }
        }
    }
}
