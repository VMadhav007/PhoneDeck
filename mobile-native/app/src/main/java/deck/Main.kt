@file:OptIn(
    androidx.compose.foundation.ExperimentalFoundationApi::class,
    androidx.compose.foundation.layout.ExperimentalLayoutApi::class,
)

package deck

import android.app.Application
import android.content.Context
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.activity.viewModels
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.text.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.datastore.preferences.core.*
import androidx.datastore.preferences.preferencesDataStore
import androidx.lifecycle.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlin.math.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import org.json.JSONObject

val Context.store by preferencesDataStore("deck")

class Deck(app: Application) : AndroidViewModel(app) {
    private val store = app.store
    val watch = Watch()
    val positions = mutableMapOf<String, Long>()
    val settings =
        store.data
            .map { p -> p.asMap().mapKeys { it.key.name }.mapValues { it.value.toString() } }
            .stateIn(viewModelScope, SharingStarted.Eagerly, emptyMap())

    fun save(vararg entries: Pair<String, Any>) {
        viewModelScope.launch {
            store.edit { p ->
                entries.forEach { (k, v) -> p[stringPreferencesKey(k)] = v.toString() }
            }
        }
    }

    var busy by mutableStateOf(false)
    var feedback by mutableStateOf("")
    var revision by mutableIntStateOf(0)

    fun send(
        b: Bridge,
        path: String,
        fields: List<Pair<String, String>>,
        done: (JSONObject) -> Unit = {},
    ) {
        if (busy) return
        busy = true
        feedback = ""
        viewModelScope.launch {
            try {
                val result = b.send(path, fields)
                feedback = result.s("message")
                done(result)
            } catch (e: Exception) {
                ensureActive()
                feedback = e.message.orEmpty()
            } finally {
                busy = false
                revision++
            }
        }
    }
}

class MainActivity : ComponentActivity() {
    private val model by viewModels<Deck>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.attributes =
            window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        setContent {
            val prefs by model.settings.collectAsStateWithLifecycle()
            val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
            val state by lifecycle.currentStateFlow.collectAsState()
            val active = state.isAtLeast(Lifecycle.State.RESUMED)
            val host = prefs["host"].orEmpty()
            val bridge =
                remember(host, prefs["key"]) {
                    if (host.isBlank()) Bridge() else Bridge(host, prefs["key"].orEmpty())
                }
            CompositionLocalProvider(
                VM provides model,
                Pref provides prefs,
                Link provides bridge,
                Theme provides if (prefs["light"] == "true") Light else Dark,
                Motion provides (active && android.animation.ValueAnimator.areAnimatorsEnabled()),
            ) {
                Home(active)
            }
        }
    }

    override fun onWindowFocusChanged(focus: Boolean) {
        super.onWindowFocusChanged(focus)
        if (focus)
            WindowCompat.getInsetsController(window, window.decorView).apply {
                systemBarsBehavior =
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsetsCompat.Type.systemBars())
            }
    }
}

val VM = staticCompositionLocalOf<Deck> { error("missing model") }
val Pref = compositionLocalOf<Map<String, String>> { emptyMap() }
val Link = compositionLocalOf { Bridge() }
val Motion = compositionLocalOf { true }
val Active = compositionLocalOf { false }
val M = Modifier
val pixel = FontFamily(Font(R.font.geistpixel))
val body = FontFamily(Font(R.font.geist))
val mono = FontFamily(Font(R.font.geistmono))

data class Palette(
    val bg: Color,
    val panel: Color,
    val raised: Color,
    val line: Color,
    val edge: Color,
    val text: Color,
    val muted: Color,
    val red: Color,
    val danger: Color,
    val green: Color,
)

val Dark =
    Palette(
        Color.Black,
        Color(0xff101010),
        Color(0xff1a1a1a),
        Color(0xff303030),
        Color(0xff6b6b6b),
        Color(0xfff4f4f0),
        Color(0xffa4a4a0),
        Color(0xfffa6b50),
        Color(0xffff6c71),
        Color(0xff90c9a5),
    )
val Light =
    Palette(
        Color(0xfff5f4ef),
        Color(0xffebeae4),
        Color(0xffe2e0d8),
        Color(0xffcccac1),
        Color(0xff77756e),
        Color(0xff171714),
        Color(0xff57564f),
        Color(0xffab371e),
        Color(0xffb5131a),
        Color(0xff2d6545),
    )
val Theme = compositionLocalOf { Dark }
val C: Palette
    @Composable get() = Theme.current

