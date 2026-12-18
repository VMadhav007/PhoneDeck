package deck

import android.content.res.Resources
import android.graphics.*
import androidx.core.graphics.ColorUtils
import androidx.core.graphics.withSave
import kotlin.math.*

private fun smooth(v: Float): Float = v.coerceIn(0f,1f).let { it*it*(3-2*it) }
private val connectors = setOf("a","an","and","of","to","the","in","on","at","from","for","with","by","as","or")
private val latin = Regex("[A-Za-z0-9()'-]{1,11}")
private val starX = floatArrayOf(.45f,.36f,.61f,.49f,.73f,.83f,.65f,.48f,.34f,.24f,.29f,.14f,.15f,.23f,.21f,.43f,.62f,.88f,.74f,.78f)
private val starY = floatArrayOf(.46f,.68f,.52f,.30f,.36f,.64f,.69f,.58f,.35f,.52f,.70f,.67f,.47f,.29f,.71f,.72f,.26f,.45f,.71f,.25f)
private val links = intArrayOf(-1,-1,-1,0,2,2,2,1,0,1,7,9,8,8,11,7,3,4,5,16)

internal class VersePainter(private val res: Resources, private val mode: VerseMode) {
    private val ink = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val bounds = Rect()
    private val rect = RectF()
    private val path = Path()
    private val heavy by lazy { res.getFont(R.font.prompt) }
    private val newYork by lazy {
        // A locally licensed font may override the bundled serif.
        runCatching { Typeface.createFromAsset(res.assets, "newyork.otf") }.getOrElse { serif }
    }
    private val serif by lazy { res.getFont(R.font.gloock) }
    private val italic by lazy { Typeface.create(Typeface.SERIF, Typeface.ITALIC) }
    private val hegarty by lazy { res.getFont(R.font.bbhhegarty) }
    private val lights by lazy { VerseGlow() }
    private val nebula by lazy { BitmapFactory.decodeResource(res,R.drawable.nebula) }
    private var w = 0f
    private var h = 0f
    private var t = 0f
    private var now = 0L
    private var motion = true
    private lateinit var words: List<Beat>
    private var current = -1
    private var accent = 0
    private var secondary = 0
    private var cachedIndex = -1
    private var phrase = ""
    private var prefix = ""
    private var fit = ""
    private var twoRows = false
    private var cachedWords: List<Beat>? = null

    private fun brush(rgb: Int, opacity: Float = 1f, stroke: Float = 0f): Paint = ink.apply {
        color = rgb or Color.BLACK
        alpha = (opacity.coerceIn(0f,1f)*255).toInt()
        style = if (stroke > 0) Paint.Style.STROKE else Paint.Style.FILL
        strokeWidth = stroke
        strokeJoin = Paint.Join.ROUND
    }

    private fun measure(s: String, face: Typeface): Float {
        ink.typeface = face
        ink.isFakeBoldText = mode == VerseMode.Space
        ink.letterSpacing = when (mode) {
            VerseMode.Space -> if (s.any { it.isWhitespace() }) .012f else -.025f
            VerseMode.Pop -> .004f
            else -> 0f
        }
        ink.textSize = 100f
        ink.getTextBounds(s,0,s.length,bounds)
        return max(1f,ink.measureText(s))
    }

    // Draw at a common base size to reuse Android's glyph cache through zoom transitions.
    private fun Canvas.word(s: String, x: Float, y: Float, size: Float, limit: Float,
                            face: Typeface, rgb: Int, opacity: Float = 1f, outline: Boolean = false) {
        if (s.isEmpty() || opacity <= .002f) return
        val width = measure(s,face)
        val k = min(size/100,limit/width)
        withSave {
            translate(x,y)
            scale(k,k)
            drawText(s,-width/2,-bounds.exactCenterY(),brush(rgb,opacity,if(outline) 2.74f else 0f))
        }
    }

