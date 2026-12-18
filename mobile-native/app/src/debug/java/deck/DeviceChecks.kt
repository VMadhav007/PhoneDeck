package deck

import android.app.*
import android.content.Intent
import android.graphics.*
import android.os.*
import android.view.*
import androidx.datastore.preferences.core.*
import java.io.File
import kotlinx.coroutines.*

/** Debug-only. All synthetic input stays within this instrumentation's own QA activity. */
class DeviceChecks : Instrumentation() {
    lateinit var args: Bundle
    lateinit var screen: Activity

    override fun onCreate(arguments: Bundle) {
        args = arguments
        start()
    }

    override fun onStart() {
        val report = Bundle()
        try {
            runBlocking {
                val usb = Bridge()
                check(usb.get("/connection").rows("shortcuts").isNotEmpty())
                report.putString("USB", "OK")
                val host = args.getString("host")!!
                val key = args.getString("key")!!
                val wifi = Bridge.wifi(host, key)
                check(wifi.get("/connection").rows("shortcuts").isNotEmpty())
                check(
                    runCatching { wifi.copy(key = "0".repeat(32)).get("/connection") }
                        .exceptionOrNull() is BridgeError
                )
                report.putString("WiFi", "OK including rejected key")
                check(wifi.get("/media").s("source") == "Test player")
                targetContext.store.edit { p ->
                    p.clear()
                    p[stringPreferencesKey("host")] = host
                    p[stringPreferencesKey("key")] = key
                    val clip = File(targetContext.filesDir, "art/vtest_clip.mp4")
                    if (clip.exists()) {
                        p[stringPreferencesKey("mediaItems")] = clip.name
                        p[stringPreferencesKey("media")] = clip.name
                    }
                }
            }
            screen =
                startActivitySync(
                    Intent(targetContext, MainActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            sleep(2200)
            capture("dock")
            swipe(760, 635, 760, 713)
            capture("hide")
            swipe(760, 706, 760, 550)
            capture("show")
            swipe(1280, 300, 240, 300)
            capture("music")
            tap(520, 510)
            tap(358, 510)
            tap(715, 510)
            swipe(465, 360, 945, 360)
            swipe(975, 510, 1210, 510)
            tap(1210, 136)
            capture("lyrics")
            runOnMainSync { (screen as MainActivity).onBackPressedDispatcher.onBackPressed() }
            sleep(500)
            swipe(720, 480, 720, 90)
            capture("vinyl")
            swipe(1030, 210, 1080, 375)
            tap(640, 645)
            capture("clock")
            repeat(faces.size - 1) {
                swipe(710, 448, 710, 64)
                capture("face$it")
            }
            tap(1050, 535)
            capture("full")
            tap(750, 300)
            tap(802, 644)
            capture("media")
            tap(1220, 490)
            capture("video")
            tap(750, 300)
            tap(963, 645)
            capture("monitor")
            tap(1125, 645)
            capture("metrics")
            tap(1390, 360)
            capture("processes")
            tap(1390, 460)
            capture("pad")
            tap(1242, 645)
            capture("menu")
            runOnMainSync { screen.recreate() }
            sleep(1200)
            report.putString("gestures", "completed; inspect captures")
        } catch (e: Throwable) {
            report.putString("failure", e.stackTraceToString().take(1200))
        }
        finish(if (report.containsKey("failure")) 0 else -1, report)
    }

    fun sleep(ms: Long) = SystemClock.sleep(ms)

    fun capture(name: String) {
        val v = screen.window.decorView
        val image = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
        val latch = java.util.concurrent.CountDownLatch(1)
        PixelCopy.request(
            screen.window,
            image,
            { latch.countDown() },
            Handler(Looper.getMainLooper()),
        )
        latch.await(3, java.util.concurrent.TimeUnit.SECONDS)
        File(targetContext.cacheDir, "$name.jpg").outputStream().use {
            image.compress(Bitmap.CompressFormat.JPEG, 85, it)
        }
        image.recycle()
    }

    fun tap(x: Int, y: Int) = swipe(x, y, x, y, 1)

    fun swipe(x: Int, y: Int, u: Int, v: Int, n: Int = 15) {
        val t = SystemClock.uptimeMillis()
        for (i in 0..n) {
            runOnMainSync {
                val e =
                    MotionEvent.obtain(
                        t,
                        SystemClock.uptimeMillis(),
                        when (i) {
                            0 -> 0
                            n -> 1
                            else -> 2
                        },
                        x + (u - x) * i.toFloat() / n,
                        y + (v - y) * i.toFloat() / n,
                        0,
                    )
                e.source = InputDevice.SOURCE_TOUCHSCREEN
                screen.dispatchTouchEvent(e)
                e.recycle()
            }
            sleep(20)
        }
        sleep(850)
    }
}
