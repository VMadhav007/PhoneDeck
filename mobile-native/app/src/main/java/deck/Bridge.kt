package deck

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.*
import okhttp3.*
import org.json.JSONObject

fun JSONObject.s(k: String) = if (isNull(k)) "" else optString(k)

fun JSONObject.n(k: String) = optDouble(k, 0.0)

fun JSONObject.rows(k: String) =
    optJSONArray(k)?.let { a -> List(a.length()) { a.getJSONObject(it) } }.orEmpty()

class BridgeError(val status: Int, message: String) : IOException(message)

data class Bridge(val host: String = "127.0.0.1:8765", val key: String = "") {
    companion object {
        val client =
            OkHttpClient.Builder()
                .followRedirects(false)
                .followSslRedirects(false)
                .retryOnConnectionFailure(false)
                .readTimeout(50, TimeUnit.SECONDS)
                .build()

        fun wifi(address: String, secret: String): Bridge {
            val parts = address.trim().split(':')
            val ip = parts.first().split('.')
            val port = parts.getOrElse(1) { "8765" }
            val key = secret.trim().lowercase()
            require(
                parts.size <= 2 &&
                    ip.size == 4 &&
                    ip.all { it.matches(Regex("0|[1-9][0-9]{0,2}")) && it.toInt() < 256 } &&
                    ip.first().toInt() in 1..223 &&
                    ip.first() != "127" &&
                    port.matches(Regex("[1-9][0-9]{0,4}")) &&
                    port.toInt() <= 65535 &&
                    key.matches(Regex("[0-9a-f]{32}"))
            ) {
                "Enter the desktop IPv4 address, port and 32-digit key."
            }
            return Bridge(parts.first() + ":" + port, key)
        }
    }

    fun request(path: String, fields: List<Pair<String, String>>? = null): Request {
        require(
            key.isEmpty() || path != "/devices" || fields.orEmpty().none { it.first == "password" }
        ) {
            "Use USB to enter a new desktop Wi-Fi password."
        }
        return Request.Builder()
            .url("http://$host$path")
            .header("Host", host)
            .header("X-PhoneDeck", "app")
            // The Python handler closes HTTP/1.0 replies. Only mouse batches use HTTP/1.1.
            .header("Connection", if (path == "/mouse") "keep-alive" else "close")
            .apply {
                if (key.isNotEmpty()) header("X-PhoneDeck-Key", key)
                if (fields != null)
                    post(
                        FormBody.Builder().apply { fields.forEach { (k, v) -> add(k, v) } }.build()
                    )
            }
            .build()
    }

    suspend fun get(path: String, fields: List<Pair<String, String>>? = null): JSONObject =
        suspendCancellableCoroutine { cont ->
            val call = client.newCall(request(path, fields))
            val ms =
                when {
                    path.startsWith("/media/events") -> 18000L
                    path == "/mouse" -> 3500L
                    fields != null && path in listOf("/monitor", "/devices") -> 50000L
                    else -> 9000L
                }
            call.timeout().timeout(ms, TimeUnit.MILLISECONDS)
            cont.invokeOnCancellation { call.cancel() }
            call.enqueue(
                object : Callback {
                    override fun onFailure(call: Call, e: IOException) {
                        cont.resumeWithException(
                            IOException(
                                "Desktop unavailable. Check " +
                                    if (key.isEmpty()) "USB or Desktop connection."
                                    else "Wi-Fi and the PC address.",
                                e,
                            )
                        )
                    }

                    override fun onResponse(call: Call, response: Response) {
                        try {
                            val data =
                                response.use {
                                    val body = it.body?.string().orEmpty()
                                    if (!it.isSuccessful)
                                        throw BridgeError(
                                            it.code,
                                            runCatching { JSONObject(body).getString("error") }
                                                .getOrDefault("Desktop error ${it.code}"),
                                        )
                                    JSONObject(body)
                                }
                            cont.resume(data)
                        } catch (e: Exception) {
                            cont.resumeWithException(e)
                        }
                    }
                }
            )
        }

    suspend fun send(path: String, fields: List<Pair<String, String>>): JSONObject {
        val token = get("/connection").getString("token")
        return get(path, fields + ("token" to token))
    }
}
