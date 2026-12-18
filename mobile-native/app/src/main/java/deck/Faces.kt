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
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.time.*
import java.time.format.DateTimeFormatter
import kotlin.math.*
import kotlinx.coroutines.*

// Preserve the stored IDs of the five remaining faces across upgrades.
val faces = listOf("World map", "Analog", "Flip", "Seconds Ring", "Kubeon")
private fun faceIndex(saved: String?) = ((saved?.toIntOrNull() ?: 1) - 1).takeIf { it in faces.indices } ?: 0

val swatches =
    listOf(
        "Silver",
        "Mint",
        "Lavender",
        "Coral",
        "Apricot",
        "Sky",
        "Gold",
        "Lilac",
        "Seafoam",
        "Teal",
        "Rose",
        "Sand",
        "Red",
        "Orange",
    )
val inks =
    listOf(
            0xbbbbbb,
            0xb7f2ca,
            0xc8ceff,
            0xffa6aa,
            0xffca80,
            0xc6e2ff,
            0xffe169,
            0xe8cffa,
            0xbffbe9,
            0x7acacd,
            0xeaa0bb,
            0xc4b891,
            0xff1616,
            0xfa6b50,
        )
        .map { Color(it or 0xff000000.toInt()) }
val barlow = FontFamily(Font(R.font.barlow))

fun two(n: Int) = n.toString().padStart(2, '0')

@Composable
fun FaceSettings() {
    val p = Pref.current
    val vm = VM.current
    val selected = p["ink"]?.toIntOrNull() ?: 0
    Txt("Clock color", 16, C.text, pixel)
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        inks.forEachIndexed { i, c ->
            Box(
                M.size(36.dp)
                    .background(c)
                    .border(2.dp, if (selected == i) C.red else C.panel)
                    .clickable { vm.save("ink" to i) }
                    .semantics { contentDescription = swatches[i] },
                Alignment.Center,
            ) {
                if (selected == i) Icon("check", 20, Color.Black)
            }
        }
    }
    Txt("Clock face", 16, C.text, pixel)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        faces.forEachIndexed { i, name ->
            Key(name, selected = i == faceIndex(p["face"])) { vm.save("face" to i + 1) }
        }
    }
    if (faces[faceIndex(p["face"])] == "Kubeon")
        Txt("Typography Kubeon by Aexcos", 12, C.muted)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Toggle("24-hour time", "military", false)
        Toggle("Show seconds", "seconds", true)
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Txt("Clock brightness")
        Slider(
            "Clock brightness",
            ((p["brightness"]?.toFloatOrNull() ?: 1f) - .25f) / .75f,
            true,
            M.weight(1f),
        ) {
            vm.save("brightness" to (.25f + it * .75f))
        }
    }
}

@Composable
fun Toggle(label: String, key: String, default: Boolean) {
    val on = Pref.current[key]?.toBoolean() ?: default
    val vm = VM.current
    Key(label, if (on) "check" else "", on) { vm.save(key to !on) }
}

