@file:OptIn(
    androidx.compose.foundation.ExperimentalFoundationApi::class,
    androidx.compose.foundation.layout.ExperimentalLayoutApi::class,
)

package deck

import android.app.*
import android.content.*
import android.os.Build
import android.os.SystemClock
import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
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
import java.time.*
import java.time.format.DateTimeFormatter
import kotlin.math.*
import kotlinx.coroutines.*

class Notice : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val manager = ctx.getSystemService(NotificationManager::class.java)
        val channel =
            NotificationChannel(
                "clock",
                "Clock alarms and timers",
                NotificationManager.IMPORTANCE_HIGH,
            )
        channel.vibrationPattern = longArrayOf(0, 250, 150, 250)
        manager.createNotificationChannel(channel)
        if (manager.areNotificationsEnabled()) {
            val open =
                PendingIntent.getActivity(
                    ctx,
                    0,
                    Intent(ctx, MainActivity::class.java),
                    PendingIntent.FLAG_IMMUTABLE,
                )
            val notification =
                Notification.Builder(ctx, "clock")
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle(intent.getStringExtra("title"))
                    .setContentText(intent.getStringExtra("message"))
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    .build()
            manager.notify(intent.getIntExtra("id", 1), notification)
        }
    }
}

fun notice(ctx: Context, id: Int, whenMs: Long = 0, title: String = "", message: String = "") {
    val manager = ctx.getSystemService(AlarmManager::class.java)
    val intent =
        Intent(ctx, Notice::class.java)
            .putExtra("title", title)
            .putExtra("message", message)
            .putExtra("id", id)
    val pending =
        PendingIntent.getBroadcast(
            ctx,
            id,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    manager.cancel(pending)
    ctx.getSystemService(NotificationManager::class.java).cancel(id)
    if (whenMs == 0L) return
    if (id == 1 && (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms())) {
        val open =
            PendingIntent.getActivity(
                ctx,
                0,
                Intent(ctx, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE,
            )
        manager.setAlarmClock(AlarmManager.AlarmClockInfo(whenMs, open), pending)
    } else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, whenMs, pending)
}

fun nextAlarm(hour: Int, minute: Int, now: ZonedDateTime): Long {
    require(hour in 0..23 && minute in 0..59)
    val target = now.withHour(hour).withMinute(minute).withSecond(0).withNano(0)
    return (if (target <= now) target.plusDays(1) else target).toInstant().toEpochMilli()
}

val phases = listOf("Focus", "Short break", "Long break")
val durations = listOf(25, 5, 15, 4)

fun Map<String, String>.number(k: String) = get(k)?.toLongOrNull() ?: 0L

fun Map<String, String>.setting(i: Int) = get("duration$i")?.toIntOrNull() ?: durations[i]

fun Map<String, String>.duration(i: Int) = setting(i) * 60000L

fun nextPhase(phase: Int, count: Int, interval: Int, finished: Boolean): Pair<Int, Int> {
    val total = count + if (phase == 0 && finished) 1 else 0
    return (if (phase != 0) 0 else if (finished && total % interval == 0) 2 else 1) to total
}

fun Deck.advance(p: Map<String, String>, finished: Boolean) {
    val phase = p.number("phase").toInt()
    val (next, total) = nextPhase(phase, p.number("count").toInt(), p.setting(3), finished)
    save("phase" to next, "count" to total, "remaining" to p.duration(next), "deadline" to 0)
}

@Composable
fun Alerts(active: Boolean) {
    val vm = VM.current
    val ctx = LocalContext.current
    val p = Pref.current
    val alarm = p.number("alarm")
    val deadline = p.number("deadline")
    var due by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    LaunchedEffect(active, alarm) {
        due = false
        if (active && alarm > 0) {
            delay((alarm - System.currentTimeMillis()).coerceAtLeast(0))
            due = true
        }
    }
    LaunchedEffect(active, deadline) {
        if (active && deadline > 0) {
            delay((deadline - System.currentTimeMillis()).coerceAtLeast(0))
            vm.advance(p, true)
            message = phases[p.number("phase").toInt()] + " complete."
        }
    }
    if (due || message != "") {
        fun dismiss() {
            if (due) {
                notice(ctx, 1)
                vm.save("alarm" to 0)
                due = false
            } else message = ""
        }
        Sheet(if (due) "Alarm" else "Pomodoro", ::dismiss) {
            Txt(
                if (due) p["message"].orEmpty().ifBlank { "Your alarm is due." } else message,
                18,
                lines = 4,
            )
            Key("Dismiss", "check", click = ::dismiss)
        }
    }
}

@Composable
fun Clock(full: Boolean, dockVisible: Boolean, expand: (Boolean) -> Unit) {
    val vm = VM.current
    val ctx = LocalContext.current
    val p = Pref.current
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var settings by rememberSaveable { mutableStateOf(false) }
    val titles = listOf("Time", "Stopwatch", "Alarm", "Pomodoro")
    val permission =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    fun request() {
        if (
            Build.VERSION.SDK_INT >= 33 &&
                !ctx.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
        )
            permission.launch("android.permission.POST_NOTIFICATIONS")
    }
    BackHandler(settings) { settings = false }
    Column(
        M.widthIn(max = 1000.dp).fillMaxSize().padding(
            bottom = when {
                full -> 0.dp
                dockVisible -> 40.dp
                else -> 18.dp
            }
        ),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            M.weight(1f)
                .fillMaxWidth()
                .then(if (full && tab != 0) M.clickable { expand(false) } else M),
            Alignment.Center,
        ) {
            if (settings) {
                Column(
                    M.widthIn(max = 570.dp)
                        .fillMaxWidth()
                        .imePadding()
                        .verticalScroll(rememberScrollState())
                        .padding(12.dp),
                    Arrangement.spacedBy(8.dp),
                ) {
                    when (tab) {
                        0 -> FaceSettings()
                        1 -> {
                            Toggle("Show hundredths", "hundredths", true)
                            Toggle("Show cumulative lap times", "totals", false)
                        }
                        2 ->
                            AlarmSettings {
                                request()
                                settings = false
                            }
                        3 -> PomodoroSettings { settings = false }
                    }
                    if (
                        tab >= 2 &&
                            !ctx.getSystemService(NotificationManager::class.java)
                                .areNotificationsEnabled()
                    )
                        Txt("Allow notifications for background reminders.", 13, C.red)
                }
            } else
                when (tab) {
                    0 -> Box(M.fillMaxSize().padding(top = when {
                        full -> 0.dp
                        dockVisible -> 52.dp
                        else -> 46.dp
                    })) { Faces(full) { expand(false) } }
                    1 -> Stopwatch(full)
                    2 -> {
                        val alarm = p.number("alarm")
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            val format = if (p["military"] == "true") "HH:mm" else "h:mm a"
                            Txt(
                                if (alarm > 0)
                                    Instant.ofEpochMilli(alarm)
                                        .atZone(ZoneId.systemDefault())
                                        .format(DateTimeFormatter.ofPattern(format))
                                else "No alarm",
                                44,
                                C.red,
                                pixel,
                            )
                            if (alarm > 0) Txt(p["message"].orEmpty())
                            if (!full)
                                Key(if (alarm > 0) "Cancel alarm" else "Set alarm", "bell") {
                                    if (alarm > 0) {
                                        notice(ctx, 1)
                                        vm.save("alarm" to 0)
                                    } else settings = true
                                }
                        }
                    }
                    3 -> Pomodoro(full, ::request)
                }
        }
        if (!full)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                titles.forEachIndexed { i, title ->
                    Key(
                        title,
                        listOf("clock", "stopwatch", "bell", "hourglass")[i],
                        i == tab,
                        m = M.size(48.dp),
                        only = true, iconSize = 24,
                    ) {
                        settings = false
                        tab = i
                    }
                }
                Spacer(M.width(6.dp))
                Key(titles[tab] + " settings", "sliders", settings, m = M.size(48.dp), only = true, iconSize = 24) {
                    settings = !settings
                }
                Key("Fullscreen", "maximize", m = M.size(48.dp), only = true, iconSize = 24) {
                    settings = false
                    expand(true)
                }
            }
    }
}

