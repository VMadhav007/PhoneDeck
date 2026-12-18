@file:OptIn(
    androidx.compose.foundation.ExperimentalFoundationApi::class,
    androidx.compose.foundation.layout.ExperimentalLayoutApi::class,
)

package deck

import android.os.SystemClock
import androidx.activity.compose.*
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.util.Locale
import kotlin.math.*
import kotlinx.coroutines.*
import okhttp3.Request
import org.json.JSONObject

fun elapsed(ms: Long) = String.format(Locale.US, "%02d:%02d", ms / 60000, ms / 1000 % 60)

fun Reading.position(): Long {
    val advance =
        if (data.s("status") == "Playing")
            (SystemClock.elapsedRealtime() - at) * data.optDouble("rate", 1.0)
        else 0.0
    return (data.n("position") / 1000 + advance)
        .toLong()
        .coerceIn(0, max(1, data.optLong("length") / 1000))
}

@Composable
internal fun Cover(url: String, m: Modifier) {
    if (!url.startsWith("https://") || !Active.current) return
    val image by
        produceState<ImageBitmap?>(null, url) {
            value =
                withContext(Dispatchers.IO) {
                    runCatching {
                            Bridge.client
                                .newCall(Request.Builder().url(url).build())
                                .execute()
                                .use { response ->
                                    val bytes =
                                        response.body!!
                                            .source()
                                            .also { require(!it.request(2097153)) }
                                            .readByteArray()
                                    require(bytes.size <= 2097152)
                                    val options =
                                        android.graphics.BitmapFactory.Options().apply {
                                            inJustDecodeBounds = true
                                        }
                                    android.graphics.BitmapFactory.decodeByteArray(
                                        bytes,
                                        0,
                                        bytes.size,
                                        options,
                                    )
                                    options.inJustDecodeBounds = false
                                    while (
                                        max(options.outWidth, options.outHeight) /
                                            options.inSampleSize.coerceAtLeast(1) > 512
                                    ) options.inSampleSize =
                                        options.inSampleSize.coerceAtLeast(1) * 2
                                    android.graphics.BitmapFactory.decodeByteArray(
                                            bytes,
                                            0,
                                            bytes.size,
                                            options,
                                        )
                                        ?.asImageBitmap()
                                }
                        }
                        .getOrNull()
                }
        }
    image?.let { Image(it, null, m, contentScale = ContentScale.Crop) }
}