fun Modifier.frame(fill: Color, line: Color) = drawWithCache {
    val a = 3.dp.toPx()
    val w = size.width
    val h = size.height
    val path =
        Path().apply {
            moveTo(2 * a, 0f)
            lineTo(w - 2 * a, 0f)
            lineTo(w - 2 * a, a)
            lineTo(w - a, a)
            lineTo(w - a, 2 * a)
            lineTo(w, 2 * a)
            lineTo(w, h - 2 * a)
            lineTo(w - a, h - 2 * a)
            lineTo(w - a, h - a)
            lineTo(w - 2 * a, h - a)
            lineTo(w - 2 * a, h)
            lineTo(2 * a, h)
            lineTo(2 * a, h - a)
            lineTo(a, h - a)
            lineTo(a, h - 2 * a)
            lineTo(0f, h - 2 * a)
            lineTo(0f, 2 * a)
            lineTo(a, 2 * a)
            lineTo(a, a)
            lineTo(2 * a, a)
            close()
        }
    onDrawBehind {
        drawPath(path, fill)
        drawPath(path, line, style = Stroke(1.dp.toPx()))
    }
}

@Composable
fun Txt(
    s: String,
    size: Int = 14,
    color: Color = C.text,
    font: FontFamily = body,
    m: Modifier = M,
    lines: Int = 1,
    tracking: Float = 0f,
) {
    BasicText(
        s,
        m,
        style = TextStyle(color = color, fontSize = size.sp, fontFamily = font, letterSpacing = tracking.sp),
        maxLines = lines,
        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
    )
}

@Composable
fun Icon(name: String, size: Int = 22, color: Color = C.text) {
    Spacer(
        M.size(size.dp).drawWithCache {
            val p = Path()
            val scale = this.size.width / 12
            (patterns[name] ?: patterns.getValue("grid")).forEachIndexed { i, v ->
                if (v == '#')
                    p.addRect(Rect(Offset(i % 12 * scale, i / 12 * scale), Size(scale, scale)))
            }
            onDrawBehind { drawPath(p, color) }
        }
    )
}

@Composable
fun Key(
    label: String,
    icon: String = "",
    selected: Boolean = false,
    enabled: Boolean = true,
    m: Modifier = M,
    only: Boolean = false,
    iconSize: Int = 22,
    click: () -> Unit,
) {
    val ink = if (selected) C.red else C.text
    Row(
        m.heightIn(min = 42.dp)
            .widthIn(min = 44.dp)
            .alpha(if (enabled) 1f else .43f)
            .frame(C.panel, if (selected) C.red else C.edge)
            .clickable(enabled = enabled, onClick = click)
            .semantics { contentDescription = label }
            .padding(8.dp, 5.dp),
        Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        Alignment.CenterVertically,
    ) {
        if (icon != "") Icon(icon, iconSize, ink)
        if (!only) Txt(label, 14, ink)
    }
}

@Composable
fun Field(label: String, value: String, secret: Boolean = false, change: (String) -> Unit) {
    Txt(label, 12, C.muted, mono)
    BasicTextField(
        value,
        change,
        M.fillMaxWidth().frame(C.panel, C.edge).padding(10.dp),
        singleLine = true,
        textStyle = TextStyle(color = C.text, fontFamily = mono, fontSize = 16.sp),
        cursorBrush = SolidColor(C.red),
        visualTransformation =
            if (secret) androidx.compose.ui.text.input.PasswordVisualTransformation()
            else androidx.compose.ui.text.input.VisualTransformation.None,
    )
}

@Composable
fun Sheet(title: String, close: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    BackHandler { close() }
    Box(M.fillMaxSize().background(Color.Black.copy(.78f)).imePadding(), Alignment.Center) {
        Spacer(M.matchParentSize().clickable { close() })
        Column(
            M.widthIn(max = 570.dp)
                .fillMaxWidth(.94f)
                .padding(vertical = 10.dp)
                .frame(C.panel, C.edge)
                .clickable(interactionSource = null, indication = null) {}
                .verticalScroll(rememberScrollState())
                .padding(14.dp),
            Arrangement.spacedBy(9.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Txt(title, 21, C.text, pixel, M.weight(1f))
                Key("Close", "x", only = true, click = close)
            }
            content()
        }
    }
}

