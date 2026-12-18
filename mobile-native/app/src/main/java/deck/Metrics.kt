@file:OptIn(
    androidx.compose.foundation.ExperimentalFoundationApi::class,
    androidx.compose.foundation.layout.ExperimentalLayoutApi::class,
)

package deck

import androidx.activity.compose.*
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.text.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.util.Locale
import kotlin.math.*
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import org.json.JSONObject

private fun Double.fmt() = String.format(Locale.US, "%.1f", this)

private fun bytes(v: Double): String {
    if (!v.isFinite()) return "—"
    if (v == 0.0) return "N/A"
    val power = log10(v.coerceAtLeast(1.0)).toInt().div(3).coerceIn(0, 5)
    return (v / 1000.0.pow(power)).fmt() + " " + listOf("B", "kB", "MB", "GB", "TB", "PB")[power]
}

@Composable
fun Metrics() {
    val pager = rememberPagerState { 3 }
    val scope = rememberCoroutineScope()
    Box(M.widthIn(max = 1200.dp).fillMaxSize().padding(vertical = 40.dp)) {
        VerticalPager(
            pager,
            M.fillMaxSize()
                .padding(horizontal = 68.dp)
                .background(if (C == Dark) Color(0x6b060a10) else Color(0xc2f5f4ef)),
        ) { page ->
            CompositionLocalProvider(
                Active provides
                    (Active.current && pager.settledPage == page && !pager.isScrollInProgress)
            ) {
                when (page) {
                    0 -> Dashboard()
                    1 -> Processes()
                    2 -> Pad()
                }
            }
        }
        Column(
            M.align(Alignment.CenterEnd).padding(end = 8.dp).pointerInput(Unit) {
                var y = 0f
                detectVerticalDragGestures(
                    onDragStart = { y = 0f },
                    onDragEnd = {
                        if (abs(y) > 18.dp.toPx())
                            scope.launch {
                                pager.animateScrollToPage(
                                    (pager.currentPage - if (y > 0) 1 else -1).coerceIn(0, 2)
                                )
                            }
                    },
                ) { _, dy ->
                    y += dy
                }
            },
            Arrangement.spacedBy(6.dp),
        ) {
            listOf("Metrics", "Processes", "Mouse").forEachIndexed { i, name ->
                Key(
                    name,
                    listOf("activity", "list", "mouse")[i],
                    pager.currentPage == i,
                    m = M.size(48.dp, 44.dp),
                    only = true, iconSize = 24,
                ) {
                    scope.launch { pager.animateScrollToPage(i) }
                }
            }
        }
    }
}

