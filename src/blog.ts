/** The blog: its posts in a list, one of them open with its properties, its text and how it will read. */
import { isMap, isScalar, isSeq, parseDocument, Scalar, type Document } from 'yaml';
import { api, ApiError } from './api.ts';
import { ask, h, icon, iconBtn, toast } from './dom.ts';
import { Editor } from './editor.ts';
import { FRONT } from './links.ts';
import { browse, confirmBox } from './settings.ts';
import type { BlogPost, BlogState } from './types.ts';

export interface BlogHooks {
  render(md: string): HTMLElement;
  rich(html: string): Promise<string>;
  fail(e: unknown): void;
}
interface Open { file: string; mtime: number; doc: Document | null; /** The properties as text, where they cannot be read as a list. */ raw: string; dirty: boolean; fresh: boolean; stuck: boolean }
type Show = 'write' | 'both' | 'read';
type Filter = 'all' | 'drafts' | 'out' | 'changed';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const slug = (title: string) => title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ő/gi, 'o').replace(/ű/gi, 'u').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
const countWords = (md: string) => md.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
export const minutes = (md: string) => `${Math.max(1, Math.round(countWords(md) / 220))} min`;
/** Split a post into its properties and its text. */
export function splitPost(md: string): { front: string; body: string } {
  const m = FRONT.exec(md);
  return m ? { front: m[0].replace(/^---\r?\n/, '').replace(/---[^\S\n]*(?:\r?\n|$)$/, ''), body: md.slice(m[0].length).replace(/^\r?\n/, '') } : { front: '', body: md };
}
export const joinPost = (front: string, body: string) => `---\n${front.replace(/\s*$/, '')}\n---\n\n${body.replace(/^\n+/, '')}`;
/** Which of several names for one thing a post uses, such as `pubDate` or `date`. */
const keyOf = (doc: Document, names: string[]) => names.find(n => doc.has(n)) ?? names[0];
/** Write a value the way the post writes its others: in double quotes where it does that. */
export function put(doc: Document, key: string, value: string | boolean | string[] | undefined) {
  if (value === undefined || value === '' || (Array.isArray(value) && !value.length && !doc.has(key))) { doc.delete(key); return; }
  const quoted = isMap(doc.contents) && doc.contents.items.some(p => isScalar(p.value) && p.value.type === Scalar.QUOTE_DOUBLE);
  const text = (s: string) => { const n = new Scalar(s); if (quoted && !/^\d{4}-\d{2}-\d{2}$/.test(s)) n.type = Scalar.QUOTE_DOUBLE; return n; };
  if (typeof value === 'boolean') doc.set(key, value);
  else if (typeof value === 'string') doc.set(key, text(value));
  else { const seq = doc.createNode(value); if (isSeq(seq)) { seq.flow = true; seq.items = value.map(text); } doc.set(key, seq); }
}
const str = (doc: Document, key: string) => { const v = doc.get(key); return v instanceof Date ? v.toISOString().slice(0, 10) : v === undefined || v === null ? '' : Array.isArray(v) ? v.join(', ') : String(v); };
const listOf = (doc: Document, key: string): string[] => { const v = doc.toJS()?.[key]; return Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[,\s]+/).filter(Boolean) : []; };

