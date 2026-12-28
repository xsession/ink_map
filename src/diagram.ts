type Mermaid = typeof import('mermaid').default;
let loaded: Promise<Mermaid> | null = null, turn: Promise<unknown> = Promise.resolve(), count = 0;
const done = new Map<string, { src: string; w: number }>();
/** Draw a Mermaid diagram. It is shown as a picture, so nothing in it can act on the page. */
export function diagram(code: string): Promise<HTMLElement> {
  const dark = document.documentElement.dataset.theme === 'dark', key = `${dark}\n${code}`;
  const job = turn.then(async () => {
    let d = done.get(key);
    if (!d) {
      const m = await (loaded ??= import('mermaid').then(x => x.default, e => { loaded = null; throw e; }));
      m.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'default', fontFamily: 'system-ui, sans-serif', suppressErrorRendering: true });
      let svg: string;
      try { svg = (await m.render(`diagram-${++count}`, code)).svg; } catch (e) { throw new Error(`This diagram cannot be drawn: ${String((e as Error).message ?? e).split('\n').slice(0, 4).join(' ').slice(0, 240)}`); }
      const x = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')!, [, , w, hh] = (x.getAttribute('viewBox') ?? '0 0 600 400').split(/[\s,]+/).map(Number);
      x.setAttribute('width', String(w)); x.setAttribute('height', String(hh)); x.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      d = { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(x)), w };
      if (done.size > 40) done.delete(done.keys().next().value!);
      done.set(key, d);
    }
    const im = document.createElement('img'); im.className = 'diagram'; im.alt = 'Diagram: ' + code.replace(/\s+/g, ' ').slice(0, 200); im.width = Math.round(d.w); im.src = d.src;
    return im;
  });
  turn = job.catch(() => {}); return job;
}
