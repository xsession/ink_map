/** Chat, kept with the notes folder: one file of messages for each channel, and the list of channels. */
import { randomBytes } from 'node:crypto';
import { channelId, cleanChannels, cleanMessages, directId, type Channel, type Message } from '../src/chat.ts';
import type { Push } from './push.ts';
import { VaultError, type Vault } from './vault.ts';

const name = (v: unknown, max = 60) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max) : '');
export class Chat {
  private push: Push;
  constructor(push: Push) { this.push = push; }
  async channels(vault: Vault): Promise<Channel[]> { return cleanChannels(JSON.parse((await vault.kept('chat/channels.json')) ?? '[]')); }
  private async messagesOf(vault: Vault, id: string): Promise<Message[]> { try { return cleanMessages(JSON.parse((await vault.kept(`chat/${id}.json`)) ?? '[]')); } catch (e) { if (e instanceof VaultError) throw e; return []; } }
  private async channel(vault: Vault, id: unknown): Promise<Channel> {
    const c = (await this.channels(vault)).find(x => x.id === id);
    if (!c) throw new VaultError(404, 'There is no such channel');
    return c;
  }
  /** The last messages of a channel, or those before a moment, 200 at a time. */
  async messages(vault: Vault, id: unknown, before = Infinity): Promise<{ messages: Message[]; more: boolean }> {
    const all = (await this.messagesOf(vault, (await this.channel(vault, id)).id)).filter(m => m.at < before);
    return { messages: all.slice(-200), more: all.length > 200 };
  }
  /** A channel for everybody, or with `members` the conversation between those people, which is made once. */
  async create(vault: Vault, o: { name?: unknown; members?: unknown }): Promise<Channel> {
    const members = Array.isArray(o.members) ? [...new Set(o.members.map(m => name(m)).filter(Boolean))] : [], direct = members.length > 1;
    const label = direct ? members.join(', ') : name(o.name), id = direct ? directId(members) : channelId(label);
    if (!label || !id || id === 'dm-') throw new VaultError(400, direct ? 'Name the people of the conversation' : 'Give the channel a name');
    const all = await this.channels(vault), had = all.find(c => c.id === id);
    if (had) { if (direct) return had; throw new VaultError(409, `There is a channel “${had.name}” already`); }
    const made: Channel = { id, name: label.slice(0, 60), made: Date.now(), ...(direct && { members }) };
    await vault.setKept('chat/channels.json', JSON.stringify([...all.filter(c => c.id !== 'general'), made]));
    this.push.all({ t: 'channels' });
    return made;
  }
  async send(vault: Vault, id: unknown, who: unknown, text: unknown): Promise<Message> {
    const c = await this.channel(vault, id), from = name(who), body = typeof text === 'string' ? text.replace(/\r\n?/g, '\n').trim().slice(0, 8000) : '';
    if (!from) throw new VaultError(400, 'Say who you are before you write');
    if (!body) throw new VaultError(400, 'There is nothing to send');
    const m: Message = { id: randomBytes(8).toString('hex'), who: from, at: Date.now(), text: body };
    await vault.setKept(`chat/${c.id}.json`, JSON.stringify([...(await this.messagesOf(vault, c.id)), m].slice(-3000)));
    this.push.all({ t: 'chat', channel: c.id, message: m });
    return m;
  }
  async remove(vault: Vault, id: unknown, message: unknown): Promise<void> {
    const c = await this.channel(vault, id), all = await this.messagesOf(vault, c.id), next = all.filter(m => m.id !== message);
    if (next.length === all.length) return;
    await vault.setKept(`chat/${c.id}.json`, JSON.stringify(next));
    this.push.all({ t: 'chat-gone', channel: c.id, id: message });
  }
}