export class BlogView {
  el = h('section', { cls: 'blog', 'aria-label': 'Blog' });
  private k: BlogHooks;
  private state: BlogState | null = null;
  private open: Open | null = null;
  private editor: Editor;
  private preview = h('div', { cls: 'blog-read md' });
  private status = h('span', { cls: 'muted blog-status', role: 'status' });
  private timer = 0; private drawTimer = 0; private run = 0;
  private show: Show = (localStorage.getItem('inkmap.blog.show') as Show) || 'both';
  private filter: Filter = 'all'; private find = '';
  private pics = new Map<string, Promise<string | null>>();
  private handMinutes = false;
  constructor(k: BlogHooks) {
    this.k = k;
    this.editor = new Editor({ grammar: { may: () => false, check: async t => t, failed: () => {} }, rich: k.rich, icons: () => [], typed: () => {}, open: () => {}, notes: () => [], tags: () => this.all('tags'),
      change: () => this.changed(), upload: async f => (await api.blogAddPicture(f).catch(e => { k.fail(e); throw e; })).src });
    this.el.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void this.save(); } });
  }
  /** Every value posts use for a property, the most used first. */
  private all(key: 'tags' | 'category'): string[] {
    const n = new Map<string, number>();
    for (const p of this.state?.posts ?? []) for (const v of key === 'tags' ? p.tags : [p.category]) if (v) n.set(v, (n.get(v) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  }
  async load() {
    try { this.state = await api.blog(); } catch (e) { this.state = null; this.el.replaceChildren(h('div', { cls: 'blog-empty' }, h('h1', {}, 'Blog'), h('p', {}, e instanceof ApiError && e.status === 403 ? 'The blog is written on the computer where InkMap runs. Open InkMap there.' : (e as Error).message))); return; }
    if (this.open && !this.state.posts.some(p => p.file === this.open!.file) && !this.open.dirty) this.open = null;
    this.draw();
  }
  /** Save what is open before the view is left. False if that failed and the writing would be lost. */
  async leave(): Promise<boolean> { clearTimeout(this.timer); return !this.open?.dirty || this.save(); }

  // ---- the whole view ------------------------------------------------------
  private draw() {
    const s = this.state;
    if (!s) return;
    if (!s.dir) {
      this.el.replaceChildren(h('div', { cls: 'blog-empty' }, icon('blog'), h('h1', {}, 'Write your blog here'), h('p', {}, 'Choose the folder of your blog: the repository of an Astro, Hugo, Jekyll or Eleventy site, or any folder of Markdown posts. InkMap finds the posts in it, and writes them where your site expects them.'),
        h('button', { type: 'button', cls: 'primary', onclick: () => void this.choose() }, icon('folder'), 'Browse…')));
      return;
    }
    this.el.replaceChildren(this.bar(), h('div', { cls: 'blog-body' }, this.list(), this.post()));
  }
  private bar(): HTMLElement {
    const s = this.state!, g = s.git, changed = g?.posts.length ?? 0;
    return h('header', { cls: 'blog-bar' }, h('h1', {}, 'Blog'), h('button', { type: 'button', cls: 'txt blog-dir', title: `${s.dir}\nChoose another folder`, onclick: () => void this.choose() }, icon('folder'), h('span', {}, s.dir.split(/[\\/]/).pop()!, s.at && h('small', {}, ` / ${s.at}`))),
      h('span', { cls: 'grow' }),
      g ? h('span', { cls: 'muted blog-git' }, g.error ?? `${g.branch || 'no branch'} · ${changed ? `${changed} ${changed === 1 ? 'post' : 'posts'} changed` : 'nothing to commit'}${g.ahead ? ` · ${g.ahead} to send` : ''}`) : h('span', { cls: 'muted blog-git' }, 'Not a Git repository'),
      g && h('button', { type: 'button', cls: 'txt', disabled: !g.changed.length, title: 'Record the changed posts and their pictures in Git', onclick: () => void this.commit() }, 'Commit…'),
      g?.remote && h('button', { type: 'button', cls: 'txt', disabled: !g.ahead, title: 'Send the commits to where the repository comes from. A site that builds on push is published by this.', onclick: () => void this.push() }, 'Publish…'),
      h('button', { type: 'button', cls: 'primary', onclick: () => void this.create() }, icon('plus'), 'New post'));
  }
  private list(): HTMLElement {
    const s = this.state!, changed = new Set(s.git?.posts ?? []), q = this.find.trim().toLowerCase(), count = { all: s.posts.length, drafts: s.posts.filter(p => p.draft).length, out: s.posts.filter(p => !p.draft).length, changed: s.posts.filter(p => changed.has(p.file)).length };
    const rows = s.posts.filter(p => (this.filter === 'all' || (this.filter === 'drafts' ? p.draft : this.filter === 'out' ? !p.draft : changed.has(p.file))) && (!q || `${p.title} ${p.description} ${p.category} ${p.tags.join(' ')}`.toLowerCase().includes(q)));
    const search = h('input', { type: 'search', placeholder: 'Find a post', value: this.find, 'aria-label': 'Find a post', oninput: () => { this.find = search.value; clearTimeout(this.drawTimer); this.drawTimer = window.setTimeout(() => { const at = search.selectionStart; this.draw(); const again = this.el.querySelector<HTMLInputElement>('.blog-list input'); again?.focus(); again?.setSelectionRange(at, at); }, 150); } });
    const chip = (f: Filter, label: string) => h('button', { type: 'button', 'aria-pressed': String(this.filter === f), onclick: () => { this.filter = f; this.draw(); } }, label, h('small', {}, String(count[f])));
    const row = (p: BlogPost) => h('button', { type: 'button', cls: 'blog-row', 'aria-current': this.open?.file === p.file ? 'true' : undefined, onclick: () => void this.openPost(p.file) },
      h('b', {}, p.title), h('span', { cls: 'muted' }, [p.date || 'no date', p.category, `${p.words} words`].filter(Boolean).join(' · ')),
      h('span', { cls: 'blog-flags' }, p.draft && h('i', { cls: 'draft' }, 'Draft'), p.featured && h('i', {}, 'Featured'), changed.has(p.file) && h('i', { cls: 'changed', title: 'Changed since the last commit' }, 'Changed'), p.bad && h('i', { cls: 'bad', title: 'Its properties could not be read' }, 'Check properties')));
    return h('aside', { cls: 'blog-list' }, search, h('div', { cls: 'blog-chips', role: 'group', 'aria-label': 'Which posts' }, chip('all', 'All'), chip('drafts', 'Drafts'), chip('out', 'Published'), ...(s.git ? [chip('changed', 'Changed')] : [])),
      h('nav', { 'aria-label': 'Posts' }, ...(rows.length ? rows.map(row) : [h('p', { cls: 'muted' }, s.posts.length ? 'No post fits.' : 'No posts yet. Begin with “New post”.')])));
  }
  private post(): HTMLElement {
    const o = this.open;
    if (!o) return h('div', { cls: 'blog-post none' }, h('p', { cls: 'muted' }, 'Choose a post on the left, or begin a new one.'));
    const seg = h('div', { cls: 'blog-show', role: 'group', 'aria-label': 'What is shown' }, ...([['write', 'Write'], ['both', 'Both'], ['read', 'Preview']] as [Show, string][]).map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(this.show === v), onclick: () => { this.show = v; localStorage.setItem('inkmap.blog.show', v); this.draw(); } }, label)));
    const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = pick.files?.[0]; pick.value = ''; if (!f) return; try { const { src } = await api.blogAddPicture(f); this.editor.block(`![${f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')}](${src})`); } catch (e) { this.k.fail(e); } } });
    const tools = h('div', { cls: 'blog-tools' }, seg, h('button', { type: 'button', cls: 'txt', onclick: () => pick.click() }, icon('image'), 'Add a picture'), pick, h('span', { cls: 'grow' }), this.status, iconBtn('close', 'Close this post', () => void this.close()));
    const panes = h('div', { cls: `blog-panes ${this.show}` }, this.show !== 'read' && h('div', { cls: 'blog-write' }, this.editor.view.dom), this.show !== 'write' && this.preview);
    if (this.show !== 'write') this.drawPreview();
    return h('div', { cls: 'blog-post' }, this.props(o), tools, panes);
  }
  /** The properties of the open post as fields. */
  private props(o: Open): HTMLElement {
    const doc = o.doc;
    if (!doc) {
      const ta = h('textarea', { cls: 'blog-raw', spellcheck: 'false', 'aria-label': 'Properties as text', oninput: () => { o.raw = ta.value; this.changed(); } }); ta.value = o.raw;
      return h('div', { cls: 'blog-props' }, h('p', { cls: 'error' }, 'The properties of this post are not written as InkMap can show them in fields, so they are text here.'), ta);
    }
    const date = keyOf(doc, ['pubDate', 'date']), desc = keyOf(doc, ['description', 'summary', 'excerpt']), cat = keyOf(doc, ['category', 'categories']);
    const set = (key: string, v: string | boolean | string[] | undefined) => { put(doc, key, v); this.changed(); };
    const field = (label: string, input: HTMLElement, cls = '') => h('label', { cls: `field ${cls}` }, h('span', {}, label), input);
    const text = (key: string, props: Record<string, unknown> = {}) => { const i = h('input', { type: 'text', value: str(doc, key), ...props, oninput: () => set(key, i.value.trim()) }); return i; };
    const check = (key: string, label: string, hint: string) => { const i = h('input', { type: 'checkbox', checked: doc.get(key) === true, onchange: () => { set(key, i.checked); this.drawSoon(); } }); return h('label', { cls: 'check', title: hint }, i, label); };
    const title = text('title', { placeholder: 'Title', cls: 'blog-title', 'aria-label': 'Title' }), about = h('textarea', { rows: 2, placeholder: 'One or two sentences for lists, search engines and shared links', oninput: () => set(desc, about.value.trim()) }); about.value = str(doc, desc);
    const day = h('input', { type: 'date', value: str(doc, date).slice(0, 10), oninput: () => set(date, day.value) }), up = h('input', { type: 'date', value: str(doc, 'updatedDate').slice(0, 10), oninput: () => set('updatedDate', up.value) });
    const cats = h('datalist', { id: 'blog-cats' }, ...this.all('category').map(c => h('option', { value: c })));
    const category = h('input', { type: 'text', list: 'blog-cats', value: Array.isArray(doc.toJS()?.[cat]) ? listOf(doc, cat)[0] ?? '' : str(doc, cat), oninput: () => set(cat, cat === 'categories' ? (category.value.trim() ? [category.value.trim()] : []) : category.value.trim()) });
    const tags = h('input', { type: 'text', value: listOf(doc, 'tags').join(', '), placeholder: 'Separated by commas', oninput: () => set('tags', tags.value.split(',').map(t => t.trim()).filter(Boolean)) });
    const used = this.all('tags').slice(0, 8), mins = h('input', { type: 'text', value: str(doc, 'readingTime'), placeholder: minutes(this.editor.text), oninput: () => { this.handMinutes = true; set('readingTime', mins.value.trim()); } });
    const more = h('details', { cls: 'blog-more', open: localStorage.getItem('inkmap.blog.props') !== '0', ontoggle: () => localStorage.setItem('inkmap.blog.props', more.open ? '1' : '0') }, h('summary', {}, 'Properties'), h('div', { cls: 'blog-fields' },
      field('Summary', about, 'wide'), field('Published on', day), doc.has('pubDate') || doc.has('updatedDate') ? field('Updated on', up) : null, field('Category', category), cats,
      field('Tags', tags, 'wide'), used.length > 0 && h('div', { cls: 'blog-tags wide' }, ...used.map(t => h('button', { type: 'button', cls: 'txt', onclick: () => { const now = tags.value.split(',').map(x => x.trim()).filter(Boolean); if (!now.includes(t)) { tags.value = [...now, t].join(', '); set('tags', [...now, t]); } } }, t))),
      doc.has('readingTime') || this.keys.has('readingTime') ? field('Reading time', mins) : null,
      h('div', { cls: 'blog-checks' }, check('draft', 'Draft', 'A draft is left out when the site is built'), this.keys.has('featured') || doc.has('featured') ? check('featured', 'Featured', 'Shown first on the site') : null, h('small', { cls: 'muted' }, o.file))));
    return h('div', { cls: 'blog-props' }, title, more);
  }
  /** The names of properties the posts of this blog use, from its newest post. */
  private keys = new Set<string>();

  // ---- one post ------------------------------------------------------------
  private async openPost(file: string) {
    if (this.open?.file === file) return;
    if (!(await this.leave())) return;
    const id = ++this.run;
    try {
      const { md, mtime } = await api.blogPost(file);
      if (id !== this.run) return;
      this.take(file, md, mtime, false);
    } catch (e) { this.k.fail(e); }
  }
  private take(file: string, md: string, mtime: number, fresh: boolean) {
    const { front, body } = splitPost(md);
    let doc: Document | null = parseDocument(front);
    if (doc.errors.length || (doc.contents !== null && !isMap(doc.contents))) doc = null;
    this.open = { file, mtime, doc, raw: front, dirty: fresh, fresh, stuck: false }; this.handMinutes = !fresh;
    if (doc && isMap(doc.contents)) for (const p of doc.contents.items) if (isScalar(p.key)) this.keys.add(String(p.key.value));
    this.editor.load(body); this.status.textContent = fresh ? 'Not saved yet' : ''; this.draw();
    if (fresh) (this.el.querySelector('.blog-title') as HTMLInputElement | null)?.select();
  }
  private text(): string {
    const o = this.open!, body = this.editor.text;
    if (o.doc && o.fresh && !this.handMinutes && o.doc.has('readingTime')) put(o.doc, 'readingTime', minutes(body));
    return joinPost(o.doc ? o.doc.toString({ lineWidth: 0, flowCollectionPadding: false }) : o.raw, body);
  }
  private changed() {
    const o = this.open; if (!o) return;
    o.dirty = true; this.status.textContent = o.stuck ? this.status.textContent : 'Not saved yet';
    clearTimeout(this.timer); if (!o.stuck) this.timer = window.setTimeout(() => void this.save(), 1500);
    this.drawSoon();
  }
  private drawSoon() { clearTimeout(this.drawTimer); this.drawTimer = window.setTimeout(() => { if (this.show !== 'write') this.drawPreview(); }, 250); }
  private async save(): Promise<boolean> {
    const o = this.open; clearTimeout(this.timer);
    if (!o || !o.dirty) return true;
    const md = this.text(); o.dirty = false; this.status.textContent = 'Saving…';
    try {
      const r = await api.blogSave(o.file, md, o.fresh ? undefined : o.mtime, o.fresh);
      o.mtime = r.mtime; o.fresh = false; o.stuck = false;
      if (this.open === o && !o.dirty) this.status.textContent = 'Saved';
      void this.refresh();
      return true;
    } catch (e) {
      o.dirty = true; o.stuck = true;
      if (this.open === o) { this.status.textContent = `Not saved: ${(e as Error).message}`; this.status.classList.add('error'); }
      return false;
    }
  }
  /** Bring the list up to date without touching the open post. */
  private async refresh() {
    try { this.state = await api.blog(); } catch { return; }
    const list = this.el.querySelector('.blog-list'), bar = this.el.querySelector('.blog-bar');
    // Only the list and the bar are drawn again: the fields being written in stay as they are.
    if (list && bar && this.state.dir && !list.contains(document.activeElement)) { list.replaceWith(this.list()); bar.replaceWith(this.bar()); }
  }
  private async close() { if (await this.leave()) { this.open = null; this.status.classList.remove('error'); this.draw(); } }
  private drawPreview() {
    const o = this.open; if (!o) return;
    const doc = o.doc, title = doc ? str(doc, 'title') : '', about = doc ? str(doc, keyOf(doc, ['description', 'summary', 'excerpt'])) : '', body = this.k.render(this.editor.text), top = this.preview.scrollTop;
    for (const im of body.querySelectorAll('img')) {
      const raw = im.getAttribute('src') ?? '', src = raw.startsWith('/vault/') ? raw.slice(7) : raw;
      if (/^(https?:|data:|blob:)/i.test(src)) continue;
      im.removeAttribute('src');
      let got = this.pics.get(src);
      if (!got) this.pics.set(src, (got = api.blogPicture(src).then(r => (r.data ? `data:${r.type};base64,${r.data}` : null), () => null)));
      void got.then(url => { if (url) im.src = url; else { im.alt = `Picture not found: ${src}`; im.classList.add('missing'); } });
    }
    this.preview.replaceChildren(h('header', {}, h('p', { cls: 'muted' }, [doc && str(doc, keyOf(doc, ['category', 'categories'])), doc && str(doc, keyOf(doc, ['pubDate', 'date'])).slice(0, 10), doc?.get('draft') === true && 'Draft', minutes(this.editor.text)].filter(Boolean).join(' · ')), h('h1', {}, title || 'Untitled'), about && h('p', { cls: 'lead' }, about)), body);
    this.preview.scrollTop = top;
  }

  // ---- the blog as a whole ---------------------------------------------------
  private async choose() {
    if (!(await this.leave())) return;
    const dir = await browse({ title: 'Folder of your blog', start: this.state?.dir, about: 'Choose the folder of the site, usually its Git repository. InkMap looks for the posts inside it.' });
    if (dir === null) return;
    try { this.state = await api.blogDir(dir); this.open = null; this.keys.clear(); this.pics.clear(); this.draw(); } catch (e) { this.k.fail(e); }
  }
  private async create() {
    const s = this.state; if (!s || !(await this.leave())) return;
    const title = (await ask({ title: 'Title of the new post', placeholder: 'It can be changed later', ok: 'Begin' }))?.trim();
    if (!title) return;
    // A new post has the properties the newest one has, so that the site accepts it.
    const newest = s.posts.find(p => !p.bad);
    let doc = parseDocument('');
    if (newest) try { const d = parseDocument(splitPost((await api.blogPost(newest.file)).md).front); if (!d.errors.length && isMap(d.contents)) doc = d; } catch { /* then a plain one */ }
    const had = isMap(doc.contents) ? doc.contents.items.map(p => String(isScalar(p.key) ? p.key.value : '')) : [], date = had.includes('date') && !had.includes('pubDate') ? 'date' : 'pubDate', jekyll = /(^|\/)_posts$/.test(s.at);
    for (const k of had) if (!['title', 'description', 'summary', 'excerpt', date, 'category', 'categories', 'tags', 'draft', 'featured', 'readingTime', 'layout', 'author'].includes(k)) doc.delete(k);
    put(doc, 'title', title); put(doc, had.find(k => ['description', 'summary', 'excerpt'].includes(k)) ?? 'description', ' '); put(doc, date, today());
    if (had.includes('category')) put(doc, 'category', newest?.category ?? ''); if (had.includes('tags') || !newest) doc.set('tags', doc.createNode([], { flow: true }));
    doc.delete('updatedDate'); if (had.includes('featured')) doc.set('featured', false); if (!jekyll) doc.set('draft', true); if (had.includes('readingTime')) put(doc, 'readingTime', '1 min');
    const base = (jekyll ? `${today()}-` : '') + (slug(title) || 'post'), taken = new Set(s.posts.map(p => p.file.toLowerCase())), ext = newest?.file.split('.').pop() ?? 'md';
    let file = `${base}.${ext}`; for (let n = 2; taken.has(file.toLowerCase()); n++) file = `${base}-${n}.${ext}`;
    this.take(file, joinPost(doc.toString({ lineWidth: 0, flowCollectionPadding: false }).replace(/: " "$/m, ': ""'), ''), 0, true);
    if (await this.save()) this.draw();
  }
  private async commit() {
    const g = this.state?.git; if (!g || !(await this.leave())) return;
    const one = g.posts.length === 1 ? this.state!.posts.find(p => p.file === g.posts[0]) : undefined;
    const message = await ask({ title: `Commit ${g.posts.length || g.changed.length} changed ${g.posts.length === 1 ? 'post' : 'files'}`, value: one ? `${one.draft ? 'Draft' : 'Post'}: ${one.title}` : 'Update the blog', ok: 'Commit' });
    if (!message?.trim()) return;
    try { this.state = await api.blogCommit(message.trim()); this.draw(); toast('Committed. “Publish…” sends it to the site.'); } catch (e) { this.k.fail(e); }
  }
  private async push() {
    const g = this.state?.git; if (!g) return;
    if (!(await confirmBox('Publish the blog?', `${g.ahead} ${g.ahead === 1 ? 'commit is' : 'commits are'} sent from the branch ${g.branch || '(none)'} to where the repository comes from. If the site is built from it, what you committed becomes public; drafts stay out as long as they are marked as drafts.`, 'Publish', false))) return;
    try { toast('Sending…'); this.state = await api.blogPush(); this.draw(); toast('Sent. The site is built from it now, if it is set up to.'); } catch (e) { this.k.fail(e); }
  }
}