@Composable
fun Faces(full: Boolean, exit: () -> Unit) {
    val vm = VM.current
    val p = Pref.current
    val initial = faceIndex(p["face"])
    val pager = rememberPagerState(faces.size * 1000 + initial) { faces.size * 2001 }
    val seconds = p["seconds"] != "false"
    val active = Active.current
    val military = p["military"] == "true"
    val ink = p["ink"]?.toIntOrNull() ?: 0
    val brightness = p["brightness"]?.toFloatOrNull() ?: 1f
    val accent = if (ink == 13) C.red else inks[ink]
    val color =
        if (ink == 0) C.text
        else if (C == Light && ink != 13) lerp(accent, C.text, .62f) else accent
    val now by
        produceState(ZonedDateTime.now(), active, seconds, initial) {
            val interval =
                if (
                    seconds && faces[initial] != "Kubeon" &&
                        (faces[initial] != "Analog" || !android.animation.ValueAnimator.areAnimatorsEnabled())
                )
                    1000L
                else 60000L
            while (active) {
                value = ZonedDateTime.now()
                delay(interval - System.currentTimeMillis() % interval)
            }
        }
    LaunchedEffect(pager.settledPage) {
        if (initial != pager.settledPage % faces.size) vm.save("face" to (pager.settledPage % faces.size + 1))
    }
    val hour = if (military) now.hour else (now.hour + 11) % 12 + 1
    val parts = listOf(two(hour), two(now.minute), two(now.second)).take(if (seconds) 3 else 2)
    val time = (if (military) two(hour) else hour.toString()) + ":" + parts[1]
    val period = if (military) "" else if (now.hour < 12) "AM" else "PM"
    val detail = listOfNotNull(if (seconds) two(now.second) + " SEC" else null,
        period.takeIf { it.isNotEmpty() }).joinToString("   ")
    val date = now.format(DateTimeFormatter.ofPattern(
        android.text.format.DateFormat.getBestDateTimePattern(java.util.Locale.getDefault(), "EEEEMMMd")
    ))
    VerticalPager(pager, M.fillMaxSize()) { i ->
        val name = faces[i % faces.size]
        val motion = active && pager.settledPage == i && !pager.isScrollInProgress && Motion.current
        BoxWithConstraints(
            M.fillMaxSize()
                .alpha(if (C == Dark) brightness else .7f + .3f * brightness)
                .clickable(
                    enabled = full,
                    interactionSource = null,
                    indication = null,
                    onClick = exit,
                )
                .semantics {
                    contentDescription =
                        name + " clock " + (if (name == "Kubeon") time else parts.joinToString(":")) + " " + period
                },
            Alignment.Center,
        ) {
            when (name) {
                "World map" -> {
                    World(now, if (ink == 0) Color(if (C == Light) 0xff805006 else 0xffffc35a) else color, full)
                    ClockArtwork(name, now, time, detail, color.takeIf { ink != 0 }, full)
                }
                "Analog", "Seconds Ring" -> Dial(now, time, period, accent, name == "Analog", seconds, motion, full)
                "Kubeon" -> ClockArtwork(name, now, parts[0] + ":" + parts[1], "", color)
                "Flip" -> {
                    val h =
                        minOf(maxHeight - 42.dp, 240.dp,
                            (minOf(maxWidth, 828.dp) - 32.dp - 14.dp * (parts.size - 1)) / (parts.size * 1.05f)
                        ).coerceAtLeast(36.dp)
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            parts.forEach { Flip(it, h, color, motion) }
                        }
                        Row(M.width(h * (1.05f * parts.size) + 14.dp * (parts.size - 1)), Arrangement.SpaceBetween) {
                            Txt(date.uppercase(), 11, C.muted, mono, tracking = .6f)
                            Txt(period, 11, C.text, mono, tracking = .6f)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Flip(text: String, h: Dp, color: Color, motion: Boolean) {
    var previous by remember { mutableStateOf(text) }
    val flipping = motion && previous != text
    // A fresh angle prevents a one-frame flash of the new value before the effect starts.
    val angle = remember(text, motion) { Animatable(0f) }
    LaunchedEffect(text, motion) {
        if (flipping) angle.animateTo(180f, tween(440, easing = CubicBezierEasing(.42f,0f,.66f,1f)))
        previous = text
    }
    Box(
        M.size(h * 1.05f, h)
            .clip(RoundedCornerShape(14.dp))
            .border(1.dp, C.line, RoundedCornerShape(14.dp)),
        Alignment.Center,
    ) {
        @Composable
        fun plate(top: Boolean, number: String, moving: Boolean) {
            val surface = if (top) C.raised else C.panel
            // Both halves share the same full-size text layout and hinge, even at odd pixel heights.
            Box(
                M.matchParentSize()
                    .graphicsLayer {
                        if (moving) {
                            val a = angle.value
                            cameraDistance = size.height * 3.5f
                            rotationX = if (top) -a.coerceAtMost(90f) else (180f-a).coerceAtMost(90f)
                            alpha = if ((a < 90f) == top) 1f else 0f
                        }
                    }
                    .drawWithContent {
                        val mid = size.height / 2
                        clipRect(top = if (top) 0f else mid, bottom = if (top) mid else size.height) {
                            drawRect(surface)
                            this@drawWithContent.drawContent()
                            if (flipping) {
                                val a = angle.value / 90f
                                val shade = when {
                                    moving -> (1f-abs(a-1f)) * .40f
                                    top -> (1f-a).coerceAtLeast(0f) * .30f
                                    else -> (a-1f).coerceAtLeast(0f) * .30f
                                }
                                drawRect(Color.Black, alpha = shade)
                            }
                        }
                    },
                Alignment.Center,
            ) {
                Txt(number, (h.value * .79).toInt(), color, barlow)
            }
        }
        plate(true, text, false)
        plate(false, if (flipping) previous else text, false)
        if (flipping) {
            plate(true, previous, true)
            plate(false, text, true)
        }
        Spacer(M.fillMaxWidth().height(1.dp).background(C.bg))
        Row(M.fillMaxWidth(), Arrangement.SpaceBetween) {
            repeat(2) { Spacer(M.size(6.dp, 12.dp).background(C.edge)) }
        }
    }
}

@Composable
private fun World(now: ZonedDateTime, accent: Color, full: Boolean) {
    val ctx = LocalContext.current
    val light = C == Light
    val land = remember { ctx.assets.open("world").bufferedReader().use { it.readLines() } }
    val bands =
        remember(now.toEpochSecond() / 600) {
            val utc = now.withZoneSameInstant(ZoneOffset.UTC)
            val noon = 180 - (utc.hour + utc.minute / 60.0) * 15
            val declination = .409 * sin(2 * PI * (utc.dayOfYear - 81) / 365)
            val points = List(3) { mutableListOf<Offset>() }
            land.forEachIndexed { y, row ->
                val lat = 81 - y * 3
                row.forEachIndexed { x, ch ->
                    if (ch == '1') {
                        val lon = -177 + x * 3
                        val sun =
                            sin(lat * PI / 180) * sin(declination) +
                                cos(lat * PI / 180) *
                                    cos(declination) *
                                    cos((lon - noon) * PI / 180)
                        points[if (sun > .1) 2 else if (sun > -.12) 1 else 0].add(
                            Offset(361 + lon * 1.52f, 136 - lat * 1.46f)
                        )
                    }
                }
            }
            points
        }
    BoxWithConstraints(M.fillMaxSize(), Alignment.Center) {
        val unit = if (full) minOf(maxWidth / 628, maxHeight / 244) else minOf(maxWidth / 660, maxHeight / 260)
        Box(M.requiredSize(unit * 660, unit * 260)) {
            Canvas(M.fillMaxSize()) {
                scale(size.width / 660, Offset.Zero) {
                    val colors =
                        if (light) listOf(0xffa3a8b4, 0xff717a8b, 0xff404959)
                        else listOf(0xff424957, 0xff8992a3, 0xffd5dce7)
                    bands.forEachIndexed { i, dots ->
                        drawPoints(dots, PointMode.Points, Color(colors[i]), 3.1f, StrokeCap.Round)
                    }
                    for ((lon, lat) in
                        listOf(-74f to 40.7f, -.1f to 51.5f, 72.9f to 19.1f, 139.7f to 35.7f)) {
                        val c = Offset(361 + lon * 1.52f, 136 - lat * 1.46f)
                        drawCircle(Color(if (light) 0xffefece7 else 0xff191b21), 6f, c)
                        drawCircle(accent, 6f, c, style = Stroke(1f))
                        drawCircle(accent, 2.7f, c)
                    }
                }
            }

        }
    }
}

@Composable
private fun Dial(
    now: ZonedDateTime,
    time: String,
    period: String,
    accent: Color,
    analog: Boolean,
    seconds: Boolean,
    motion: Boolean,
    full: Boolean,
) {
    val ctx = LocalContext.current
    val glyphs = remember {
        ctx.assets.open("glyphs").bufferedReader().useLines { lines ->
            lines.associate {
                val (key, width, path) = it.split(' ', limit = 3)
                key to
                    (width.toFloat() to
                        androidx.core.graphics.PathParser.createPathFromPathData(path)
                            .asComposePath()
                            .apply { fillType = PathFillType.EvenOdd })
            }
        }
    }
    val paint = remember {
        android.graphics.Paint(1).apply {
            typeface = ctx.resources.getFont(R.font.barlow)
            textAlign = android.graphics.Paint.Align.CENTER
            textSize = 136f
        }
    }
    val ink = if (analog) Color.White else C.text
    val day = now.format(DateTimeFormatter.ofPattern("EEE")).uppercase()
    Canvas(M.fillMaxSize()) {
        val sx = size.width / 660
        val sy = size.height / 300
        val ratio = min(sx, sy)
        translate(center.x, center.y) {
            scale(if (full) sx else ratio, if (full) sy else ratio, Offset.Zero) {
                if (analog || seconds)
                    repeat(60) { k ->
                        val a = k * PI / 30
                        val dx = sin(a).toFloat()
                        val dy = -cos(a).toFloat()
                        val direction = if (analog) Offset(dx, dy) else Offset(dx * 319, dy * 138)
                        val edge =
                            if (analog) min(321 / abs(dx), 141 / abs(dy))
                            else 1 / max(abs(dx), abs(dy))
                        val end = direction * edge
                        val hour = k % 5 == 0
                        val len = if (analog && hour && k % 15 != 0) 55f else 19f
                        val color =
                            if (analog) Color(if (hour) 0xff818181 else 0xff505050)
                            else if (k < now.second) accent else ink.copy(.32f)
                        drawLine(
                            color,
                            end,
                            end - direction * (len / direction.getDistance()),
                            if (!analog) 2.65f else if (hour) 3.6f else 1.8f,
                            StrokeCap.Round,
                        )
                    }
                fun label(value: String, x: Float, y: Float, h: Float, color: Color) {
                    val chars =
                        if (value.firstOrNull()?.isDigit() == true) value.map { it.toString() }
                        else listOf(value)
                    fun width(s: String) =
                        glyphs[s]?.first
                            ?: when (s) {
                                "0" -> 61f
                                "4" -> 62f
                                "7" -> 53f
                                else -> 72f * s.length
                            }
                    val total = chars.sumOf { width(it).toDouble() + 14 }.toFloat() - 14
                    translate(x - total * h / 200, y) {
                        scale(h / 100, Offset.Zero) {
                            var left = 0f
                            chars.forEach { s ->
                                val path = glyphs[s]?.second
                                if (path != null) translate(left, 0f) { drawPath(path, color) }
                                else {
                                    paint.color = color.toArgb()
                                    drawContext.canvas.nativeCanvas.drawText(
                                        s,
                                        left + width(s) / 2,
                                        99f,
                                        paint,
                                    )
                                }
                                left += width(s) + 14
                            }
                        }
                    }
                }
                if (analog) {
                    label("12", 0f, -100f, 33f, ink)
                    label("3", 266f, -19f, 33f, ink)
                    label("9", -269f, -19f, 33f, ink)
                    label("6", 0f, 61f, 33f, ink)
                    label(day, 165f, -13f, 22f, accent)
                    label(now.dayOfMonth.toString(), 217f, -12f, 21f, ink)
                    fun hand(angle: Float, length: Float) =
                        rotate(angle, Offset.Zero) {
                            drawLine(ink, Offset.Zero, Offset(0f, -length), 1.8f)
                            drawLine(
                                ink,
                                Offset(0f, -22f),
                                Offset(0f, -length),
                                9f,
                                StrokeCap.Round,
                            )
                        }
                    hand(now.hour * 30 + now.minute * .5f, 75f)
                    hand(now.minute * 6f, 134f)
                    drawCircle(ink, 7.5f, Offset.Zero)
                }
            }
        }
    }
    if (!analog) ClockArtwork("Seconds Ring", now, time, period, accent)
    if (analog && seconds) {
        val sweep = remember { Animatable(0f) }
        LaunchedEffect(motion) {
            if (motion)
                while (isActive) {
                    val ms = System.currentTimeMillis() % 60000
                    sweep.snapTo(ms * .006f)
                    sweep.animateTo(360f, tween(60000 - ms.toInt(), easing = LinearEasing))
                }
        }
        BoxWithConstraints(M.fillMaxSize(), Alignment.Center) {
            val u = minOf(maxWidth / 660, maxHeight / 300)
            Canvas(
                M.size(u * 12, u * 300).graphicsLayer {
                    rotationZ = if (motion) sweep.value else now.second * 6f
                }
            ) {
                drawLine(
                    accent,
                    Offset(center.x, 0f),
                    Offset(center.x, size.height * .6f),
                    size.width * .19f,
                )
                drawCircle(Color.White, size.width * .4f)
                drawCircle(accent, size.width * .4f, style = Stroke(size.width * .2f))
            }
        }
    }
}