@Composable
fun AlarmSettings(done: () -> Unit) {
    val p = Pref.current
    val vm = VM.current
    val ctx = LocalContext.current
    val alarm = p.number("alarm")
    val time = Instant.ofEpochMilli(alarm).atZone(ZoneId.systemDefault())
    var hour by remember { mutableStateOf(if (alarm > 0) two(time.hour) else "") }
    var min by remember { mutableStateOf(if (alarm > 0) two(time.minute) else "") }
    var msg by remember { mutableStateOf(p["message"].orEmpty()) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(M.weight(1f)) {
            Field("Hour (00–23)", hour) { hour = it.filter(Char::isDigit).take(2) }
        }
        Column(M.weight(1f)) {
            Field("Minute (00–59)", min) { min = it.filter(Char::isDigit).take(2) }
        }
    }
    Field("Message (optional)", msg) { msg = it.take(160) }
    Key(
        if (alarm > 0) "Update alarm" else "Set alarm",
        "bell",
        true,
        hour.toIntOrNull() in 0..23 && min.toIntOrNull() in 0..59,
    ) {
        val at = nextAlarm(hour.toInt(), min.toInt(), ZonedDateTime.now())
        notice(ctx, 1, at, "Alarm", msg.ifBlank { "Your alarm is due." })
        vm.save("alarm" to at, "message" to msg)
        done()
    }
}

class Watch {
    var started by mutableLongStateOf(0)
    var saved by mutableLongStateOf(0)
    val laps = mutableStateListOf<Long>()

    fun read() = saved + if (started > 0) SystemClock.elapsedRealtime() - started else 0L
}

