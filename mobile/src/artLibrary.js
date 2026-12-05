import * as Picker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Files from 'expo-file-system/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';

export const emptyLibrary = { imports: [] };
export const plain = { id: 'plain', name: 'Plain' };
// These videos are local files. A short, bounded buffer leaves room for the UI and decoder.
export const localVideoBuffer = {
  maxBufferBytes: 8 * 1024 * 1024,
  preferredForwardBufferDuration: 2,
  minBufferForPlayback: 0.25,
};
const root = Files.documentDirectory + 'background-art/';
const directory = id => root + id + '/';
const posterUri = id => directory(id) + 'poster.jpg';
const cachedPosters = new Map();
const pendingPosters = new Map();
let posterQueue = Promise.resolve();

export function choices(library) {
  return library.imports.map(({ id, name, file, video, hasPoster = true }) => {
    const uri = directory(id) + file;
    const poster = video ? (cachedPosters.get(id) ?? (hasPoster && { uri: posterUri(id) })) : { uri };
    return { id, name, poster, video: video ? uri : undefined };
  });
}

export function eraseCopy(id) {
  cachedPosters.delete(id);
  return Files.deleteAsync(directory(id), { idempotent: true });
}

async function saveVideoPoster(uri, id) {
  let temporary;
  try {
    temporary = await getThumbnailAsync(uri, { time: 0, quality: 0.65 });
  } catch {
    return null;
  }
  const destination = posterUri(id);
  try {
    await Files.copyAsync({ from: temporary.uri, to: destination });
  } catch {
    // Expo Go can decode its generated image directly even when file copying is scoped out.
    return { uri: temporary.uri };
  }
  if (Files.cacheDirectory && temporary.uri.startsWith(Files.cacheDirectory)) {
    await Files.deleteAsync(temporary.uri, { idempotent: true }).catch(() => {});
  }
  return { uri: destination };
}

export function ensureVideoPoster(id, video, refresh = false) {
  const pending = pendingPosters.get(id);
  if (pending) return pending;
  const cached = cachedPosters.get(id);
  if (!refresh && cached) return Promise.resolve(cached);
  const poster = { uri: posterUri(id) };
  // Keep frame extraction serial, including older videos opened through the picker.
  const request = posterQueue.then(async () => {
    if (!refresh && new File(poster.uri).exists) return poster;
    const preview = await saveVideoPoster(video, id);
    if (preview) cachedPosters.set(id, preview);
    return preview;
  }).catch(() => null).finally(() => pendingPosters.delete(id));
  pendingPosters.set(id, request);
  posterQueue = request;
  return request;
}

export function eraseCopies(items) {
  return Promise.allSettled(items.map(item => eraseCopy(item.id)));
}

export async function pickArt() {
  const result = await Picker.getDocumentAsync({
    type: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4'],
    multiple: true, copyToCacheDirectory: false,
  });
  if (result.canceled) return [];
  const items = [];
  try {
    for (const asset of result.assets) items.push(await importArt(asset));
    return items;
  } catch (error) {
    await eraseCopies(items);
    throw error;
  }
}

async function importArt(asset) {
  const formats = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4' };
  const ext = formats[asset.mimeType] ?? asset.name.split('.').pop().toLowerCase();
  const id = 'art-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  const file = 'art.' + ext;
  const video = ext === 'mp4';
  try {
    if (!['jpg','jpeg','png','gif','webp','mp4'].includes(ext)) throw new Error('Choose a JPG, PNG, GIF, WebP, or MP4 file.');
    await Files.makeDirectoryAsync(directory(id), { intermediates: true });
    const uri = directory(id) + file;
    await new File(asset.uri).copy(new File(uri));
    const poster = video ? await ensureVideoPoster(id, uri) : null;
    const hasPoster = poster?.uri === posterUri(id);
    return { id, file, name: asset.name.replace(/\.[^.]+$/, '') || 'Artwork', video, hasPoster };
  } catch (error) {
    await eraseCopy(id).catch(() => {});
    throw error;
  }
}