    fun draw(c: Canvas, width: Float, height: Float, timeline: VerseTimeline, position: Long,
             a: Int, b: Int, animate: Boolean) {
        w = width
        h = height
        motion = animate
        now = position
        t = if (motion) now/1000f else 0f
        accent = a
        secondary = b
        words = timeline.beats
        current = timeline.index(now)
        when (mode) {
            VerseMode.Pop -> c.drawColor(0xff100ee8.toInt())
            VerseMode.Orbit -> c.orbitBackground()
            VerseMode.Cover, VerseMode.Poster -> c.drawColor(ColorUtils.blendARGB(a, Color.BLACK,.76f))
            else -> lights.draw(c,w,h,if(motion) now else 0L,a,b,mode == VerseMode.Space)
        }
        if (mode == VerseMode.Aura) return c.aura(timeline)
        if (mode == VerseMode.Space) return c.space()
        if (current < 0 || mode == VerseMode.Cover) return
        if (mode == VerseMode.Constellation) return c.field(current)
        val beat = words[current]
        if (now >= beat.lineEnd) return
        when (mode) {
            VerseMode.Pop -> c.pop(beat)
            VerseMode.Orbit -> c.orbit(beat)
            VerseMode.Poster -> c.poster(beat)
            else -> Unit
        }
    }

    private val sparkle by lazy {
        Path().apply {
            for (i in 0 until 40) {
                val a = i * PI / 20
                val x = cos(a).pow(5).toFloat()
                val y = sin(a).pow(5).toFloat()
                if (i == 0) moveTo(x,y) else lineTo(x,y)
            }
            close()
        }
    }
    private val halo by lazy { RadialGradient(0f,0f,1f,0xfffffaf4.toInt(),0x00fffaf4,Shader.TileMode.CLAMP) }

    private fun Canvas.spark(x: Float, y: Float, radius: Float, alpha: Float, degrees: Float) {
        withSave {
            translate(x,y)
            rotate(degrees)
            scale(radius,radius)
            drawCircle(0f,0f,.2f,brush(0xfffaf4,alpha*1.4f))
            scale(2.6f,2.6f)
            drawPath(sparkle,brush(0xfffaf4,alpha))
            rotate(45f)
            scale(1.2f/2.6f,1.2f/2.6f)
            drawPath(sparkle,brush(0xfffaf4,alpha*.55f))
        }
    }

    private fun Canvas.field(index: Int, fade: Float = 1f, previous: Boolean = false) {
        val start = index - words[index].star
        val unit = min(w/1000,h/540)
        val entry = if (!motion || previous || start == 0) 1f else smooth((now-words[start].at)/180f)
        if (entry < 1) field(start-1,1-entry,true)
        val alpha = fade*entry
        val white = 0xfffaf4
        for (i in start..index) {
            val beat = words[i]
            val j = i-start
            val x = w*starX[j]
            val y = h*starY[j]
            val phase = if (!motion || previous) 1f else ((now-beat.at)/180f).coerceIn(0f,1f)
            val travel = smooth((phase-.1f)/.82f)
            for (edge in 0..1) {
                val k = if (edge == 0) j-1 else links[j]
                if (k < 0) continue
                val sx = w*starX[k]
                val sy = h*starY[k]
                val ex = sx+(x-sx)*travel
                val ey = sy+(y-sy)*travel
                drawLine(sx,sy,ex,ey,brush(white,.84f*alpha,max(.8f,1.45f*unit)))
                if (edge == 0 && travel > 0 && travel < 1) {
                    for (n in 0..2) {
                        val p = travel - n*.12f
                        if (p <= 0) break
                        spark(sx+(x-sx)*p,sy+(y-sy)*p,unit*(4.8f-n),alpha*(1-n*.29f),phase*360)
                    }
                }
            }
        }
        for (i in start..index) {
            val beat = words[i]
            val j = i-start
            val x = w*starX[j]
            val y = h*starY[j]
            val phase = if (!motion || previous) 1f else ((now-beat.at)/180f).coerceIn(0f,1f)
            val appear = smooth(phase*2.1f)
            val hold = if (i == index) 1f else if (motion && !previous) 1-smooth((now-words[i+1].at)*1.22f/180) else 0f
            val sustained = smooth((beat.end-beat.at-570)/720f)
            if (hold > 0 && phase > 0) {
                val radius = 31*unit
                val glow = hold*alpha
                val ring = radius*(.32f+.68f*smooth(phase*1.15f))
                drawCircle(x,y,ring,brush(white,glow*(.35f+.55f*appear),max(.85f,1.6f*unit)))
                val flare = (1-phase).pow(2)
                val reach = radius*(1.37f+2.25f*flare)
                val ray = brush(white,glow*(.54f+.4f*flare),max(.7f,unit))
                drawLine(x-reach,y,x+reach,y,ray)
                drawLine(x,y-reach,x,y+reach,ray)
                withSave {
                    translate(x,y)
                    scale(radius,radius)
                    brush(white,.5f*glow*appear).shader = halo
                    drawCircle(0f,0f,1f,ink)
                    ink.shader = null
                }
            }
            spark(x,y,unit*(3.8f+6.8f*hold),alpha*appear,(1-appear)*45)
            val size = (13+12*sustained+(25+43*sustained)*hold)*unit
            val limit = w*(.092f+.318f*hold)
            val width = measure(beat.text,newYork)
            val scale = min(size/100,limit/width)
            val half = width*scale/2
            val top = min(y+unit*(5+25*hold+14*(1-appear)),h-(ink.descent()-ink.ascent())*scale)
            withSave {
                translate(x.coerceIn(half,w-half),top)
                scale(scale,scale)
                if (hold > 0) ink.setShadowLayer(10f,0f,0f,ColorUtils.setAlphaComponent(white,(184*hold).toInt()))
                drawText(beat.text,-width/2,-ink.ascent(),brush(white,alpha*appear))
                ink.clearShadowLayer()
            }
        }
    }

