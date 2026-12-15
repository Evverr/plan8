/** Only the self-contained Android build uses local boards without a sync server. */
export const offlineApp = import.meta.env?.MODE === 'android';

interface PlanFiles {
  start(name: string, mime: string): boolean;
  append(base64: string): boolean;
  chooseDestination(): void;
  abort(): void;
}

/** Stream exports to the private cache, then let the user choose a destination in Android. */
export async function saveOnAndroid(blob: Blob, name: string): Promise<boolean> {
  const files = (window as Window & { PlanFiles?: PlanFiles }).PlanFiles;
  if (!files?.start(name, blob.type)) throw Error('File export unavailable');
  try {
    const size = 192 * 1024;
    for (let i = 0; i < blob.size; i += size) {
      const bytes = new Uint8Array(await blob.slice(i, i + size).arrayBuffer());
      let binary = '';
      for (let j = 0; j < bytes.length; j += 8192) binary += String.fromCharCode(...bytes.subarray(j, j + 8192));
      if (!files.append(btoa(binary))) throw Error('File export failed');
    }
    return await new Promise<boolean>((resolve, reject) => {
      const done = (event: Event) => {
        const result = (event as CustomEvent<string>).detail;
        if (result === 'error') reject(Error('File export failed'));
        else resolve(result === 'saved');
      };
      window.addEventListener('plan-file-result', done, { once: true });
      try { files.chooseDestination(); }
      catch (e) { window.removeEventListener('plan-file-result', done); reject(e); }
    });
  } catch (error) {
    files.abort();
    throw error;
  }
}
