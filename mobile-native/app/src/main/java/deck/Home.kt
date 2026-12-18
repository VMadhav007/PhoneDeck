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
import kotlin.math.*
import kotlinx.coroutines.*

val pages = listOf("Dock", "Music", "Clock", "Media", "Monitor", "Metrics")
val icons = listOf("grid", "music", "clock", "play", "monitor", "activity")

@Composable
fun Home(active: Boolean) {
    val pager = rememberPagerState { 6 }
    val scope = rememberCoroutineScope()
    val vm = VM.current
    val motion = Motion.current
    var menu by remember { mutableStateOf(false) }
    var sheet by remember { mutableStateOf("") }
    var shown by rememberSaveable { mutableStateOf(true) }
    var full by rememberSaveable { mutableIntStateOf(-1) }
    val visible = shown && full < 0
    fun reveal() {
        full = -1
        shown = true
    }
    fun expand(on: Boolean) {
        if (on) full = pager.currentPage else reveal()
    }
    val progress =
        animateFloatAsState(
            if (visible) 1f else 0f,
            tween(
                if (!motion) 0 else if (visible) 230 else 175,
                easing = if (visible) EaseOutCubic else EaseInCubic,
            ),
            label = "Dock",
        )
    LaunchedEffect(pager.settledPage) {
        vm.feedback = ""
        if (full != pager.settledPage) full = -1
    }
    BackHandler(menu || full >= 0 || !shown) { if (menu) menu = false else reveal() }
    // React Native SafeAreaView retains the landscape navigation inset in immersive mode.
    val safeSides = WindowInsets.displayCutout.union(WindowInsets.navigationBarsIgnoringVisibility)
        .only(WindowInsetsSides.Horizontal)
    Box(M.fillMaxSize().background(C.bg), Alignment.Center) {
        Wallpaper(active && sheet == "" && full != 1 && full != 3, full == 1 || full == 3)
        HorizontalPager(pager, M.fillMaxSize(), userScrollEnabled = full != 3 && full != 1) { index
            ->
            val expanded = full == index
            val on =
                active && pager.settledPage == index && !pager.isScrollInProgress && sheet == ""
            CompositionLocalProvider(Active provides on) {
                Box(
                    M.fillMaxSize()
                        .then(
                            if (index == 3 || full == 1) M
                            else
                                M.windowInsetsPadding(
                                    safeSides
                                )
                        )
                        .graphicsLayer {
                            val t = progress.value
                            translationY = -14.dp.toPx() * t
                            scaleX =
                                1 - t * (if (index == 1 || index == 2 || index == 3) .06f else .02f)
                            scaleY = 1 - t * .06f
                            if (motion)
                                alpha =
                                    1 -
                                        .14f *
                                            abs(pager.getOffsetDistanceInPages(index))
                                                .coerceAtMost(1f)
                        },
                    Alignment.Center,
                ) {
                    when (index) {
                        0 -> Dock()
                        1 -> Music(expanded, ::expand)
                        2 -> Clock(expanded, visible, ::expand)
                        3 -> Media(expanded, ::expand)
                        4 -> Monitor()
                        5 -> Metrics()
                    }
                }
            }
        }
        if (menu)
            Spacer(
                M.matchParentSize().clickable(interactionSource = null, indication = null) {
                    menu = false
                }
            )
        val swipe =
            M.pointerInput(visible) {
                awaitEachGesture {
                    val start = awaitFirstDown(false).position
                    while (true) {
                        val e = awaitPointerEvent(PointerEventPass.Initial)
                        if (e.changes.size != 1) break
                        val p = e.changes.first()
                        val delta = p.position - start
                        val travel = delta.y * (if (visible) 1 else -1)
                        if (travel > 18.dp.toPx() && travel > abs(delta.x) * 1.25f) {
                            p.consume()
                            menu = false
                            if (visible) shown = false else reveal()
                            break
                        }
                        if (!p.pressed) break
                    }
                }
            }
        BoxWithConstraints(
            M.align(Alignment.BottomCenter)
                .then(if (pager.currentPage == 3) M else M.windowInsetsPadding(safeSides))
                .padding(8.dp)
                .widthIn(max = 528.dp)
                .fillMaxWidth()
                .graphicsLayer { translationY = (1 - progress.value) * 60.dp.toPx() }
                .then(if (visible) swipe else M)
                .frame(C.panel, C.edge)
                .padding(3.dp)
        ) {
            val tab = (maxWidth - 46.dp) / 6
            val compact = maxWidth < 408.dp || LocalDensity.current.fontScale > 1.2f
            Row(verticalAlignment = Alignment.CenterVertically) {
                pages.forEachIndexed { i, name ->
                    Column(
                        M.width(tab)
                            .height(44.dp)
                            .clickable {
                                menu = false
                                scope.launch {
                                    if (motion) pager.animateScrollToPage(i)
                                    else pager.scrollToPage(i)
                                }
                            }
                            .semantics {
                                contentDescription = name
                                selected = pager.currentPage == i
                            }
                            .padding(bottom = 5.dp),
                        Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
                        Alignment.CenterHorizontally,
                    ) {
                        Icon(icons[i], 20)
                        if (!compact) Txt(name, 10, C.muted)
                    }
                }
                Spacer(M.width(2.dp))
                Spacer(M.width(1.dp).height(44.dp).background(C.line))
                Box(
                    M.size(43.dp, 44.dp)
                        .clickable { menu = !menu }
                        .semantics { contentDescription = "More settings" },
                    Alignment.Center,
                ) {
                    Icon("more", 22, if (menu) C.red else C.text)
                }
            }
            Row(
                M.align(Alignment.BottomStart).offset {
                    IntOffset(
                        ((pager.currentPage + pager.currentPageOffsetFraction + .5f) * tab.toPx() -
                                14.5.dp.toPx())
                            .roundToInt(),
                        -2.dp.roundToPx(),
                    )
                },
                Arrangement.spacedBy(1.dp),
            ) {
                repeat(6) { Spacer(M.size(4.dp, 3.dp).background(C.red)) }
            }
        }
        if (!visible && full != 1)
            Box(
                M.align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(if (pager.currentPage == 2) 18.dp else 36.dp)
                    .then(swipe),
                Alignment.BottomCenter,
            ) {
                Box(
                    M.width(96.dp)
                        .fillMaxHeight()
                        .clickable(interactionSource = null, indication = null) { reveal() }
                        .padding(bottom = 8.dp),
                    Alignment.BottomCenter,
                ) {
                    if (full < 0) Spacer(M.size(36.dp, 4.dp).background(C.edge))
                }
            }
        Box(
            M.align(Alignment.BottomCenter)
                .widthIn(max = 528.dp)
                .fillMaxWidth()
                .padding(bottom = 64.dp),
            Alignment.BottomEnd,
        ) {
            androidx.compose.animation.AnimatedVisibility(
                menu,
                enter = fadeIn(tween(150)) + slideInVertically(tween(150)) { it / 12 },
                exit = fadeOut(tween(80)),
            ) {
                Column(M.frame(C.panel, C.edge).padding(4.dp)) {
                    val light = C == Light
                    listOf(
                            "Switch to " + (if (light) "dark" else "light") + " mode",
                            "Desktop connection",
                            "Background settings",
                        )
                        .forEachIndexed { i, name ->
                            Row(
                                M.width(226.dp)
                                    .height(44.dp)
                                    .clickable {
                                        menu = false
                                        when (i) {
                                            0 -> vm.save("light" to !light)
                                            1 -> sheet = "connection"
                                            else -> sheet = "background"
                                        }
                                    }
                                    .padding(horizontal = 12.dp),
                                Arrangement.spacedBy(10.dp),
                                Alignment.CenterVertically,
                            ) {
                                Icon(listOf(if (light) "moon" else "sun", "wifi", "sliders")[i])
                                Txt(name, 16)
                            }
                        }
                }
            }
        }
        when (sheet) {
            "connection" -> Connection { sheet = "" }
            "background" -> Library("background") { sheet = "" }
        }
        Alerts(active)
    }
}

