import { api, ApiError } from './api.ts';
import { h, toast } from './dom.ts';
import { confirmBox, modal } from './settings.ts';
import type { Board, Change, Clash, Replace, Settle } from './types.ts';

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong');

/** Find and replace in all notes, with a preview to choose from. */
export function replaceDialog(start: Partial<Replace>, k: { before(): Promise<void>; after(): Promise<void> }): Promise<void> {
  return modal('Find and replace in all notes', close => {
    const kind = h('select', { 'aria-label': 'What to replace' }, h('option', { value: 'text' }, 'Text'), h('option', { value: 'tag' }, 'Tag'));
    const find = h('input', { type: 'text', 'aria-label': 'Find', placeholder: 'Find', autocomplete: 'off' }), to = h('input', { type: 'text', 'aria-label': 'Replace with', placeholder: 'Replace with', autocomplete: 'off' });
    const mc = h('input', { type: 'checkbox' }), word = h('input', { type: 'checkbox' }), opts = h('div', { cls: 'row-check' }, h('label', { cls: 'check' }, mc, 'Match case'), h('label', { cls: 'check' }, word, 'Whole words'));
    const list = h('div', { cls: 'changes', 'aria-live': 'polite' }), err = h('p', { cls: 'error', role: 'alert' }), note = h('p', { cls: 'muted' });
    kind.value = start.kind ?? 'text'; find.value = start.find ?? ''; to.value = start.to ?? '';
    const ask = (): Replace => ({ kind: kind.value as Replace['kind'], find: find.value, to: to.value, matchCase: mc.checked, word: word.checked });
    let run = 0;
    const clear = () => { run++; list.replaceChildren(); err.textContent = ''; opts.hidden = kind.value === 'tag';
      note.textContent = kind.value === 'tag' ? 'Also renames the tags below it, such as #work/plans for #work.' : 'Changes pages, cards and captions. Links to notes stay as they are; rename the note to change those.'; };
    const show = (found: Change[], o: Replace) => {
      if (!found.length) { list.replaceChildren(h('p', {}, 'Nothing found.')); return; }
      const boxes = found.map(f => h('input', { type: 'checkbox', checked: true, 'aria-label': f.path, onchange: () => label() }));
      const go = h('button', { type: 'button', cls: 'primary', onclick: async () => {
        go.disabled = true; err.textContent = '';
        try {
          await k.before();
          const done = await api.replace(o, found.filter((_, i) => boxes[i].checked).map(f => f.path));
          await k.after(); close();
          toast(`Replaced ${plural(done.reduce((s, c) => s + c.count, 0), 'match', 'matches')} in ${plural(done.length, 'note')}. The earlier versions are in each note’s version history.`);
        } catch (e) { err.textContent = message(e); go.disabled = false; }
      } });
      const label = () => { const on = found.filter((_, i) => boxes[i].checked); go.textContent = `Replace ${plural(on.reduce((s, f) => s + f.count, 0), 'match', 'matches')} in ${plural(on.length, 'note')}`; go.disabled = !on.length; };
      label();
      const next = o.kind === 'tag' ? '#' + o.to.trim().replace(/^#/, '') : o.to;
      list.replaceChildren(...found.map((f, i) => h('label', {}, boxes[i], h('span', {}, h('b', {}, f.path), ` ${f.count}`, h('small', {}, f.sample[0], h('del', {}, f.sample[1]), next && h('ins', {}, next), f.sample[2])))), h('div', { cls: 'row' }, go));
    };
    for (const x of [kind, find, to, mc, word]) x.addEventListener('input', clear);
    clear();
    setTimeout(() => { const x = find.value ? to : find; x.focus(); x.select(); });
    return [h('form', { onsubmit: async (e: Event) => {
      e.preventDefault(); clear();
      const id = run, o = ask();
      try { await k.before(); const found = await api.replace(o); if (id === run) show(found, o); } catch (x) { if (id === run) err.textContent = message(x); }
    } }, h('div', { cls: 'replace' }, kind, find, to, h('button', { cls: 'primary' }, 'Preview')), opts), note, err, list];
  }, true);
}

/** Settle the copies Syncthing made when a note changed on two devices. */
export async function clashDialog(k: { view(n: { md: string; board: Board }): Node; before(): Promise<void>; after(): Promise<void> }): Promise<void> {
  await k.before();
  const list = await api.clashes();
  await modal('Conflicting copies', close => {
    const box = h('div', { cls: 'clashes' });
    const item = (c: Clash) => {
      const err = h('p', { cls: 'error', role: 'alert' }), sides = h('div', { cls: 'sides' });
      const act = (label: string, how: Settle, cls = 'txt') => h('button', { type: 'button', cls, onclick: async (e: Event) => {
        const b = e.currentTarget as HTMLButtonElement;
        if (how === 'take' && !(await confirmBox('Use the copy?', `It takes the place of the ${c.kind === 'md' ? 'page' : 'canvas'} of “${c.path}”. The version you have now stays in the version history.`, 'Use the copy'))) return;
        b.disabled = true;
        try { await api.settle(c.file, how); await k.after(); el.remove(); if (!box.children.length) { close(); toast('All conflicts are settled.'); } }
        catch (x) { err.textContent = message(x); b.disabled = false; }
      } }, label);
      const load = async () => {
        const part = (n: { md: string; board: Board }) => k.view(c.kind === 'md' ? { md: n.md, board: { ...n.board, items: [] } } : { md: '', board: n.board });
        const copy = part(await api.clash(c.file)), mine = c.exists ? part(await api.read(c.path)) : null;
        sides.replaceChildren(...(mine ? [h('div', {}, h('h4', {}, 'The note now'), mine)] : []), h('div', {}, h('h4', {}, 'The copy'), copy));
      };
      const el: HTMLElement = h('section', {}, h('h3', {}, c.path), h('p', { cls: 'muted' }, `${c.kind === 'md' ? 'Page' : 'Canvas'}, set aside ${c.at}`), sides, err,
        h('div', { cls: 'row' }, ...(c.exists ? [c.kind === 'ink' && act('Combine drawings', 'combine', 'primary'), act('Keep both', 'both', c.kind === 'ink' ? 'txt' : 'primary'), act('Use the copy', 'take')] : [act('Keep as a note', 'both', 'primary')]), act('Discard the copy', 'discard')));
      void load().catch(e => { err.textContent = message(e); });
      return el;
    };
    if (!list.length) return [h('p', {}, 'There are no conflicting copies.')];
    box.append(...list.map(item));
    return [h('p', {}, 'Syncthing kept these because a note was changed on two devices. Nothing is lost: a discarded version stays in the note’s version history.'), box];
  }, true);
}