@Composable
fun Music(full: Boolean, expand: (Boolean) -> Unit) {
    val vm = VM.current
    val b = Link.current
    var preview by remember { mutableStateOf<Long?>(null) }
    val reading = feed("/media", 1500, !vm.busy && preview == null)
    val d = reading.data
    val problem = reading.error.ifBlank { vm.feedback }
    val length = max(1, d.optLong("length") / 1000)
    val title =
        if (d.s("status") == "Stopped" && d.s("title") == "Unknown track") "Nothing playing"
        else
            d.s("title").ifBlank { if (d.length() > 0) "Start playback on your PC" else "PC media" }
    val playing = d.s("status") == "Playing"
    fun send(action: String, value: String = "") {
        val fields = mutableListOf("action" to action, "value" to value)
        if (action != "output-volume") {
            fields += "player" to d.s("player")
            fields += "track" to d.s("track")
        }
        vm.send(b, "/media", fields)
    }
    fun seek(ms: Long) {
        send("seek", (ms.coerceIn(0, length) * 1000).toString())
    }
    val pager = rememberPagerState { 2 }
    if (full) {
        Lyrics(reading, problem)
        return
    }
    val active = Active.current
    val pos by
        produceState(reading.position(), reading, active, playing) {
            value = reading.position()
            while (active && playing) {
                delay(500)
                value = reading.position()
            }
        }
    VerticalPager(pager, M.fillMaxSize()) { page ->
        val enabled = d.optBoolean("seek") && !vm.busy
        val time = preview ?: pos
        if (page == 1) Vinyl(d, title, time, length, enabled, problem, { preview = it }, ::seek)
        else
            Box(M.fillMaxSize().padding(20.dp, 16.dp, 20.dp, 34.dp), Alignment.Center) {
                Column(
                    M.widthIn(max = 580.dp)
                        .heightIn(max = 314.dp)
                        .fillMaxSize()
                        .frame(C.panel, C.line)
                        .padding(10.dp),
                    Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        M.weight(1f)
                            .frame(C.panel, C.line)
                            .padding(3.dp)
                            .frame(Color.Black, Dark.line)
                    ) {
                        Texture()
                        Column(M.fillMaxSize().padding(12.dp, 6.dp), Arrangement.SpaceBetween) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Txt(
                                    d.s("source").ifBlank { "PC playback" }.uppercase(),
                                    11,
                                    Dark.muted,
                                    mono,
                                    M.weight(1f),
                                )
                                if (d.s("status") != "") {
                                    Spacer(
                                        M.size(6.dp)
                                            .background(if (playing) Dark.red else Dark.edge)
                                    )
                                    Txt(d.s("status").uppercase(), 11, Dark.muted, mono)
                                }
                                Row(
                                    M.height(34.dp)
                                        .frame(Color.Black, Dark.line)
                                        .clickable { expand(true) }
                                        .padding(horizontal = 9.dp),
                                    Arrangement.spacedBy(6.dp),
                                    Alignment.CenterVertically,
                                ) {
                                    Icon("music", 15, Dark.red)
                                    Txt("LYRICS", 11, Dark.red, mono)
                                }
                            }
                            Row(M.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                                Column(M.weight(1f)) {
                                    Txt(title, 28, Dark.text, pixel)
                                    if (d.s("artist") != "") Txt(d.s("artist"), 14, Dark.muted)
                                    if (problem != "") Txt(problem, 12, Dark.red)
                                }
                                Cover(d.s("art"), M.size(44.dp))
                            }
                            CompositionLocalProvider(Theme provides Dark) {
                                Slider(
                                    "Playback position",
                                    time.toFloat() / length,
                                    enabled,
                                    M.fillMaxWidth(),
                                    { f -> preview = f?.let { (it * length).toLong() } },
                                    tape = true,
                                ) {
                                    seek((it * length).toLong())
                                }
                            }
                            Row(
                                M.fillMaxWidth(),
                                Arrangement.SpaceBetween,
                                Alignment.CenterVertically,
                            ) {
                                Txt(elapsed(time), 30, Dark.text, pixel)
                                if (length > 1) Txt(elapsed(length), 11, Dark.muted, mono)
                            }
                        }
                    }
                    Box(M.fillMaxWidth().height(7.dp).padding(horizontal = 16.dp)) {
                        Texture(R.drawable.grille, Dark.edge)
                    }
                    Row(M.fillMaxWidth(), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
                        listOf("Previous", if (playing) "Pause" else "Play", "Next")
                            .forEachIndexed { i, action ->
                                Key(
                                    action,
                                    listOf(
                                        "skip-back",
                                        if (playing) "pause" else "play",
                                        "skip-forward",
                                    )[i],
                                    i == 1,
                                    !vm.busy &&
                                        d.optBoolean(listOf("previous", "toggle", "next")[i]),
                                    M.weight(if (i == 1) 1.3f else 1f).height(48.dp),
                                    true,
                                ) {
                                    send(action)
                                }
                            }
                        val pc = !d.isNull("outputVolume")
                        val muted = pc && d.optBoolean("outputMuted")
                        val volume =
                            if (muted) 0f else d.n(if (pc) "outputVolume" else "volume").toFloat()
                        Row(
                            M.weight(2.2f)
                                .height(48.dp)
                                .frame(C.raised, C.edge)
                                .padding(horizontal = 12.dp),
                            Arrangement.spacedBy(12.dp),
                            Alignment.CenterVertically,
                        ) {
                            Icon(if (muted) "volume-x" else "volume-2")
                            Slider(
                                if (pc) "PC output volume" else "Player volume",
                                volume,
                                !vm.busy && (pc || d.optBoolean("adjustVolume")),
                                M.weight(1f),
                                trackColor = Dark.text,
                            ) {
                                send(if (pc) "output-volume" else "volume", it.toString())
                            }
                        }
                    }
                }
            }
    }
}