@Composable
fun Slider(
    label: String,
    value: Float,
    enabled: Boolean,
    m: Modifier = M,
    preview: (Float?) -> Unit = {},
    tape: Boolean = false,
    trackColor: Color? = null,
    commit: (Float) -> Unit,
) {
    var drag by remember { mutableStateOf<Float?>(null) }
    val current by rememberUpdatedState(commit)
    val color = if (enabled) C.red else C.edge
    val rest = C.edge
    val v = (drag ?: value).coerceIn(0f, 1f)
    Canvas(
        m.height(36.dp)
            .semantics {
                contentDescription = label
                setProgress {
                    if (enabled) current(it)
                    enabled
                }
            }
            .pointerInput(enabled) {
                if (enabled)
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        down.consume()
                        fun update(x: Float) {
                            drag = (x / size.width).coerceIn(0f, 1f)
                            preview(drag)
                        }
                        update(down.position.x)
                        try {
                            while (true) {
                                val p = awaitPointerEvent().changes.first()
                                if (p.isConsumed) break
                                p.consume()
                                update(p.position.x)
                                if (!p.pressed) {
                                    current(drag!!)
                                    break
                                }
                            }
                        } finally {
                            drag = null
                            preview(null)
                        }
                    }
            }
    ) {
        val x = size.width * v
        if (trackColor != null) {
            val start = Offset(0f, center.y)
            val thumb = Offset(x, center.y)
            val tint = trackColor
            drawLine(Dark.line, start, Offset(size.width, center.y), 2.dp.toPx())
            drawLine(if (enabled) tint else rest, start, thumb, 2.dp.toPx())
            drawCircle(if (enabled) tint else rest, 6.dp.toPx(), thumb)
            return@Canvas
        }
        if (tape) {
            val step = 4.64.dp.toPx()
            for (i in 0..(size.width / step).toInt()) {
                val px = step * i
                drawCircle(if (px < x) Dark.red else rest, 1.3.dp.toPx(), Offset(px, center.y))
            }
            drawLine(Dark.red, Offset(x, center.y - 14.dp.toPx()), Offset(x, center.y + 14.dp.toPx()), 2.dp.toPx())
            return@Canvas
        }
        for (i in 0..48) drawCircle(
            if (i / 48f <= v) color else rest,
            1.5.dp.toPx(),
            Offset(i * size.width / 48, center.y),
        )
        drawCircle(color, 6.dp.toPx(), Offset(x, center.y))
    }
}

data class Reading(
    val data: JSONObject = JSONObject(),
    val error: String = "",
    val at: Long = android.os.SystemClock.elapsedRealtime(),
)

@Composable
fun feed(path: String, ms: Long, enabled: Boolean = true): Reading {
    val vm = VM.current
    val b = Link.current
    val active = Active.current && enabled
    var reading by remember(path, b) { mutableStateOf(Reading()) }
    LaunchedEffect(active, path, b, vm.revision) {
        var since = ""
        var legacy = false
        while (active && isActive) {
            try {
                val url =
                    if (path != "/media") path
                    else if (legacy) "/media"
                    else "/media/events?since=" + android.net.Uri.encode(since)
                val data = b.get(url)
                reading = Reading(data)
                since = data.s("event")
                if (path != "/media" || legacy || since == "") delay(ms)
            } catch (e: Exception) {
                ensureActive()
                if (e is BridgeError && e.status == 404 && path == "/media" && !legacy) {
                    legacy = true
                    continue
                }
                reading = Reading(error = e.message.orEmpty())
                since = ""
                delay(3500)
            }
        }
    }
    return reading
}

@Composable
fun Loader() {
    val ink = C.text
    val active = Active.current && Motion.current
    val wave = remember { Animatable(0f) }
    LaunchedEffect(active) {
        if (active) wave.animateTo(1f, infiniteRepeatable(tween(2025, easing = LinearEasing)))
    }
    Canvas(M.size(32.dp)) {
        val step = size.width * .897f / 6
        val radius = size.width * .72f / 14
        for (y in 0..6) for (x in 0..6) {
            val ring = abs(x - 2) + abs(y - 2)
            val t = (wave.value - .12f * ring + 1) % 1
            val opacity =
                when {
                    !active -> .95f - .75f * ring / 8
                    t < .34f -> .075f + .925f * EaseInOut.transform(t / .34f)
                    t < .6f -> 1f - .73f * EaseInOut.transform((t - .34f) / .26f)
                    else -> .27f - .195f * EaseInOut.transform((t - .6f) / .4f)
                }
            drawCircle(
                ink.copy(opacity.coerceIn(0f, 1f)),
                radius,
                Offset(radius + x * step, radius + y * step),
            )
        }
    }
}
