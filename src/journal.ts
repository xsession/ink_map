import { h, iconBtn } from './dom.ts';
import { monthGrid, thursday } from './dates.ts';
import { addDays, dayName, JOURNAL, weekName } from './templates.ts';

interface Opts { open(d: Date): void; openWeek(d: Date): void; thumb(path: string): Promise<HTMLCanvasElement | null>; /** A small month for a sidebar: no pictures, and a way to the whole month. */ small?: () => void }
/** A month of journal notes, each day showing a small picture of its note. */
export class JournalView {
  el = h('section', { cls: 'journal', 'aria-label': 'Journal' });
  private month = new Date();
  private o: Opts;
  private has = new Set<string>();
  private due = new Map<string, number>();
  private run = 0;
  constructor(o: Opts) { this.o = o; if (o.small) this.el.classList.add('mini'); }
  show(paths: Iterable<string>, due: Map<string, number>, at?: Date) { this.has = new Set(paths); this.due = due; if (at) this.month = at; this.draw(); }
  clear() { this.has.clear(); this.due.clear(); this.run++; this.el.replaceChildren(); }
  private move(n: number) { this.month = new Date(this.month.getFullYear(), this.month.getMonth() + n, 1); this.draw(); }
  private draw() {
    const id = ++this.run, y = this.month.getFullYear(), m = this.month.getMonth(), first = new Date(y, m, 1), { start, weeks } = monthGrid(y, m), today = dayName(new Date());
    const jobs: [string, HTMLElement][] = [], small = !!this.o.small, cells: HTMLElement[] = [h('span', {}, small ? '' : 'Week')];
    for (let i = 0; i < 7; i++) cells.push(h('span', {}, addDays(start, i).toLocaleDateString([], { weekday: small ? 'narrow' : 'short' })));
    for (let w = 0; w < weeks; w++) {
      const row = addDays(start, w * 7), mid = thursday(row), wk = weekName(mid), hasWeek = this.has.has(`${JOURNAL}/${wk}`);
      cells.push(h('button', { type: 'button', cls: `week${hasWeek ? ' has' : ''}`, title: `${hasWeek ? 'Open' : 'Start'} the note for ${wk}`, onclick: () => this.o.openWeek(addDays(mid, -3)) }, wk.slice(5)));
      for (let i = 0; i < 7; i++) {
        const d = addDays(row, i), name = dayName(d), path = `${JOURNAL}/${name}`, has = this.has.has(path), due = this.due.get(name), pic = h('div', { cls: 'pic-slot' });
        if (has && !small) jobs.push([path, pic]);
        cells.push(h('button', { type: 'button', cls: `day${d.getMonth() === m ? '' : ' other'}${has ? ' has' : ''}`, 'aria-current': name === today ? 'date' : undefined,
          'aria-label': `${d.toLocaleDateString([], { dateStyle: 'full' })}${has ? ', has a note' : ''}${due ? `, ${due} due` : ''}`, onclick: () => this.o.open(d) }, h('b', {}, String(d.getDate())), !!due && h('small', { title: 'Open tasks due' }, String(due)), pic));
      }
    }
    this.el.replaceChildren(h('div', {}, h('header', {}, h('h1', {}, first.toLocaleDateString([], { month: small ? 'short' : 'long', year: 'numeric' })),
      iconBtn('prev', 'Earlier month', () => this.move(-1)), h('button', { type: 'button', cls: 'txt', onclick: () => { this.month = new Date(); this.draw(); } }, small ? 'Today' : 'This month'), iconBtn('next', 'Later month', () => this.move(1)), small && iconBtn('fit', 'The whole month, with a picture of each day', () => this.o.small!())), h('div', { cls: 'month' }, ...cells)));
    void (async () => { for (const [path, slot] of jobs) { if (id !== this.run) return; const c = await this.o.thumb(path).catch(() => null); if (c && id === this.run) slot.replaceChildren(c); } })();
  }
}
