@file:OptIn(
    androidx.compose.foundation.ExperimentalFoundationApi::class,
    androidx.compose.foundation.layout.ExperimentalLayoutApi::class,
)

package deck

import android.graphics.ImageDecoder
import android.graphics.drawable.AnimatedImageDrawable
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.view.TextureView
import android.widget.ImageView
import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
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
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.exoplayer.*
import java.io.File
import java.util.UUID
import kotlin.math.*
import kotlinx.coroutines.*

private fun files(p: Map<String, String>, kind: String) =
    p["${kind}Items"].orEmpty().split('|').filter { it.isNotEmpty() }

private fun artDir(ctx: android.content.Context) = File(ctx.filesDir, "art")

private fun name(id: String) = id.substringAfter('_')

private fun video(id: String) = id.startsWith("v")

@Composable
fun Wallpaper(active: Boolean, hidden: Boolean) {
    val id = Pref.current["background"].orEmpty()
    if (hidden) return
    if (id != "") {
        Artwork(id, active && Motion.current, wallpaper = true)
        Spacer(M.fillMaxSize().background(Color.Black.copy(.58f)))
    }
    val tint by animateFloatAsState(if (C == Light) .85f else 0f, tween(110), label = "Tint")
    Spacer(M.fillMaxSize().background(Light.bg.copy(tint)))
}

@Composable
fun Library(kind: String, close: () -> Unit) {
    val ctx = LocalContext.current
    val vm = VM.current
    val p = Pref.current
    val list = files(p, kind)
    val selected = p[kind].orEmpty()
    val bg = kind == "background"
    var remove by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val picker =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
            if (uris.isNotEmpty())
                scope.launch {
                    busy = true
                    val added =
                        withContext(Dispatchers.IO) {
                            val dir = artDir(ctx).also { it.mkdirs() }
                            uris.mapNotNull { uri ->
                                val resolver = ctx.contentResolver
                                var dest: File? = null
                                runCatching {
                                        val video =
                                            resolver.getType(uri)?.startsWith("video/") == true
                                        val title =
                                            resolver
                                                .query(
                                                    uri,
                                                    arrayOf("_display_name"),
                                                    null,
                                                    null,
                                                    null,
                                                )
                                                ?.use {
                                                    if (it.moveToFirst()) it.getString(0) else null
                                                }
                                        val file =
                                            File(
                                                dir,
                                                (if (video) "v" else "i") +
                                                    UUID.randomUUID() +
                                                    "_" +
                                                    (title ?: "Media")
                                                        .replace(Regex("[/|]"), "-")
                                                        .takeLast(90),
                                            )
                                        dest = file
                                        resolver.openInputStream(uri)!!.use { input ->
                                            file.outputStream().use { input.copyTo(it) }
                                        }
                                        if (video)
                                            MediaMetadataRetriever().use {
                                                it.setDataSource(file.path)
                                                require(
                                                    it.extractMetadata(
                                                        MediaMetadataRetriever
                                                            .METADATA_KEY_HAS_VIDEO
                                                    ) == "yes"
                                                )
                                            }
                                        else
                                            ImageDecoder.decodeBitmap(
                                                    ImageDecoder.createSource(file)
                                                ) { decoder, _, _ ->
                                                    decoder.setTargetSize(16, 16)
                                                }
                                                .recycle()
                                        file.name
                                    }
                                    .onFailure { dest?.delete() }
                                    .getOrNull()
                            }
                        }
                    if (added.isNotEmpty())
                        vm.save(
                            "${kind}Items" to (list + added).joinToString("|"),
                            kind to added.first(),
                        )
                    if (added.size != uris.size)
                        error = "Some files could not be imported. Choose a supported image or MP4."
                    busy = false
                }
        }
    Sheet(if (bg) "Background" else "Media library", { if (!busy) close() }) {
        Key(
            if (busy) "Working…" else if (bg) "Add art" else "Add media",
            "folder",
            enabled = !busy,
        ) {
            picker.launch(
                arrayOf("image/jpeg", "image/png", "image/gif", "image/webp", "video/mp4")
            )
        }
        if (error != "") Txt(error, 13, C.danger, lines = 3)
        if (list.isEmpty() && !bg) Txt("Add a GIF, video, or image.")
        val choices = if (bg) listOf("") + list else list
        if (choices.isNotEmpty()) {
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = M.fillMaxWidth().heightIn(max = 210.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(choices, key = { it }) { id ->
                    Row(
                        M.fillMaxWidth()
                            .frame(C.raised, if (id == selected) C.red else C.line)
                            .padding(6.dp),
                        Arrangement.spacedBy(6.dp),
                        Alignment.CenterVertically,
                    ) {
                        Row(
                            M.weight(1f).clickable(enabled = !busy) {
                                vm.save(kind to id)
                                close()
                            },
                            Arrangement.spacedBy(8.dp),
                            Alignment.CenterVertically,
                        ) {
                            Box(M.size(66.dp, 50.dp).background(Color.Black)) {
                                if (id.isNotEmpty()) Artwork(id, false, true)
                            }
                            Txt(name(id).ifBlank { "Plain" }, 13, if (id == selected) C.red else C.text,
                                m = M.weight(1f), lines = 2)
                        }
                        if (id.isNotEmpty()) Key("Remove", "x", enabled = !busy, only = true) { remove = id }
                    }
                }
            }
        }
        if (remove != "") {
            Txt("Delete the PhoneDeck copy of " + name(remove) + "?", 14, C.danger, lines = 2)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Key("Delete") {
                    val id = remove
                    val next = list - id
                    vm.save(
                        "${kind}Items" to next.joinToString("|"),
                        kind to
                            if (id != selected) selected
                            else if (bg) "" else next.firstOrNull().orEmpty(),
                    )
                    scope.launch(Dispatchers.IO) { File(artDir(ctx), id).delete() }
                    remove = ""
                }
                Key("Cancel") { remove = "" }
            }
        }
    }
}

