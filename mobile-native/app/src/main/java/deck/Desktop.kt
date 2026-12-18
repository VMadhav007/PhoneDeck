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
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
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
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import kotlin.math.*
import kotlinx.coroutines.*
import org.json.JSONObject

private val shortcuts =
    mapOf(
        "Terminal" to "terminal",
        "VS Code" to "code",
        "Browser" to "globe",
        "Files" to "folder",
        "Spotify" to "music",
        "Discord" to "message-circle",
        "Snip" to "scissors",
        "Task Manager" to "activity",
        "Mute" to "volume-x",
        "Screen Off" to "monitor",
        "Lock" to "lock",
        "Settings" to "sliders",
        "Notepad" to "file-text",
        "TextEdit" to "edit-3",
        "Calculator" to "hash",
        "Wi-Fi" to "wifi",
        "Bluetooth" to "bluetooth",
        "Crunchyroll" to "crunchyroll",
        "JioHotstar" to "hotstar",
    )

@Composable
fun Texture(id: Int = R.drawable.dots, ink: Color = Dark.raised) {
    val image = ImageBitmap.imageResource(id)
    Spacer(
        M.fillMaxSize().padding(if (id == R.drawable.grille) 0.dp else 4.dp).drawWithCache {
            // Expo repeats the 3x3 tile in dp. The nodpi resource is in physical pixels.
            val shader = ImageShader(image, TileMode.Repeated, TileMode.Repeated)
            shader.setLocalMatrix(android.graphics.Matrix().apply { setScale(density, density) })
            val brush = ShaderBrush(shader)
            val tint = ColorFilter.tint(ink)
            onDrawBehind { drawRect(brush, colorFilter = tint) }
        }
    )
}

@Composable
fun Dock() {
    val vm = VM.current
    val b = Link.current
    val reading = feed("/connection?radios=1", 2500)
    val items = reading.data.rows("shortcuts")
    var dialog by remember { mutableStateOf<JSONObject?>(null) }
    var pending by remember { mutableStateOf("") }
    val haptic = LocalHapticFeedback.current
    fun launch(name: String, action: String = "open") {
        pending = name
        vm.send(b, "/launch", listOf("app" to name, "action" to action))
    }
    val list = rememberLazyListState()
    BoxWithConstraints(M.widthIn(max = 920.dp).fillMaxSize().padding(14.dp, 36.dp)) {
        val cols = if (maxWidth >= 492.dp) 4 else if (maxWidth >= 332.dp) 3 else 2
        val h = floor((maxHeight.value - 40) / 3).coerceIn(36f, 112f).dp
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
            modifier = M.fillMaxSize(),
        ) {
            Row(
                M.fillMaxWidth().height(16.dp),
                Arrangement.spacedBy(8.dp, Alignment.End),
                Alignment.CenterVertically,
            ) {
                val err = reading.error != ""
                Spacer(
                    M.size(7.dp)
                        .background(
                            if (err) C.danger else if (items.isEmpty()) C.muted else C.green,
                            CircleShape,
                        )
                )
                Txt(
                    reading.error
                        .ifBlank {
                            vm.feedback.ifBlank {
                                if (items.isEmpty()) "Connecting to desktop"
                                else if (reading.data.s("platform") == "win32") "Windows connected"
                                else "Desktop connected"
                            }
                        }
                        .uppercase(),
                    11,
                    if (err) C.danger else C.muted,
                    tracking = .45f,
                )
            }
            LazyColumn(
                M.height(h * 3 + 16.dp),
                state = list,
                flingBehavior = rememberSnapFlingBehavior(list, SnapPosition.Start),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(items.chunked(cols)) { row ->
                    Row(M.height(h), Arrangement.spacedBy(8.dp)) {
                        row.forEach { item ->
                            val name = item.s("label")
                            val on = item.optBoolean("enabled")
                            val available = item.optBoolean("available")
                            val options =
                                item.s("picker") != "" || item.optBoolean("settingsAvailable")
                            val i = items.indexOf(item)
                            val ink =
                                when (name) {
                                    "Spotify" -> Color(0xff1ed760)
                                    "Crunchyroll" -> Color(0xffff782b)
                                    else ->
                                        if (on) C.bg
                                        else if (
                                            item.isNull("enabled") &&
                                                name != "JioHotstar" &&
                                                (i / cols + i % cols) % 2 == 0
                                        )
                                            Dark.red
                                        else Dark.muted
                                }
                            Box(
                                M.weight(1f)
                                    .fillMaxHeight()
                                    .frame(if (on) C.red else Color.Black, C.line)
                                    .combinedClickable(
                                        enabled = !vm.busy && (available || options),
                                        onLongClick =
                                            if (options)
                                                ({
                                                    haptic.performHapticFeedback(
                                                        HapticFeedbackType.LongPress
                                                    )
                                                    if (item.s("picker") != "") dialog = item
                                                    else launch(name, "settings")
                                                })
                                            else null,
                                    ) {
                                        if (name == "Lock") dialog = item
                                        else if (available) launch(name)
                                    },
                                Alignment.Center,
                            ) {
                                Texture(ink = if (on) C.bg.copy(.25f) else Dark.raised)
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    Icon(
                                        shortcuts[name] ?: "grid",
                                        (h.value - 36).toInt().coerceIn(14, 38),
                                        if (available || options) ink else Dark.edge,
                                    )
                                    Txt(
                                        name + if (vm.busy && pending == name) "…" else "",
                                        14,
                                        if (on) C.bg else Dark.text.copy(alpha = if (available || options) 1f else .48f),
                                    )
                                }
                            }
                        }
                        repeat(cols - row.size) { Spacer(M.weight(1f)) }
                    }
                }
            }
        }
    }
    dialog?.let { item ->
        if (item.s("label") == "Lock")
            Sheet("Lock the PC?", { dialog = null }) {
                Txt("Unlock it from the desktop to resume.")
                Key("Lock PC", "lock") {
                    dialog = null
                    launch("Lock")
                }
            }
        else
            Devices(item, { dialog = null }) {
                dialog = null
                launch(item.s("label"), "settings")
            }
    }
}