    private fun Canvas.aura(timeline: VerseTimeline) {
        val i = timeline.index(now,true)
        if (i < 0) return
        val list = timeline.aura
        val gap = (list.getOrNull(i+1)?.at ?: (list[i].at+1000))-list[i].at
        val phase = if (!motion || gap < 140) 1f else ((now-list[i].at)/min(190f,gap*.42f)).coerceIn(0f,1f)
        val cursor = i-(1-phase).pow(4)
        val stretch = sin(phase*PI.toFloat())
        for (j in max(0,i-2)..min(i+1,list.lastIndex)) {
            val rel = j-cursor
            val dist = abs(rel)
            if (dist >= 1.2f) continue
            val focus = 1-min(1f,dist)
            val cue = list[j]
            val s = cue.text
            val fs = minOf(w*.19f,h*.24f,w/(s.length*.76f+.9f))
            val opacity = min(1f,(1.2f-dist)*5)*(.9f+focus*.1f)
            val scale = focus+(1-focus)*(if(rel < 0) .30f else .28f)
            val base = ColorUtils.blendARGB(secondary,if(cue.emphasis) 0xff7a1010.toInt() else accent,focus)
            val color = ColorUtils.blendARGB(base,0xffff6a1a.toInt(),if(j==i) max(0f,stretch*.85f) else 0f)
            val width = min(w-fs*.38f,measure(s,hegarty)*fs/100)
            withSave {
                translate(w/2,h*(.5f+rel*(if(rel<0) .172f else .156f)))
                scale(scale,scale*(1+.22f*stretch*focus))
                skew(-.249f*(-rel).coerceIn(0f,1f),0f)
                if (stretch > 0) word(s,0f,stretch*fs*.14f,fs,width,hegarty,color,opacity*stretch*.3f)
                if (cue.emphasis && focus>0) {
                    val half = width/2+fs*.19f
                    drawRoundRect(-half,-fs*.52f,half,fs*.52f,fs*.2f,fs*.2f,brush(0xf6b27c,opacity*focus))
                }
                if (j==i && motion && gap>=226 && latin.matches(s)) {
                    val baseline = -bounds.exactCenterY()
                    val k = width/measure(s,hegarty)
                    var x = -width/2
                    for (n in s.indices) {
                        val offset = n-(s.length-1)/2f
                        val advance = ink.measureText(s,n,n+1)
                        val arch = min(8f,offset*offset*.72f)+sin(cursor*PI.toFloat()+n*.8f)*stretch*1.4f
                        withSave {
                            translate(x+advance*k/2,arch*focus*fs/72)
                            rotate(offset*2.2f*focus)
                            scale(k,k)
                            drawText(s,n,n+1,-advance/2,baseline,brush(color,opacity))
                        }
                        x += advance*k
                    }
                } else word(s,0f,0f,fs,width,hegarty,color,opacity)
            }
        }
    }

