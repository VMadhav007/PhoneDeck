package deck

import android.graphics.*
import androidx.core.graphics.ColorUtils
import kotlin.math.*

// Kyomei's edge-light model, sampled at half resolution and 10 Hz on the phone.
internal class VerseGlow {
    private val w = 112
    private val h = 72
    private val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    private val destination = RectF()
    private val filter = Paint(Paint.FILTER_BITMAP_FLAG)
    private val pixels = IntArray(w*h)
    private val grid = FloatArray(w*h*9)
    private val colors = FloatArray(256*3)
    private val falloff = FloatArray(1025) { exp(-it/64f) }
    private var last = -1L
    private var first = 0
    private var second = 0

    init {
        for (i in pixels.indices) {
            val x = 2f*(i%w)/(w-1)-1
            val y = 2f*(i/w)/(h-1)-1
            val dx = 1-abs(x)
            val dy = 1-abs(y)
            val d = dx*dy/sqrt(sqrt(dx.pow(4)+dy.pow(4)+1e-12f))
            val j = i*9
            grid[j] = d
            grid[j+1] = atan2(y,x)
            grid[j+2] = exp(-34*d)
            grid[j+3] = sin(x*6+y*3)
            grid[j+4] = cos(x*6+y*3)
            grid[j+5] = sin(y*8-x*4)
            grid[j+6] = cos(y*8-x*4)
            grid[j+7] = cos(x*7-y*5)
            grid[j+8] = -sin(x*7-y*5)
        }
    }

    private fun light(angle: Float, color: Int, focus: Float) {
        for (i in 0..255) {
            val weight = exp((cos(i*.024543693f-angle)-1)*focus)
            colors[i*3] += Color.red(color)*weight
            colors[i*3+1] += Color.green(color)*weight
            colors[i*3+2] += Color.blue(color)*weight
        }
    }

    fun draw(c: Canvas, width: Float, height: Float, ms: Long, a: Int, b: Int, space: Boolean) {
        val frame = ms / 100
        if (frame != last || a != first || b != second) {
            first = a
            second = b
            last = frame
            val t = frame*.1f
            val phase = t*.455f-1.25f+.08f*sin(t*.85f)
            colors.fill(0f)
            light(phase, if (space) 0xf459ff else a, 5.9f)
            light(phase+2.18f+.22f*sin(t*.6f), if (space) ColorUtils.blendARGB(0xffc4caff.toInt(),a,.12f) else b,6.8f)
            light(phase+3.59f+.25f*cos(t*.48f), if (space) 0xffe7db else ColorUtils.blendARGB(a,b,.5f),7.5f)
            val ca = cos(.87f*t)
            val sa = sin(.87f*t)
            val cb = cos(-1.15f*t)
            val sb = sin(-1.15f*t)
            val cc = cos(1.3f*t)
            val sc = sin(1.3f*t)
            for (i in pixels.indices) {
                val j = i*9
                val d = grid[j]
                val wave = grid[j+3]*ca+grid[j+4]*sa+.55f*(grid[j+5]*cb+grid[j+6]*sb)
                val angle = grid[j+1]+d*(.38f*wave+.21f)
                val k = ((angle*40.743665f+256.5f).toInt() and 255)*3
                val q = d/(.295f+.091f*wave)
                val bloom = (.47f+.08f*(grid[j+7]*cc+grid[j+8]*sc))*falloff[min(1024,(q*q*64).toInt())]
                val power = bloom+(.34f+.11f*wave)*grid[j+2]
                pixels[i] = Color.rgb(min(255,(colors[k]*power+1.5f).toInt()),
                    min(255,(colors[k+1]*power+1.5f).toInt()), min(255,(colors[k+2]*power+3.5f).toInt()))
            }
            bitmap.setPixels(pixels,0,w,0,0,w,h)
        }
        destination.set(0f,0f,width,height)
        c.drawBitmap(bitmap,null,destination,filter)
    }
}