@Composable
private fun Dashboard() {
    val r = feed("/metrics", 1000)
    val d = r.data
    val values =
        listOf(
            d.optDouble("cpu"),
            d.optDouble("gpu"),
            100 * d.optDouble("memoryUsed") / d.optDouble("memoryTotal"),
            d.optDouble("download"),
        )
    val history = remember { List(4) { mutableStateListOf<Double>() } }
    LaunchedEffect(r) {
        values.forEachIndexed { i, v ->
            val q = history[i]
            if (v.isFinite()) {
                if (q.size >= 40) q.removeAt(0)
                q.add(v)
            } else q.clear()
        }
    }
    fun extra(key: String, suffix: String, scale: Int = 1): String {
        if (d.isNull(key)) return ""
        val value = d.n(key) / scale
        return (if (suffix == " W") value.fmt() else value.roundToInt().toString()) + suffix
    }
    fun memory(key: String, label: String): String {
        val n = d.optDouble(key)
        if (!n.isFinite()) return ""
        val amount = when {
            n >= 1e9 -> (n / 1e9).fmt() + " GB"
            n >= 1e7 -> (n / 1e6).roundToInt().toString() + " MB"
            else -> (n / 1e6).fmt() + " MB"
        }
        return "$amount $label"
    }
    val upload = d.optDouble("upload")
    val details = listOf(
        listOf(extra("cpuTemp", " °C", 1000), extra("cpuWatts", " W")),
        listOf(if (d.optBoolean("gpuAwake")) "Awake" else "", extra("gpuMHz", " MHz"),
            extra("gpuTemp", " °C", 1000), extra("gpuWatts", " W")),
        listOf(memory("memoryUsed", "used"), memory("memoryTotal", "total")),
        listOf(when {
            !upload.isFinite() -> ""
            upload >= 1e6 -> "Upload " + (upload / 1e6).fmt() + " MB/s"
            else -> "Upload " + (upload / 1000).fmt() + " kB/s"
        }),
    )
    BoxWithConstraints(M.fillMaxSize(), Alignment.Center) {
        val scale = LocalDensity.current.fontScale
        val columns = if (maxWidth < 440.dp || scale >= 1.35f) 1 else 2
        val compact = maxHeight < 300.dp && scale <= 1.2f
        Column(
            M.fillMaxWidth().verticalScroll(rememberScrollState())
                .padding(if (compact) 10.dp else 20.dp, if (compact) 10.dp else 12.dp),
            Arrangement.spacedBy(10.dp, Alignment.CenterVertically),
        ) {
            if (r.error.isNotEmpty()) Txt(r.error, 13, C.danger)
            repeat(4 / columns) { row ->
                Row(M.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) {
                    repeat(columns) { col ->
                        val i = row * columns + col
                        MetricCard(i, values[i], details[i].filter(String::isNotEmpty).joinToString(" · "),
                            history[i], compact, M.weight(1f).fillMaxHeight())
                    }
                }
            }
        }
    }
}

@Composable
private fun MetricCard(i: Int, value: Double, detail: String, samples: List<Double>,
                       compact: Boolean, modifier: Modifier) {
    val known = value.isFinite()
    val number = when {
        !known -> "—"
        i < 3 -> value.roundToInt().toString()
        value >= 1e6 -> (value / 1e6).fmt()
        else -> (value / 1000).fmt()
    }
    val suffix = when {
        i < 3 -> "%"
        value >= 1e6 -> "MB/S"
        else -> "KB/S"
    }
    Column(
        modifier.heightIn(min = if (compact) 94.dp else 126.dp)
            .frame(C.panel, C.line).padding(if (compact) 8.dp else 12.dp),
        Arrangement.spacedBy(if (compact) 2.dp else 5.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(listOf("cpu", "layers", "server", "wifi")[i], if (compact) 18 else 24, C.red)
            Txt(listOf("CPU LOAD", "GPU", "MEMORY", "DOWNLOAD")[i], 11, C.muted, pixel, tracking = .6f)
        }
        Row(M.fillMaxWidth().height(if (compact) 38.dp else 58.dp),
            Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Row(M.weight(1f), Arrangement.spacedBy(5.dp)) {
                Txt(number, if (!known) 22 else if (compact) 31 else 40, C.text,
                    if (known) pixel else mono, M.weight(1f, fill = false).alignByBaseline())
                if (known) Txt(suffix, 11, C.muted, mono, M.alignByBaseline())
            }
            MetricPlot(samples, i, M.fillMaxWidth(.42f).fillMaxHeight())
        }
        if (detail.isNotEmpty() || !known)
            Txt(detail.ifEmpty { "Awaiting reading" }, 13, C.muted, lines = 4)
    }
}

@Composable
private fun MetricPlot(samples: List<Double>, index: Int, modifier: Modifier) {
    val colors = C
    Canvas(modifier) {
        val peak = if (index == 3) max(1.0, samples.maxOrNull() ?: 1.0) else 100.0
        val unit = min(size.width / 110, size.height / 50)
        val origin = center - Offset(55 * unit, 25 * unit)
        repeat(24) { x ->
            val sample = samples.getOrNull(samples.size - 24 + x)
            val level = if (sample == null) -1 else (8 * sample / peak).roundToInt().coerceIn(0, 8)
            repeat(9) { y ->
                val measured = y == level || (index == 0 && y < level)
                val latest = measured && x == 23
                drawCircle(
                    when { latest -> colors.red; measured -> colors.muted; else -> colors.line },
                    unit * when { latest -> 1.5f; measured -> 1.2f; else -> 1.075f },
                    origin + Offset(3 + x * 4.5f, 47 - y * 5.5f) * unit,
                )
            }
        }
    }
}