    private fun Canvas.pop(beat: Beat) {
        val n = beat.until-beat.start
        val local = current-beat.start
        val duration = (if(current+1<beat.until) words[current+1].at else beat.lineEnd)-beat.at
        val slide = if (!motion || duration<100) 0f else
            (1-(now-beat.at)/(min(duration,180L)*.667f)).coerceIn(0f,1f).pow(2)
        val alpha = if (motion && current+1 == beat.until && duration >= 360)
            min(1f,(beat.lineEnd-now)/min(240f,duration/4f)) else 1f
        val lime = 0xc3ff30
        val pink = 0xff409c
        val cyan = 0x30edff
        fun jumbo(s: String, y: Float, width: Float, height: Float, color: Int, skew: Float, enter: Float = slide) {
            measure(s,heavy)
            val sx = min(width/bounds.width().coerceAtLeast(1),height*1.55f/bounds.height().coerceAtLeast(1))
            val sy = min(height/bounds.height().coerceAtLeast(1),sx*2.35f)
            withSave {
                translate(w/2,y)
                skew(-skew,0f)
                if (skew == .065f && bounds.width() > 4*bounds.height()) {
                    translate(-w*.23f*enter,0f)
                    scale(sx,sy)
                } else scale(sx*(1-.43f*enter),sy)
                drawText(s,-bounds.exactCenterX(),-bounds.exactCenterY(),brush(color,alpha))
            }
        }
        var first = current
        while (first > beat.start && words[first-1].at == beat.at) first--
        var start = beat.start+(first-beat.start)/6*6
        if (start > beat.start && words[start].at == words[start-1].at) {
            val shared = words[start].at
            while (start < current && words[start].at == shared) start++
        }
        val count = current-start+1
        if (beat.until-start == 2 && words[start].at != words[start+1].at) {
            jumbo(words[start].text,h*.25f,w*.81f,h*.415f,lime,.2f,if(count==1) slide else 0f)
            if (count==2) jumbo(beat.text,h*.75f,w*.81f,h*.415f,pink,.2f)
            return
        }
        if (cachedIndex != current || cachedWords !== words) {
            cachedIndex = current
            cachedWords = words
            var end = min(beat.until, max(current+1,beat.start+((start-beat.start)/6+1)*6))
            while (end < beat.until && words[end-1].at == words[end].at) end++
            val group = words.subList(start,end).joinToString(" ") { it.text }
            twoRows = end-start >= 3 && end == beat.until && (end-start <= 4 || group.length > 26) &&
                words[end-2].at != words[end-1].at
            fit = if (twoRows) words.subList(start,end-1).joinToString(" ") { it.text } else group
            prefix = words.subList(start,current).joinToString(" ") { it.text }
            phrase = if(prefix.isEmpty()) beat.text else "$prefix ${beat.text}"
        }
        if (n==1 || (beat.line%4==0 && n<=5 && (beat.start+1 until beat.until).all { words[it].at-words[it-1].at>=100 })) {
            if (current==beat.until-1 && beat.lineEnd-beat.at>=850) {
                val half = .39f+slide*.11f
                drawRect(w*(.5f-half),h*(.5f-half),w*(.5f+half),h*(.5f+half),brush(pink,alpha))
                jumbo(beat.text,h*.5f,w*.32f,h*.202f,lime,.08f,0f)
            } else jumbo(beat.text,h*.5f,w*.9f,h*.81f,when(local%4){1->cyan;2->pink;else->lime},.065f)
        } else if (twoRows && current == beat.until-1) {
            popRow(prefix,fit,0,h*(.419f+.081f*slide),cyan,alpha,0f)
            popRow(beat.text,beat.text,0,h*(.581f+.081f*slide),pink,alpha,slide)
        } else {
            val cut = phrase.length-beat.text.length
            popRow(phrase,fit,cut,h/2,if (cut==0) pink else lime,alpha,slide)
        }
    }

