/** Chat: channels everybody sees and conversations between named people, with what a message links to. */
export interface Message { id: string; who: string; at: number; text: string }
export interface Channel { id: string; name: string; made: number;
  /** For a conversation between people: their names. Without it the channel is for everybody. */
  members?: string[] }
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/** The id of a channel from its name: small letters, digits and dashes. */
export const channelId = (name: string) => fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
/** The id of the conversation between some people, the same whoever starts it. */
export const directId = (people: string[]) => 'dm-' + [...new Set(people.map(p => channelId(p)).filter(Boolean))].sort().join('--').slice(0, 80);
export const GENERAL: Channel = { id: 'general', name: 'General', made: 0 };
/** What was stored, with what is no channel left out; the channel for everybody is always there and comes first. */
export function cleanChannels(v: unknown): Channel[] {
  const out: Channel[] = [GENERAL];
  for (const c of Array.isArray(v) ? v : []) {
    if (!c || typeof c.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,90}$/.test(c.id) || out.some(o => o.id === c.id) || typeof c.name !== 'string' || !c.name.trim()) continue;
    const members = Array.isArray(c.members) ? [...new Set((c.members as unknown[]).filter((m): m is string => typeof m === 'string' && !!m.trim()).map(m => m.trim().slice(0, 60)))].slice(0, 20) : [];
    out.push({ id: c.id, name: c.name.trim().slice(0, 60), made: Number.isFinite(c.made) ? c.made : 0, ...(members.length > 1 && { members }) });
    if (out.length >= 200) break;
  }
  return out;
}
/** The channels a person sees: those for everybody, and the conversations they are part of. */
export const visibleTo = (channels: Channel[], me: string) => channels.filter(c => !c.members || (!!me && c.members.some(m => fold(m) === fold(me))));
/** A channel as one person names it: a conversation is named after the others in it. */
export const shownName = (c: Channel, me: string) => (c.members ? c.members.filter(m => fold(m) !== fold(me)).join(', ') || c.name : c.name);
export function cleanMessages(v: unknown): Message[] {
  const out: Message[] = [];
  for (const m of Array.isArray(v) ? v : []) if (m && typeof m.id === 'string' && typeof m.who === 'string' && typeof m.text === 'string' && Number.isFinite(m.at) && m.text.trim()) out.push({ id: m.id.slice(0, 40), who: m.who.slice(0, 60), at: m.at, text: m.text.slice(0, 8000) });
  return out.slice(-3000);
}
export type Part = { t: 'text' | 'mention' | 'note' | 'key' | 'url'; v: string };
/** A message in its parts: plain text, people named with an @, [[notes]], keys of issues such as INK-12, and web addresses. */
export function parts(text: string): Part[] {
  const out: Part[] = [], re = /\[\[([^\]\n|]{1,200})\]\]|(?<![\p{L}\p{N}@.])@(\p{L}[\p{L}\p{N}]*(?:[._-]\p{L}[\p{L}\p{N}]*)*)|(?<![A-Za-z0-9-])([A-Z][A-Z0-9]{1,9}-\d+)(?![A-Za-z0-9])|(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/gu;
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push({ t: 'text', v: text.slice(at, m.index) });
    out.push(m[1] !== undefined ? { t: 'note', v: m[1].trim() } : m[2] !== undefined ? { t: 'mention', v: m[2] } : m[3] !== undefined ? { t: 'key', v: m[3] } : { t: 'url', v: m[4] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ t: 'text', v: text.slice(at) });
  return out;
}
/** How many messages of others came after the one last read. */
export const unread = (messages: Message[], lastRead: number, me: string) => messages.filter(m => m.at > lastRead && fold(m.who) !== fold(me)).length;