@Composable
private fun Processes() {
    val vm = VM.current
    val b = Link.current
    val r = feed("/processes", 2000, !vm.busy)
    val d = r.data
    var sort by rememberSaveable { mutableStateOf("cpu") }
    var name by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    val ram = d.s("ramMetric") == "resident-minus-shared"
    val groups = remember(d, sort) { d.rows("groups").sortedByDescending { it.n(sort) } }
    fun stats(g: JSONObject): String {
        val cpu = if (g.isNull("cpu")) "—" else g.n("cpu").fmt() + "%"
        val mem =
            if (!ram) "—"
            else (if (!g.optBoolean("ramComplete", true)) "≥" else "") + bytes(g.optDouble("ram"))
        return "$cpu CPU · $mem RAM"
    }
    Column(M.fillMaxSize().padding(6.dp), Arrangement.spacedBy(6.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Txt(
                r.error.ifBlank {
                    "Total CPU ${d.n("cpu").roundToInt()}% · ${d.optInt("count")} processes · ${groups.size} groups"
                },
                13,
                C.muted,
                body,
                M.weight(1f),
            )
            Key("CPU", "cpu", sort == "cpu") { sort = "cpu" }
            Key("RAM", "server", sort == "ram", ram) { sort = "ram" }
        }
        key(sort) {
            val peak = max(1.0, groups.firstOrNull()?.n(sort) ?: 1.0)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                items(groups.chunked(2)) { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        row.forEach { g ->
                            Column(
                                M.weight(1f)
                                    .frame(C.panel, C.line)
                                    .clickable {
                                        name = g.s("name")
                                        vm.feedback = ""
                                    }
                                    .padding(9.dp)
                            ) {
                                Txt(g.s("name") + "  ×" + g.optJSONArray("members")?.length())
                                Txt(stats(g), 11, C.muted, mono)
                                Spacer(
                                    M.padding(top = 4.dp)
                                        .fillMaxWidth((g.n(sort) / peak).toFloat().coerceIn(0f, 1f))
                                        .height(2.dp)
                                        .background(C.red)
                                )
                            }
                        }
                        if (row.size == 1) Spacer(M.weight(1f))
                    }
                }
            }
        }
    }
    if (name != "") {
        val members = groups.find { it.s("name") == name }?.rows("members").orEmpty()
        val eligible = members.filter { it.optBoolean("endable") }
        Sheet(
            name,
            {
                name = ""
                confirm = emptyList()
            },
        ) {
            if (vm.feedback != "") Txt(vm.feedback, 14, C.red, lines = 2)
            Key(
                "End all eligible (${eligible.size})",
                "stop-circle",
                enabled = eligible.isNotEmpty() && !vm.busy,
            ) {
                confirm = eligible
            }
            members.forEach { g ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(M.weight(1f)) {
                        Txt(g.s("name"))
                        Txt("PID " + g.s("pid") + " · " + stats(g), 12, C.muted)
                    }
                    Key("End", enabled = g.optBoolean("endable") && !vm.busy) {
                        confirm = listOf(g)
                    }
                }
            }
        }
        if (confirm.isNotEmpty())
            Sheet("End ${confirm.size} in $name?", { confirm = emptyList() }) {
                Txt("Unsaved work may be lost.", 14, C.danger)
                Key("End", "stop-circle", true, !vm.busy) {
                    val targets = confirm.map { "target" to (it.s("pid") + ":" + it.s("start")) }
                    confirm = emptyList()
                    vm.send(b, "/processes/end", listOf("group" to name) + targets) {
                        vm.feedback =
                            "End signal sent to ${it.optInt("sent")}. Skipped ${it.optInt("skipped")}."
                    }
                }
            }
    }
}