    // Size against the complete group so earlier letters keep their cap height on each beat.
    private fun Canvas.popRow(text: String, sample: String, cut: Int, y: Float, color: Int,
                              alpha: Float, slide: Float) {
        val row = h*.162f
        measure(sample,heavy)
        val baseline = -bounds.exactCenterY()
        val sy = min(row*.76f/max(1,bounds.height()),w*1.45f/max(1,bounds.width())) *
            (if (twoRows) 1.1f else 1f)
        val width = measure(text,heavy)
        val edge = ink.measureText(text,0,cut)
        val spread = 1-.51f*slide
        val occupied = edge+(width-edge)*spread
        // Kyomei measures at 128px, this painter uses a 100px glyph cache.
        val sx = min(row*.0128f,w*.93f/occupied)
        val seam = edge*sx
        withSave {
            translate(w/2-occupied*sx/2,y)
            skew(-.17f,0f)
            if (cut > 0) withSave {
                clipRect(-w,-h,seam,h)
                scale(sx,sy)
                drawText(text,0f,baseline,brush(0xff409c,alpha))
            }
            if (cut > 0) clipRect(seam,-h,w*2,h)
            translate(seam,0f)
            scale(sx*spread,sy)
            drawText(text,-edge,baseline,brush(color,alpha))
        }
    }

    private class Tile(val label: String, val small: Boolean, var x: Float, var y: Float,
                       var width: Float, var height: Float, var boxed: Boolean = false)
    private var tiles = emptyList<Tile>()
    private var planWidth = 0f
    private var planHeight = 0f
    private fun plan(start: Int, end: Int) {
        val n = end-start
        tiles = words.subList(start,end).map {
            val small = n>2 && it.text.lowercase() in connectors
            val s = if (small) it.text.lowercase() else it.text.uppercase()
            measure(s,if(small) italic else heavy)
            val k = if(small) .5376f else 1.28f
            Tile(s,small,0f,0f,max(1,bounds.width())*k,max(1,bounds.height())*k)
        }
        val hero = if(n<=3) 0 else tiles.indices.maxBy {
            if (tiles[it].small) -1 else 3*min(9,tiles[it].label.length)+(if(it in 1..n-2) 4 else 0)
        }
        planHeight = 0f
        planWidth = if(n in 2..3) 1000f else 0f
        for (row in listOf(0 until hero,hero..hero,hero+1 until n)) {
            if(row.isEmpty()) continue
            var x = 0f
            var i = row.first
            var high = 0f
            while(i<=row.last) {
                val stack = tiles[i].small && i<row.last && tiles[i+1].small
                var width = 0f
                for (j in i..(if(stack) i+1 else i)) {
                    val tile = tiles[j]
                    tile.x = x
                    tile.y = if(stack) (j-i)*49f else if(tile.small) 48f else 0f
                    tile.boxed = j+1==hero && !tile.small && row.first<row.last
                    width = max(width,tile.width)
                    high = max(high,tile.height+tile.y)
                }
                x += width+26
                i += if(stack) 2 else 1
            }
            val factor = min(1000/(x-26),when {
                row.last<hero -> 1.18f
                row.first>hero -> 1.65f
                n==1 -> 3.6f
                n<=3 -> 1.85f
                else -> 2.55f
            })
            for (j in row) tiles[j].apply {
                this.x *= factor
                y = planHeight+y*factor
                width *= factor
                height *= factor
            }
            planWidth = max(planWidth,(x-26)*factor)
            planHeight += high*factor+29
        }
        planHeight -= 29
    }

