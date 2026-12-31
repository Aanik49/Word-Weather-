import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** True inside the installed app, where the WebView has no navigator.share and ignores <a download> */
export const isNativeApp = Capacitor.isNativePlatform();

const SAVE_FOLDER = 'Word Weather';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      resolve(dataUrl.slice(dataUrl.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Writes the file where the player can find it and returns that folder's readable name */
export async function saveToDocuments(blob: Blob, filename: string): Promise<string> {
  await Filesystem.writeFile({
    path: `${SAVE_FOLDER}/${filename}`,
    data: await blobToBase64(blob),
    directory: Directory.Documents,
    recursive: true,
  });
  return `Documents / ${SAVE_FOLDER}`;
}

/** Opens the system share sheet with a file; other apps can only read it from the shared cache folder */
export async function shareFile(blob: Blob, filename: string, title: string, text: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
  });
  await Share.share({ title, text, files: [uri] });
}

export function isShareCanceled(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || /cancell?ed/i.test(err.message));
}