@Composable
fun Connection(close: () -> Unit) {
    val b = Link.current
    val vm = VM.current
    val scope = rememberCoroutineScope()
    var host by remember { mutableStateOf(if (b.key == "") "" else b.host) }
    var key by remember { mutableStateOf(b.key) }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    fun connect() {
        busy = true
        scope.launch {
            try {
                val link = Bridge.wifi(host, key)
                link.get("/connection").getString("token")
                vm.save("host" to link.host, "key" to link.key)
                close()
            } catch (e: Exception) {
                error = e.message.orEmpty()
            } finally {
                busy = false
            }
        }
    }
    val permission =
        rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
        ) {
            if (it) connect() else error = "Allow local network access in Android settings."
        }
    Sheet("Desktop connection", close) {
        Field("PC IPv4 address · default port 8765", host) { host = it }
        Field("Wi-Fi key", key, true) { key = it }
        if (error != "") Txt(error, 14, C.danger, lines = 3)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Key("Use USB", enabled = !busy) {
                vm.save("host" to "", "key" to "")
                close()
            }
            Key(if (busy) "Connecting…" else "Connect over Wi-Fi", "wifi", true, !busy) {
                if (android.os.Build.VERSION.SDK_INT >= 37)
                    permission.launch("android.permission.ACCESS_LOCAL_NETWORK")
                else connect()
            }
        }
    }
}