private data class Event(val kind: String, val delta: Offset = Offset.Zero)

@Composable
private fun Pad() {
    val b = Link.current
    val active = Active.current
    val r = feed("/connection", 2500)
    val token = r.data.s("token").takeIf { r.data.s("mouse") == "" && active }.orEmpty()
    val queue = remember(token, b) { Channel<Event>(64) }
    var error by remember(token) { mutableStateOf("") }
    LaunchedEffect(queue) {
        if (token == "") return@LaunchedEffect
        while (isActive) {
            val events = mutableListOf(queue.receive())
            delay(16)
            while (events.size < 16) {
                val e = queue.tryReceive().getOrNull() ?: break
                val prev = events.last()
                if (prev.kind == e.kind && e.delta != Offset.Zero)
                    events[events.lastIndex] = Event(e.kind, e.delta + prev.delta)
                else events.add(e)
            }
            try {
                b.get(
                    "/mouse",
                    listOf("token" to token) +
                        events.map { e ->
                            "event" to
                                if (e.kind == "move" || e.kind == "scroll")
                                    "${e.kind},${e.delta.x},${e.delta.y}"
                                else e.kind
                        },
                )
                error = ""
            } catch (e: Exception) {
                ensureActive()
                error = e.message.orEmpty()
                while (queue.tryReceive().isSuccess) {}
            }
        }
    }
    val problem = r.error.ifBlank { r.data.s("mouse").ifBlank { error } }
    Column(M.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        if (problem != "") Txt(problem, 13, C.danger, lines = 2)
        Box(
            M.weight(1f).aspectRatio(2f).frame(C.panel, C.edge).pointerInput(queue) {
                if (token != "")
                    awaitEachGesture {
                        val start = awaitFirstDown()
                        start.consume()
                        var count = 1
                        var fingers = 1
                        var moved = false
                        var scroll = false
                        var delta = Offset.Zero
                        while (true) {
                            val e = awaitPointerEvent()
                            val points = e.changes.filter { it.pressed }.take(2)
                            e.changes.forEach { it.consume() }
                            if (points.isEmpty()) {
                                if (scroll) queue.trySend(Event("end-scroll"))
                                if (
                                    !moved &&
                                        e.changes.first().uptimeMillis - start.uptimeMillis < 300
                                ) {
                                    val right =
                                        fingers == 2 ||
                                            (start.position.y > size.height * .78f &&
                                                start.position.x > size.width / 2)
                                    queue.trySend(Event(if (right) "click,right" else "click,left"))
                                }
                                break
                            }
                            fingers = max(fingers, points.size)
                            if (count != points.size) {
                                count = points.size
                                delta = Offset.Zero
                                continue
                            }
                            if (count < fingers) continue
                            points.forEach {
                                delta += (it.position - it.previousPosition) / (density * count)
                            }
                            if (!moved && delta.getDistance() < 3) continue
                            moved = true
                            if (count == 2) {
                                scroll = true
                                queue.trySend(Event("scroll", delta * -.65f))
                            } else queue.trySend(Event("move", delta * 2.6f))
                            delta = Offset.Zero
                        }
                    }
            }
        ) {
            Texture(R.drawable.trackpad, C.line)
            val edge = C.edge
            Canvas(M.fillMaxSize()) {
                drawLine(
                    edge,
                    Offset(0f, size.height * .78f),
                    Offset(size.width, size.height * .78f),
                    2f,
                )
                drawLine(
                    edge,
                    Offset(center.x, size.height * .78f),
                    Offset(center.x, size.height),
                    2f,
                )
            }
        }
    }
}