@Composable
private fun Vinyl(
    d: JSONObject,
    title: String,
    time: Long,
    length: Long,
    enabled: Boolean,
    problem: String,
    preview: (Long?) -> Unit,
    seek: (Long) -> Unit,
) {
    val start by rememberUpdatedState(time)
    val commit by rememberUpdatedState(seek)
    var rotation by remember(d.s("track")) { mutableFloatStateOf(0f) }
    BoxWithConstraints(M.fillMaxSize().padding(bottom = 58.dp), Alignment.Center) {
        val unit = minOf(maxWidth / 890, maxHeight / 565)
        val image = ImageBitmap.imageResource(R.drawable.vinyl)
        Box(M.size(unit * 890, unit * 565).clipToBounds()) {
            Canvas(M.fillMaxSize()) {
                val s = size.width / 890
                translate(-55 * s, -56 * s) {
                    rotate(-90f, Offset.Zero) {
                        drawImage(
                            image,
                            dstOffset = IntOffset((-677 * s).roundToInt(), 0),
                            dstSize = IntSize((677 * s).roundToInt(), (1000 * s).roundToInt()),
                        )
                    }
                }
            }
            Box(
                M.offset(unit * 418, unit * 58)
                    .size(unit * 412)
                    .semantics {
                        contentDescription = title
                        customActions =
                            listOf(
                                CustomAccessibilityAction("Forward 10 seconds") {
                                    if (enabled) commit(start + 10000)
                                    enabled
                                },
                                CustomAccessibilityAction("Back 10 seconds") {
                                    if (enabled) commit(start - 10000)
                                    enabled
                                },
                            )
                    }
                    .pointerInput(enabled, d.s("track")) {
                        if (enabled)
                            awaitEachGesture {
                                val first = awaitFirstDown()
                                val c = Offset(size.width / 2f, size.height / 2f)
                                val point = first.position - c
                                if (point.getDistance() !in (c.x * .2f)..c.x)
                                    return@awaitEachGesture
                                first.consume()
                                var angle: Float? = atan2(point.y, point.x)
                                var pos = start.toDouble()
                                var travel = 0f
                                try {
                                    while (true) {
                                        val p = awaitPointerEvent().changes.singleOrNull() ?: break
                                        if (p.isConsumed) break
                                        p.consume()
                                        if (!p.pressed) {
                                            if (travel > .08f) commit(pos.toLong())
                                            break
                                        }
                                        val v = p.position - c
                                        if (v.getDistance() < c.x * .2f) {
                                            angle = null
                                            continue
                                        }
                                        val next = atan2(v.y, v.x)
                                        val diff = next - (angle ?: next)
                                        val delta = atan2(sin(diff), cos(diff))
                                        angle = next
                                        travel += abs(delta)
                                        rotation += delta * 180f / PI.toFloat()
                                        pos =
                                            (pos + delta * min(60000L, length) / (2 * PI)).coerceIn(
                                                0.0,
                                                length.toDouble(),
                                            )
                                        preview(pos.toLong())
                                    }
                                } finally {
                                    preview(null)
                                }
                            }
                    },
                Alignment.Center,
            ) {
                Box(
                    M.size(unit * 226)
                        .clip(CircleShape)
                        .background(Color(0xff191b1d))
                        .border(1.dp, Color.LightGray, CircleShape),
                    Alignment.Center,
                ) {
                    Box(
                        M.fillMaxSize().graphicsLayer { rotationZ = rotation },
                        Alignment.TopCenter,
                    ) {
                        Cover(d.s("art"), M.fillMaxSize().alpha(.32f))
                        Spacer(M.padding(top = 3.dp).size(3.dp, 9.dp).background(Color(0xffe0b475)))
                    }
                    Column(
                        M.padding(horizontal = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Txt(title, 13, Color.White, lines = 2)
                        Txt(d.s("artist"), 11, Dark.text)
                        Txt(elapsed(time), 10, Color(0xfff4cc90), mono)
                    }
                }
            }
        }
        if (problem != "") Txt(problem, 13, Dark.red, body, M.align(Alignment.BottomCenter))
    }
}
