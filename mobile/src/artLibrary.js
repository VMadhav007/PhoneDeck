import * as Picker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Files from 'expo-file-system/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';

export const emptyLibrary = { imports: [] };
export const plain = { id: 'plain', name: 'Plain' };
const root = Files.documentDirectory + 'background-art/';
const directory = id => root + id + '/';

export function choices(library, { videoPosters = true } = {}) {
  return library.imports.map(({ id, name, file, video, hasPoster = true }) => {
    const uri = directory(id) + file;
    const poster = video ? videoPosters && hasPoster && { uri: directory(id) + 'poster.jpg' } : { uri };
    return { id, name, poster, video: video ? uri : undefined };
  });
}

export function eraseCopy(id) {
  return Files.deleteAsync(directory(id), { idempotent: true });
}

async function saveVideoPoster(uri, id) {
  let thumbnail;
  try {
    thumbnail = (await getThumbnailAsync(uri, { time: 0 })).uri;
    await Files.copyAsync({ from: thumbnail, to: directory(id) + 'poster.jpg' });
    return true;
  } catch {
    // Thumbnail cache paths may be outside the project's readable directory in Expo Go.
    return false;
  } finally {
    if (Files.cacheDirectory && thumbnail?.startsWith(Files.cacheDirectory)) {
      await Files.deleteAsync(thumbnail, { idempotent: true }).catch(() => {});
    }
  }
}

export function eraseCopies(items) {
  return Promise.allSettled(items.map(item => eraseCopy(item.id)));
}

export async function pickArt({ createPoster = true } = {}) {
  const result = await Picker.getDocumentAsync({
    type: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4'],
    multiple: true, copyToCacheDirectory: false,
  });
  if (result.canceled) return [];
  const items = [];
  try {
    for (const asset of result.assets) items.push(await importArt(asset, createPoster));
    return items;
  } catch (error) {
    await eraseCopies(items);
    throw error;
  }
}

async function importArt(asset, createPoster) {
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
    const hasPoster = video && createPoster && await saveVideoPoster(uri, id);
    return { id, file, name: asset.name.replace(/\.[^.]+$/, '') || 'Artwork', video, hasPoster };
  } catch (error) {
    await eraseCopy(id).catch(() => {});
    throw error;
  }
}
