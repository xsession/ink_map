import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Board } from '../src/types.ts';
import { unwrapKey, VaultError, wrapKey, type KeyFile } from './store.ts';

/** A note with its own password is one text file: this line, then the encrypted page and canvas. */
const HEAD = 'INKMAP LOCKED NOTE 1\n';
export interface Content { md: string; board: Board }
interface Sealed { key: KeyFile; nonce: string; data: string }

export const isSealed = (md: string | null) => !!md?.startsWith(HEAD);
const parse = (md: string): Sealed => { try { const s = JSON.parse(md.slice(HEAD.length)); if (s.key && s.nonce && s.data) return s; } catch { /* below */ } throw new VaultError(422, 'This locked note is damaged'); };

/** With `was`, the note keeps its key, so the password has to match. */
export async function seal(c: Content, password: string, was?: string): Promise<string> {
  const old = was === undefined ? null : parse(was), key = old ? await unwrapKey(old.key, password) : randomBytes(32), nonce = randomBytes(12);
  const x = createCipheriv('aes-256-gcm', key, nonce), data = Buffer.concat([x.update(JSON.stringify(c)), x.final(), x.getAuthTag()]);
  return HEAD + JSON.stringify({ key: old?.key ?? (await wrapKey(key, password)), nonce: nonce.toString('base64'), data: data.toString('base64') } satisfies Sealed) + '\n';
}
export async function unseal(md: string, password: string): Promise<Content> {
  const s = parse(md), key = await unwrapKey(s.key, password), raw = Buffer.from(s.data, 'base64');
  try {
    const x = createDecipheriv('aes-256-gcm', key, Buffer.from(s.nonce, 'base64'), { authTagLength: 16 });
    x.setAuthTag(raw.subarray(-16));
    return JSON.parse(Buffer.concat([x.update(raw.subarray(0, -16)), x.final()]).toString('utf8'));
  } catch { throw new VaultError(422, 'This locked note is damaged'); }
}