    private fun Canvas.poster(beat: Beat) {
        var start = beat.start
        var end: Int
        while(true) {
            end = min(beat.until,start+11)
            while(end<beat.until && words[end].at==words[end-1].at) end++
            if(current<end) break
            start = end
        }
        if(cachedIndex!=start || cachedWords !== words) {
            plan(start,end)
            cachedIndex = start
            cachedWords = words
        }
        val k = min(w*.76f/1000,h*.79f/planHeight)
        withSave {
            translate((w-planWidth*k)/2,(h-planHeight*k)/2)
            scale(k,k)
            translate(planHeight*.075f,0f)
            skew(-.15f,0f)
            val first = tiles.first()
            if(motion && tiles.size in 2..3 && first.width<892)
                drawRect(first.width+28,0f,1000f,first.height,brush(0xff81af,.82f))
            for (j in tiles.indices) {
                val tile = tiles[j]
                if(start+j>current) {
                    if(motion && tiles.size<=4 && (j>1 || tiles.size==4))
                        drawRect(tile.x,tile.y,tile.x+tile.width,tile.y+tile.height,brush(0xff81af,.82f))
                    break
                }
                if(tile.boxed) drawRect(tile.x-9,tile.y-5,tile.x+tile.width+9,tile.y+tile.height+5,brush(0xff81af))
                val gap = (words.getOrNull(current+1)?.at ?: beat.lineEnd)-beat.at
                val zoom = if (motion && start+j==current && gap>=180)
                    1+.045f*(1-(now-beat.at)/min(100f,gap/3f)).coerceIn(0f,1f).pow(2) else 1f
                measure(tile.label,if(tile.small) italic else heavy)
                val factor = zoom*tile.width/max(1,bounds.width())
                withSave {
                    translate(tile.x+tile.width/2,tile.y+tile.height/2)
                    scale(factor,factor)
                    drawText(tile.label,-bounds.exactCenterX(),-bounds.exactCenterY(),
                        brush(if(tile.boxed) 0x220f24 else 0xfff2ff,1f,
                            if(j==1 && tiles.size<=4 && !tile.small && !tile.boxed) 2.74f else 0f))
                }
            }
        }
    }

    private class Flight(val first: Int, val last: Int, val text: String, val end: Long)
    private var flights = emptyList<Flight>()
    private fun groupFlights() {
        val groups = ArrayList<Flight>()
        var i = 0
        while (i<words.size) {
            val a = words[i]
            var j = i
            var length = a.text.length
            while (j+1<a.until) {
                val next = words[j+1]
                length += next.text.length+1
                if(next.at!=words[j].at && (next.at-a.at >= (if(i==j) 220 else 310) ||
                    next.at-words[j].end>80 || j-i>=3 || next.end-next.at>=360 ||
                    length>18 || words[j].text.last() in ".!?。")) break
                j++
            }
            val end = if(j+1<a.until) words[j+1].at else a.lineEnd
            groups.add(Flight(i,j,words.subList(i,j+1).joinToString(" ") { it.text },end))
            i = j+1
        }
        flights = groups
        cachedWords = words
    }