@Composable
fun Devices(item: JSONObject, close: () -> Unit, settings: () -> Unit) {
    val b = Link.current
    val kind = item.s("picker")
    var items by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var error by remember { mutableStateOf("") }
    var network by remember { mutableStateOf<JSONObject?>(null) }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun request(choice: JSONObject? = null) {
        busy =
            if (choice == null) "Scanning…"
            else if (kind == "bluetooth") "Pairing… Check the desktop for prompts."
            else "Connecting…"
        error = ""
        scope.launch {
            try {
                val fields =
                    mutableListOf(
                        "kind" to kind,
                        "action" to if (choice == null) "scan" else "select",
                    )
                if (choice != null) fields += "id" to choice.getString("id")
                if (password != "") fields += "password" to password
                items = b.send("/devices", fields).rows("items")
                network = null
                password = ""
            } catch (e: Exception) {
                error = e.message.orEmpty()
            } finally {
                busy = ""
            }
        }
    }
    LaunchedEffect(kind) { request() }
    Sheet(
        when (kind) {
            "wifi" -> "Wi-Fi networks"
            "bluetooth" -> "Bluetooth devices"
            else -> "Audio output"
        },
        close,
    ) {
        if (error != "") Txt(error, 14, C.danger, lines = 4)
        if (busy != "") {
            Loader()
            Txt(busy)
        } else if (network != null) {
            Field(network!!.s("label"), password, true) { password = it }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Key("Connect", enabled = password != "") { request(network) }
                Key("Back") {
                    network = null
                    password = ""
                    error = ""
                }
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Key("Scan again", "scan") { request() }
                if (item.optBoolean("settingsAvailable"))
                    Key("Desktop settings", "sliders", click = settings)
            }
            if (items.isEmpty()) Txt("No devices or networks found.")
            items.forEach { device ->
                val selected = device.optBoolean("selected")
                val enabled = !selected && device.optBoolean("selectable", true)
                Row(
                    M.fillMaxWidth()
                        .frame(C.raised, C.line)
                        .clickable(enabled = enabled) {
                            if (device.optBoolean("passwordRequired")) {
                                if (b.key != "")
                                    error = "Use USB to enter a new desktop Wi-Fi password."
                                else network = device
                            } else request(device)
                        }
                        .padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(M.weight(1f)) {
                        Txt(device.s("label"), 16, if (enabled || selected) C.text else C.muted)
                        Txt(device.s("detail"), 12, C.muted)
                    }
                    if (selected) Icon("check", 20, C.green)
                }
            }
        }
    }
}