@Composable
fun Stopwatch(full: Boolean) {
    val watch = VM.current.watch
    val running = watch.started > 0
    val fine = Pref.current["hundredths"] != "false"
    val totals = Pref.current["totals"] == "true"
    val active = Active.current
    val value by
        produceState(watch.read(), watch.started, watch.saved, active, fine) {
            value = watch.read()
            while (active && running) {
                delay(if (fine) 50L else 200L)
                value = watch.read()
            }
        }
    fun format(ms: Long) =
        two((ms / 3600000).toInt()) +
            ":" +
            elapsed(ms % 3600000) +
            if (fine) "." + two((ms / 10 % 100).toInt()) else ""
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Txt(format(value), 44, C.red, pixel)
        if (!full) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Key(
                    if (running) "Pause" else if (value > 0) "Resume" else "Start",
                    if (running) "pause" else "play",
                    true,
                ) {
                    if (running) {
                        watch.saved = watch.read()
                        watch.started = 0
                    } else watch.started = SystemClock.elapsedRealtime()
                }
                Key("Lap", enabled = running) { watch.laps.add(watch.read()) }
                Key("Reset", enabled = running || value > 0) {
                    watch.started = 0
                    watch.saved = 0
                    watch.laps.clear()
                }
            }
            LazyColumn(M.heightIn(max = 96.dp)) {
                items(watch.laps.size) { j ->
                    val i = watch.laps.lastIndex - j
                    Txt(
                        "Lap ${i+1}    " +
                            format(watch.laps[i] - if (totals || i == 0) 0 else watch.laps[i - 1]),
                        15,
                        C.muted,
                        mono,
                    )
                }
            }
        }
    }
}

@Composable
fun PomodoroSettings(done: () -> Unit) {
    val p = Pref.current
    val vm = VM.current
    val fields = remember { List(4) { mutableStateOf(p.setting(it).toString()) } }
    val locked =
        p.number("deadline") > 0 ||
            p.number("remaining") in 1 until p.duration(p.number("phase").toInt())
    val valid =
        fields.indices.all { fields[it].value.toIntOrNull() in 1..listOf(180, 60, 60, 12)[it] }
    repeat(2) { row ->
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(2) { col ->
                val i = row * 2 + col
                Column(M.weight(1f)) {
                    Field(
                        listOf(
                            "Focus (min)",
                            "Short break (min)",
                            "Long break (min)",
                            "Sessions per long break",
                        )[i],
                        fields[i].value,
                    ) {
                        fields[i].value = it.filter(Char::isDigit).take(3)
                    }
                }
            }
        }
    }
    if (locked) Txt("Reset the timer before editing.", 13, C.red)
    Key("Apply", "check", true, valid && !locked) {
        vm.save(
            *fields.mapIndexed { i, f -> "duration$i" to f.value }.toTypedArray(),
            "remaining" to fields[p.number("phase").toInt()].value.toLong() * 60000L,
        )
        done()
    }
}

@Composable
fun Pomodoro(full: Boolean, request: () -> Unit) {
    val p = Pref.current
    val vm = VM.current
    val ctx = LocalContext.current
    val phase = p.number("phase").toInt()
    val deadline = p.number("deadline")
    val duration = p.duration(phase)
    val saved = p.number("remaining").takeIf { it > 0 } ?: duration
    val active = Active.current
    val time by
        produceState(System.currentTimeMillis(), active, deadline) {
            while (active && deadline > 0) {
                value = System.currentTimeMillis()
                delay(500)
            }
        }
    val remaining = if (deadline > 0) (deadline - time).coerceAtLeast(0) else saved
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Txt(phases[phase] + " · " + p.number("count") + " sessions completed", 16)
        Txt(elapsed(remaining + 999), 48, C.red, pixel)
        Spacer(
            M.width(290.dp * (remaining.toFloat() / duration).coerceIn(0f, 1f))
                .height(3.dp)
                .background(C.red)
        )
        if (!full)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Key(
                    if (deadline > 0) "Pause" else if (saved < duration) "Resume" else "Start",
                    if (deadline > 0) "pause" else "play",
                    true,
                ) {
                    if (deadline > 0) {
                        notice(ctx, 2)
                        vm.save(
                            "deadline" to 0,
                            "remaining" to (deadline - System.currentTimeMillis()).coerceAtLeast(1),
                        )
                    } else {
                        request()
                        val at = System.currentTimeMillis() + saved
                        val next =
                            nextPhase(phase, p.number("count").toInt(), p.setting(3), true).first
                        notice(ctx, 2, at, phases[phase] + " complete", phases[next] + " is ready.")
                        vm.save("deadline" to at)
                    }
                }
                Key("Skip", "skip-forward") {
                    notice(ctx, 2)
                    vm.advance(p, false)
                }
                Key("Reset") {
                    notice(ctx, 2)
                    vm.save("phase" to 0, "count" to 0, "deadline" to 0, "remaining" to 0)
                }
            }
    }
}