@Composable
private fun Artwork(id: String, play: Boolean, thumb: Boolean = false, wallpaper: Boolean = false) {
    val ctx = LocalContext.current
    val file = remember(id) { File(artDir(ctx), id) }
    val movie = video(id)
    val drawable by
        produceState<android.graphics.drawable.Drawable?>(null, id, thumb) {
            value = null
            value =
                withContext(Dispatchers.IO) {
                    runCatching {
                            val limit =
                                if (thumb) 210
                                else ctx.resources.displayMetrics.widthPixels.coerceAtLeast(720)
                            if (movie)
                                MediaMetadataRetriever().use { r ->
                                    r.setDataSource(file.path)
                                    val w =
                                        r.extractMetadata(
                                                MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH
                                            )
                                            ?.toIntOrNull() ?: 16
                                    val h =
                                        r.extractMetadata(
                                                MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT
                                            )
                                            ?.toIntOrNull() ?: 9
                                    val scale = min(1f, limit.toFloat() / max(w, h))
                                    val bitmap =
                                        r.getScaledFrameAtTime(
                                            0,
                                            MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                                            (w * scale).toInt(),
                                            (h * scale).toInt(),
                                        )
                                    android.graphics.drawable.BitmapDrawable(ctx.resources, bitmap)
                                }
                            else
                                ImageDecoder.decodeDrawable(ImageDecoder.createSource(file)) {
                                    decoder,
                                    info,
                                    _ ->
                                    val side = max(info.size.width, info.size.height)
                                    if (side > limit)
                                        decoder.setTargetSize(
                                            max(1, info.size.width * limit / side),
                                            max(1, info.size.height * limit / side),
                                        )
                                }
                        }
                        .getOrNull()
                }
        }
    Box(M.fillMaxSize().clipToBounds()) {
        val image = drawable
        if (image != null) {
            AndroidView(
                { ImageView(it).apply { scaleType = ImageView.ScaleType.CENTER_CROP } },
                M.fillMaxSize(),
            ) {
                it.setImageDrawable(image)
            }
            DisposableEffect(image, play) {
                val animation = image as? AnimatedImageDrawable
                if (play) {
                    animation?.repeatCount = AnimatedImageDrawable.REPEAT_INFINITE
                    animation?.start()
                }
                onDispose { animation?.stop() }
            }
        }
        if (movie && play) key(id) { Video(file, wallpaper) }
    }
}

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
private fun Video(file: File, muted: Boolean) {
    val positions = VM.current.positions
    val ctx = LocalContext.current
    val texture = remember { TextureView(ctx).apply { alpha = 0f } }
    var failed by remember { mutableStateOf(false) }
    val player = remember {
        val buffer =
            DefaultLoadControl.Builder()
                .setBufferDurationsMs(500, 2000, 250, 500)
                .setTargetBufferBytes(8 * 1024 * 1024)
                .build()
        ExoPlayer.Builder(ctx).setLoadControl(buffer).build().apply {
            volume = if (muted) 0f else 1f
            repeatMode = Player.REPEAT_MODE_ONE
            if (muted)
                trackSelectionParameters =
                    trackSelectionParameters
                        .buildUpon()
                        .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_AUDIO, true)
                        .build()
            setVideoTextureView(texture)
            addListener(
                object : Player.Listener {
                    override fun onRenderedFirstFrame() {
                        texture.animate().alpha(1f).setDuration(120).start()
                    }

                    override fun onPlayerError(error: PlaybackException) {
                        failed = true
                    }

                    override fun onVideoSizeChanged(videoSize: VideoSize) {
                        texture.post {
                            if (texture.height > 0 && videoSize.height > 0) {
                                val ratio =
                                    videoSize.width.toFloat() * texture.height /
                                        videoSize.height /
                                        texture.width.coerceAtLeast(1)
                                texture.setTransform(
                                    android.graphics.Matrix().apply {
                                        setScale(
                                            max(1f, ratio),
                                            max(1f, 1 / ratio),
                                            texture.width / 2f,
                                            texture.height / 2f,
                                        )
                                    }
                                )
                            }
                        }
                    }
                }
            )
            setMediaItem(
                MediaItem.fromUri(Uri.fromFile(file)),
                if (muted) 0L else positions[file.name] ?: 0L,
            )
            prepare()
            playWhenReady = true
        }
    }
    DisposableEffect(player) {
        onDispose {
            if (!muted) positions[file.name] = player.currentPosition
            player.clearVideoTextureView(texture)
            player.release()
        }
    }
    AndroidView({ texture }, M.fillMaxSize())
    if (failed) Txt("Video unavailable on this device.", 14, Dark.red)
}