private val modes = listOf("standard", "fps1", "fps2", "racing", "rts", "game1", "game2", "custom")
private val names =
    listOf("Standard", "FPS1", "FPS2", "Racing", "RTS", "Game 1", "Game 2", "Custom FPS2")
private val symbols =
    listOf(
        "display-spark",
        "crosshair",
        "target-lock",
        "checkered-flag",
        "chess-rook",
        "arcade-ship",
        "gamepad",
        "calibration",
    )

@Composable
fun Monitor() {
    val vm = VM.current
    val b = Link.current
    var preview by remember { mutableStateOf<Float?>(null) }
    val reading = feed("/monitor", 3500, !vm.busy && preview == null)
    val d = reading.data
    val max = d.optInt("maximum", 100).coerceAtLeast(1)
    val v = d.optInt("brightness") / max.toFloat()
    fun command(action: String, value: String) =
        vm.send(b, "/monitor", listOf("action" to action, "value" to value))
    val status =
        reading.error.ifBlank {
            vm.feedback.ifBlank {
                when {
                    vm.busy -> "Applying…"
                    d.length() == 0 -> "Reading monitor…"
                    d.s("mode") == "unknown" -> "Unknown game mode"
                    else -> ""
                }
            }
        }
    Column(
        M.widthIn(max = 900.dp).fillMaxSize().padding(20.dp, 36.dp),
        Arrangement.spacedBy(8.dp),
    ) {
        if (status != "") Txt(status, 13, C.danger, m = M.align(Alignment.End), lines = 2)
        if (vm.busy || (d.length() == 0 && reading.error == "")) Loader()
        CompositionLocalProvider(Theme provides Dark) {
            repeat(2) { row ->
                Row(M.weight(1f), Arrangement.spacedBy(8.dp)) {
                    repeat(4) { col ->
                        val i = row * 4 + col
                        val chosen = d.s("mode") == modes[i]
                        val ink = if (d.length() == 0) C.edge else if (chosen) C.red else C.muted
                        Box(
                            M.weight(1f).fillMaxHeight().frame(Color.Black, C.line).clickable(
                                enabled = d.length() > 0 && !vm.busy
                            ) {
                                if (!chosen || i == 0) command("mode", modes[i])
                            },
                            Alignment.Center,
                        ) {
                            Texture()
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(symbols[i], 36, ink)
                                Txt(names[i], 14, ink)
                                if (chosen)
                                    Row(horizontalArrangement = Arrangement.spacedBy(1.dp)) {
                                        repeat(6) { Spacer(M.size(4.dp, 3.dp).background(ink)) }
                                    }
                            }
                        }
                    }
                }
            }
            Box(M.fillMaxWidth().frame(Color.Black, C.line)) {
                Box(M.matchParentSize()) { Texture() }
                Row(
                    M.fillMaxWidth().padding(12.dp, 8.dp),
                    Arrangement.spacedBy(12.dp),
                    Alignment.CenterVertically,
                ) {
                    Icon("sun", 18, C.red)
                    val enabled = d.optBoolean("brightnessEnabled")
                    Column {
                        Txt("BRIGHTNESS", 11, C.muted, pixel)
                        if (!enabled && d.length() > 0)
                            Txt(
                                if (d.s("mode") in listOf("standard", "custom")) "Unavailable"
                                else "Locked",
                                11,
                                C.muted,
                            )
                    }
                    Slider(
                        "Monitor brightness",
                        v,
                        enabled && !vm.busy,
                        M.weight(1f),
                        { preview = it },
                        trackColor = Dark.red,
                    ) {
                        command("brightness", (it * max).roundToInt().toString())
                    }
                    Txt(
                        if (d.isNull("brightness")) "—" else "${((preview?:v)*100).roundToInt()}%",
                        16,
                        C.text,
                        mono,
                    )
                    if (!d.isNull("contrast") || !d.isNull("gamma")) Txt(
                        "CONTRAST " +
                            d.s("contrast").ifBlank { "—" } +
                            "   GAMMA " +
                            d.s("gamma").ifBlank { "—" },
                        11,
                        C.muted,
                        mono,
                    )
                }
            }
        }
    }
}
