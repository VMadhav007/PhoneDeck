import * as Picker from 'expo-document-picker';
import * as Files from 'expo-file-system/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { backgrounds } from './backgrounds';

export const emptyLibrary = { imports: [], hidden: [] };
export const plain = { id: 'plain', name: 'Plain' };
const root = Files.documentDirectory + 'background-art/';
const directory = id => root + id + '/';

export function choices(library) {
  const imported = library.imports.map(({ id, name, file, video }) => {
    const uri = directory(id) + file;
    return { id, name, imported: true, poster: { uri: video ? directory(id) + 'poster.jpg' : uri },
      video: video ? uri : undefined };
  });
  return [...backgrounds.filter(item => !library.hidden.includes(item.id)), ...imported];
}

export function eraseCopy(id) {
  return Files.deleteAsync(directory(id), { idempotent: true });
}

export async function pickArt() {
  const result = await Picker.getDocumentAsync({
    type: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4'], copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const formats = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4' };
  const ext = formats[asset.mimeType] ?? asset.name.split('.').pop().toLowerCase();
  const id = 'art-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  const file = 'art.' + ext;
  const video = ext === 'mp4';
  let thumbnail;
  try {
    if (!['jpg','jpeg','png','gif','webp','mp4'].includes(ext)) throw new Error('Choose a JPG, PNG, GIF, WebP, or MP4 file.');
    await Files.makeDirectoryAsync(directory(id), { intermediates: true });
    const uri = directory(id) + file;
    await Files.copyAsync({ from: asset.uri, to: uri });
    if (video) {
      thumbnail = (await getThumbnailAsync(uri, { time: 0 })).uri;
      await Files.copyAsync({ from: thumbnail, to: directory(id) + 'poster.jpg' });
    }
    return { id, file, name: asset.name.replace(/\.[^.]+$/, '') || 'Artwork', video };
  } catch (error) {
    await eraseCopy(id);
    throw error;
  } finally {
    for (const uri of [asset.uri, thumbnail]) {
      if (Files.cacheDirectory && uri?.startsWith(Files.cacheDirectory)) {
        await Files.deleteAsync(uri, { idempotent: true }).catch(() => {});
      }
    }
  }
}
