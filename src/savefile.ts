/**
 * Saving a file to where the user can find it. In a browser that is a download. The Android app has no downloads:
 * there the file is written into the app's own folder for files to pass on, and Android's share sheet is opened,
 * from which it can be saved to the phone's files, sent, or opened in another app.
 */
declare const __APP__: boolean;

const clean = (name: string) => name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim().slice(0, 120) || 'file';
async function base64(blob: Blob): Promise<string> {
  const b = new Uint8Array(await blob.arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export async function saveBlob(blob: Blob, name: string): Promise<void> {
  if (__APP__) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem'), { Share } = await import('@capacitor/share');
    const file = await Filesystem.writeFile({ path: `out/${clean(name)}`, data: await base64(blob), directory: Directory.Cache, recursive: true });
    await Share.share({ title: clean(name), files: [file.uri] }).catch(e => { if (!/cancel/i.test(String((e as Error)?.message))) throw e; });
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
/** Save what an address gives: a picture or file of a note, an export. */
export async function saveUrl(url: string, name: string): Promise<void> {
  const r = await fetch(url);
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'The file could not be read.');
  await saveBlob(await r.blob(), name);
}
/**
 * In the app, every link that would download is answered by `saveUrl` instead: links in a page that point at an
 * attached file, and the links InkMap clicks by itself to hand over an export. `failed` is told when one goes wrong.
 */
export function catchDownloads(failed: (e: unknown) => void) {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { if (this.hasAttribute('download')) { saveUrl(this.href, this.download || 'file').catch(failed); return; } click.call(this); };
  document.addEventListener('click', e => {
    const a = (e.target as Element | null)?.closest?.('a[download]') as HTMLAnchorElement | null;
    if (a) { e.preventDefault(); saveUrl(a.href, a.download || 'file').catch(failed); }
  }, true);
}