    private fun Canvas.space() {
        if (cachedWords !== words) groupFlights()
        val found = flights.binarySearchBy(current) { it.first }
        val base = if(found<0) -found-2 else found
        val cue = flights.getOrNull(base)
        val onset = if(cue==null) 0 else words[cue.first].at
        val duration = max(1f,((cue?.end ?: 0)-onset).toFloat())
        val rapid = if(cue!=null && cue.last!=cue.first) 1f else ((340-duration)/160).coerceIn(0f,1f)
        val normal = min(duration,(duration*.56f).coerceIn(145f,280f))
        val compact = if(cue==null) 1f else minOf(duration*.32f,110f,max(1f,(cue.end-words[cue.last].at)*.62f))
        val flight = max(1f,normal+(compact-normal)*rapid)
        val elapsed = (now-onset).toFloat().coerceIn(0f,duration)
        val drift = .12f-.1f*rapid
        val phase = ((elapsed-duration+flight)/flight).coerceIn(0f,1f)
        val advance = if(!motion || cue==null) 0f else drift*elapsed/duration+(1-drift)*smooth(phase)
        val speed = if(!motion || cue==null || now>=cue.end) 0f else
            1000f*(drift/duration+(1-drift)*6*phase*(1-phase)/flight)
        val boost = .54f+.46f*min(1f,speed/5)
        val travel = if(motion) max(0f,base+advance) else 0f
        for(i in 0 until 150) {
            fun sample(salt: Int): Float {
                val bits = (i xor salt)*0x45d9f3b
                return ((bits xor (bits ushr 16)) and 65535)/65536f
            }
            val angle = sample(19)*6.283185f
            val k = .13f+sample(91)*.32f
            val p = sample(73)-(t*.35f+travel*.55f)*k
            val depth = .17f+(p-floor(p))*.83f
            val r = (.015f+sample(57)*.5f)*max(w,h)/depth
            val dx = cos(angle)*r
            val dy = sin(angle)*r
            val x = w*.5f+dx
            val y = h*.41f+dy
            val edge = min(min(x,w-x),min(y,h-y))
            if(edge <= 0) continue
            val fade = min(1f,(depth-.17f)/.18f)*min(1f,edge/48)
            val opacity = (1-depth)*.69f*boost*fade
            val width = .7f+sample(11)*1.05f
            if (!motion) drawCircle(x,y,width,brush(0xe7daff,opacity))
            else {
                val tail = (k*(.35f+.55f*speed)*.026f).coerceIn(.004f,.105f)
                val fraction = tail/(depth+tail)
                ink.strokeCap = Paint.Cap.ROUND
                drawLine(x-dx*fraction,y-dy*fraction,x,y,brush(0xe7daff,opacity,width))
            }
        }
        if(cue==null || now>=cue.end) return
        val unit = min(w*.13f,h*.225f)
        var end = base
        while(motion && end<min(base+5,flights.lastIndex) && words[flights[end+1].first].at<=flights[end].end) end++
        for(i in end downTo base) {
            val f = flights[i]
            val side = if(!motion) 0f else if(i%2==0) -1f else 1f
            val depth = if(i==base) -advance*(1-.82f*rapid) else i-base-advance
            val scale = .43f.pow(max(0f,depth))
            val q = max(0f,-depth).pow(2)
            val x = side*unit*(.38f+.57f*depth.coerceIn(0f,1f))*scale+side*w*.1f*q
            val y = -unit*1.21f*(1-scale)+h*.57f*q
            val alpha = (1-max(0f,depth)/4.1f)*(1-q).pow(2)*(if(i==base) 1-rapid*min(1f,advance/.85f).pow(2) else 1f)
            if(alpha<=0) continue
            val text = if(motion) f.text else words[current].text
            val width = measure(text,serif)
            val k = min(unit/100,w*(if(f.last>f.first) .72f else .82f)/width)*(scale+2.65f*q)
            withSave {
                translate(w*.5f+x,h*.56f+y)
                rotate(side*3.15f*sqrt(q))
                scale(k,k)
                val baseline = -(ink.ascent()+ink.descent())/2
                if(i==base && motion && f.last>f.first) {
                    // Clip the shaped phrase so highlighting never changes tracking or kerning.
                    drawText(text,-width/2,baseline,brush(0xbfc9e5,alpha*.68f))
                    var start = 0
                    for (j in f.first until current) start += words[j].text.length+1
                    val left = ink.measureText(text,0,start)-width/2
                    val right = ink.measureText(text,0,start+words[current].text.length)-width/2
                    clipRect(left-1,-150f,right+1,150f)
                    drawText(text,-width/2,baseline,brush(0xffffff,alpha))
                } else {
                    val tint = ColorUtils.blendARGB(Color.WHITE,0xffc7cee9.toInt(),(depth/.8f).coerceIn(0f,1f))
                    drawText(text,-width/2,baseline,brush(tint,alpha))
                }
            }
        }
    }

    private fun random(seed: Int): Float {
        var s = seed
        s = (s xor (s ushr 16))*0x7feb352d
        s = (s xor (s ushr 15))*0x846ca68b.toInt()
        return (s xor (s ushr 16)).toUInt().toFloat()/4294967296f
    }
    private val stars by lazy {
        val tile = Bitmap.createBitmap(521,449,Bitmap.Config.ARGB_8888)
        val canvas = Canvas(tile)
        for (i in 0 until 2200) {
            val light = random(i*5+1)
            canvas.drawCircle(random(i*5+2)*521,random(i*5+3)*449,.38f+.82f*light.pow(5),brush(0xe0dcff,.22f+.63f*light))
        }
        Paint().apply { shader = BitmapShader(tile,Shader.TileMode.REPEAT,Shader.TileMode.REPEAT) }
    }

