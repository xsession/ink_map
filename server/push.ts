/**
 * What the server tells the windows that are open, without being asked: a new chat message, a change someone else
 * made to the text of a note, who else has a note open. Each window keeps one request open, and lines of JSON come
 * down it as things happen.
 */
import type http from 'node:http';

interface Client { res: http.ServerResponse; name: string }
export class Push {
  private clients = new Map<string, Client>();
  private gone: ((id: string) => void)[] = [];
  constructor() { setInterval(() => { for (const c of this.clients.values()) c.res.write(': still here\n\n'); }, 25_000).unref(); }
  onGone(f: (id: string) => void) { this.gone.push(f); }
  /** Keep the request of a window open. A second request with the same id takes the place of the first. */
  open(id: string, name: string, res: http.ServerResponse) {
    this.clients.get(id)?.res.end();
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
    res.write(`data: ${JSON.stringify({ t: 'hello' })}\n\n`);
    const c = { res, name }; this.clients.set(id, c);
    res.on('close', () => { if (this.clients.get(id) === c) { this.clients.delete(id); for (const f of this.gone) f(id); } });
  }
  has(id: string) { return this.clients.has(id); }
  send(id: string, event: unknown) { this.clients.get(id)?.res.write(`data: ${JSON.stringify(event)}\n\n`); }
  all(event: unknown) { const line = `data: ${JSON.stringify(event)}\n\n`; for (const c of this.clients.values()) c.res.write(line); }
  close() { for (const c of this.clients.values()) c.res.end(); this.clients.clear(); }
}