@Composable
fun Media(full: Boolean, expand: (Boolean) -> Unit) {
    var sheet by remember { mutableStateOf(false) }
    val vm = VM.current
    val p = Pref.current
    val list = files(p, "media")
    val current = p["media"]
    val active = Active.current
    val amount by
        animateFloatAsState(
            if (full) 1f else 0f,
            tween(320, easing = EaseInOutCubic),
            label = "Media",
        )
    BoxWithConstraints(M.fillMaxSize(), Alignment.Center) {
        val w = minOf(560.dp, maxWidth - 32.dp)
        val h = minOf(330.dp, maxHeight - 80.dp)
        Box(
            M.size(w + (maxWidth - w) * amount, h + (maxHeight - h) * amount)
                .clipToBounds()
                .background(Color.Black)
        ) {
            if (list.isNotEmpty())
                key(list, sheet) {
                    val count = list.size
                    val pager =
                        rememberPagerState(
                            initialPage =
                                if (count == 1) 0
                                else count * 1000 + list.indexOf(current).coerceAtLeast(0)
                        ) {
                            if (count == 1) 1 else count * 2001
                        }
                    LaunchedEffect(pager.settledPage) {
                        val id = list[pager.settledPage % count]
                        if (!sheet && id != current) vm.save("media" to id)
                    }
                    VerticalPager(pager, M.fillMaxSize(), userScrollEnabled = active && !sheet) { i
                        ->
                        Box(
                            M.fillMaxSize().clickable(
                                enabled = full,
                                interactionSource = null,
                                indication = null,
                            ) {
                                expand(false)
                            }
                        ) {
                            Artwork(
                                list[i % count],
                                active &&
                                    !sheet &&
                                    full &&
                                    amount == 1f &&
                                    pager.settledPage == i &&
                                    !pager.isScrollInProgress,
                            )
                        }
                    }
                }
            else Txt("Add a GIF, video, or image.", 16, Dark.muted, body, M.align(Alignment.Center))
            if (!full) {
                Spacer(M.matchParentSize().border(6.dp, Color(0xff111114)))
                Row(
                    M.align(Alignment.BottomCenter).fillMaxWidth().padding(14.dp),
                    Arrangement.SpaceBetween,
                ) {
                    Key("Media library", "folder", only = true) { sheet = true }
                    Key("Fullscreen", "maximize", enabled = list.isNotEmpty(), only = true) {
                        expand(true)
                    }
                }
            }
        }
    }
    if (sheet) Library("media") { sheet = false }
}