    private fun Canvas.orbitBackground() {
        rect.set(0f,0f,w,h)
        drawBitmap(nebula,null,rect,brush(0xffffff))
        withSave {
            val k = (h/850).coerceIn(.8f,1.8f)
            scale(k,k)
            drawRect(0f,0f,w/k,h/k,stars)
        }
        for (i in 0 until 13) {
            val s = i*97+43
            val depth = random(s)
            fun wrap(v: Float) = v-floor(v/1.14f)*1.14f-.07f
            val x = wrap(random(s+1)-t*(.025f+depth*.13f))*w
            val y = wrap(random(s+2)+t*.052f)*h
            val radius = h*(.005f+depth.pow(3)*.043f)
            path.rewind()
            for(j in 0..8) {
                val angle = j*.6981317f+t*.31f
                val len = radius*(.68f+.4f*random(s+3+j))
                val px = x+cos(angle)*len
                val py = y+sin(angle)*len
                if(j==0) path.moveTo(px,py) else path.lineTo(px,py)
            }
            path.close()
            drawPath(path,brush(0x393568))
            drawPath(path,brush(0xa6a4ee,.52f,1.2f))
        }
        ship(false)
        ship(true)
    }

    private fun Canvas.ship(blue: Boolean) {
        val unit = min(h,w*.72f)
        val phase = if(blue) 0f else PI.toFloat()
        val a = t*2.25f+phase
        val x = w*(.74f+.085f*sin(t*1.43f+phase))
        val y = h*(.47f+.061f*cos(.91f*t)+.132f*sin(a))
        val beam = if(blue) 0x92ff28 else 0xff39c7
        val core = if(blue) 0xedffbf else 0xffc1ec
        val wing = if(blue) 0x304798 else 0x9f387b
        val hull = if(blue) 0x658fff else 0xff86af
        path.rewind()
        path.moveTo(x,y)
        var angle = 0f
        for(j in 1..32) {
            val u = j/32f
            val dy = u*h*.79f+unit*.086f*(sin(a-u*4)-sin(a))
            if(j==1) angle = atan2(-dy,u*w)*57.29578f
            path.lineTo(x-u*w,y+dy)
        }
        drawPath(path,brush(beam,.08f,unit*.021f))
        drawPath(path,brush(beam,.21f,unit*.014f))
        drawPath(path,brush(beam,.83f,unit*.008f))
        drawPath(path,brush(core,.97f,unit*.003f))
        withSave {
            translate(x,y)
            rotate(angle)
            scale(unit*.032f,unit*.032f)
            path.rewind()
            path.moveTo(-.2f,0f); path.lineTo(-.65f,-.86f); path.lineTo(.56f,-.13f)
            path.lineTo(.63f,.15f); path.lineTo(-.61f,.69f); path.close()
            drawPath(path,brush(wing))
            path.rewind()
            path.moveTo(-.4f,-.24f); path.lineTo(.44f,-.22f); path.lineTo(1.78f,0f); path.lineTo(-.36f,.26f)
            path.close()
            drawPath(path,brush(hull))
            drawCircle(-.34f,0f,.115f,brush(core))
        }
    }

    private fun Canvas.orbit(beat: Beat) {
        val start = beat.start+(current-beat.start)/6*6
        val duration = if(current+1<beat.until) words[current+1].at-beat.at else beat.lineEnd-beat.at
        val p = if(!motion) 1f else ((now-beat.at)/(duration*.85f).coerceIn(1f,360f)).coerceIn(0f,1f)
        val depth = current-start+1-(1-p).pow(3)
        val unit = min(h,w*.72f)
        val gap = max(.119f,.174f-.018f*max(0f,depth-2))
        for(j in start..current) {
            val i = j-start
            val s = words[j].text
            val age = max(0f,depth-i-1)
            val size = unit*(if(i==0) .201f/(1+age*.38f) else .125f/(1+age*.16f))
            val half = min(w*.79f,measure(s,heavy)*size/100)/2
            val x = (w*(if(i==0) .525f else .4f+.044f*cos(i*1.95f))).coerceIn(w*.04f+half,w*.96f-half)
            val y = h*.49f+unit*(i-max(0f,depth-1)*.5f)*gap
            val marked = beat.line%2==0 && i==3 && start+5<=beat.until && s.length<6
            if(marked) drawRect(x-half-unit*.01f,y-unit*.063f,x+half+unit*.01f,y+unit*.063f,brush(0x8251f2))
            word(s,x,y,size,w*.79f,heavy,when {marked->0xf0edff; j==current->0x9771fc; else->0xd7d5ff})
        }
    }
}
