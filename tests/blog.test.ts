import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { parseDocument } from 'yaml';
import { Blog, describe } from '../server/blog.ts';
import { joinPost, minutes, put, slug, splitPost } from '../src/blog.ts';

const tmp = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-blog-'));
after(() => fs.rm(tmp, { recursive: true, force: true }));
const POST = '---\ntitle: "First post"\ndescription: "About it."\npubDate: 2026-06-28\ncategory: "Practice"\ntags: ["a", "b"]\nreadingTime: "5 min"\n---\n\nHello *there*.\n';
const site = async (name: string, files: Record<string, string>) => { const root = path.join(tmp, name); for (const [f, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(root, f)), { recursive: true }); await fs.writeFile(path.join(root, f), text); } return root; };
const git = (root: string, ...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8' });

test('a post is described by its properties, whatever generator it is written for', () => {
  const a = describe('first.md', POST, 5);
  assert.deepEqual({ ...a, mtime: 0 }, { file: 'first.md', title: 'First post', description: 'About it.', date: '2026-06-28', category: 'Practice', tags: ['a', 'b'], draft: false, featured: false, words: 2, mtime: 0 });
  const j = describe('2024-06-22-Add_new_SOC.md', '---\nlayout: post\ncategories: [soc, zephyr]\ntags: one two\npublished: false\n---\ntext here now', 1);
  assert.equal(j.title, 'Add new SOC'); assert.equal(j.date, '2024-06-22'); assert.equal(j.category, 'soc'); assert.deepEqual(j.tags, ['one', 'two']); assert.equal(j.draft, true); assert.equal(j.words, 3);
  assert.equal(describe('x.md', '---\ntitle: [unclosed\n---\nbody', 1).bad, true); assert.equal(describe('x.md', 'no properties', 1).title, 'x');
  assert.equal(describe('h.md', '---\ntitle: T\ndate: 2025-01-02T10:00:00Z\ndraft: true\n---\n', 1).date, '2025-01-02');
});
test('the posts are found where the site keeps them, and listed newest first', async () => {
  const root = await site('astro', { 'src/content/blog/first.md': POST, 'src/content/blog/later.md': POST.replace('2026-06-28', '2026-07-01').replace('First post', 'Later'), 'src/content/blog/deep/draft.mdx': POST.replace('pubDate: 2026-06-28\n', 'draft: true\n'), 'README.md': '# readme', 'public/img/x.txt': '' });
  const b = new Blog(path.join(tmp, 'astro.json'));
  assert.equal((await b.state()).dir, '');
  await assert.rejects(b.choose('relative'), /whole path/); await assert.rejects(b.choose(path.join(tmp, 'nope')), /no such folder/);
  const s = await b.choose(root);
  assert.equal(s.at, 'src/content/blog'); assert.deepEqual(s.posts.map(p => p.file), ['deep/draft.mdx', 'later.md', 'first.md']); assert.equal(s.git, null); assert.equal(s.pictures, '/img');
  const again = new Blog(path.join(tmp, 'astro.json')); await again.load(); assert.equal((await again.state()).posts.length, 3, 'the choice is remembered');
  const plain = await site('plain', { 'one.md': POST, 'notes.md': 'no front matter' });
  assert.deepEqual((await new Blog(path.join(tmp, 'plain.json')).choose(plain)).posts.map(p => p.file), ['one.md']);
  assert.equal((await new Blog(path.join(tmp, 'jekyll.json')).choose(await site('jekyll', { '_posts/2024-06-22-a.md': '---\nlayout: post\n---\nx' }))).at, '_posts');
});
test('a post is written only inside the blog, and never over a change made elsewhere', async () => {
  const root = await site('write', { 'src/content/blog/first.md': POST }), b = new Blog(path.join(tmp, 'write.json')); await b.choose(root);
  const full = path.join(root, 'src/content/blog/first.md'); await fs.chmod(full, 0o755);
  const { md, mtime } = await b.read('first.md'); assert.equal(md, POST);
  const saved = await b.write('first.md', md + 'more\n', mtime);
  assert.equal(await fs.readFile(full, 'utf8'), POST + 'more\n'); assert.equal((await fs.stat(full)).mode & 0o777, 0o755, 'its permissions are kept');
  await fs.writeFile(full, 'changed elsewhere'); await fs.utimes(full, new Date(), new Date(Date.now() + 5000));
  await assert.rejects(b.write('first.md', 'mine', saved.mtime), /changed by another program/); assert.equal(await fs.readFile(full, 'utf8'), 'changed elsewhere');
  await assert.rejects(b.write('first.md', 'x', undefined, true), /already/);
  await b.write('sub/new-post.md', POST, undefined, true); assert.equal(await fs.readFile(path.join(root, 'src/content/blog/sub/new-post.md'), 'utf8'), POST);
  for (const bad of ['../../x.md', '/etc/x.md', 'a/../../x.md', 'x.txt', '.hidden.md', 'a\\..\\..\\x.md', '', 'x.md/']) await assert.rejects(b.write(bad, 'x', undefined, true), /plain name|outside/, bad);
  await assert.rejects(b.read('gone.md'), /no longer there/); await assert.rejects(b.write('y.md', 5 as never, undefined), /Invalid post/);
  await assert.rejects(new Blog(path.join(tmp, 'none.json')).read('x.md'), /Choose the folder/);
});
test('pictures go where the site serves them and come back for the preview', async () => {
  const root = await site('pics', { 'src/content/blog/first.md': POST, 'public/img/.keep': '' }), b = new Blog(path.join(tmp, 'pics.json')); await b.choose(root);
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  assert.deepEqual(await b.addPicture('Mérő ábra 1.PNG', png), { src: '/img/blog/mero-abra-1.png' }); assert.deepEqual(await b.addPicture('Mérő ábra 1.PNG', png), { src: '/img/blog/mero-abra-1-2.png' });
  assert.deepEqual(await fs.readFile(path.join(root, 'public/img/blog/mero-abra-1.png')), png);
  await assert.rejects(b.addPicture('run.sh', png), /PNG, JPEG/); await assert.rejects(b.addPicture('a.png', Buffer.alloc(0)), /empty/);
  assert.deepEqual(await b.picture('/img/blog/mero-abra-1.png'), { type: 'image/png', data: png.toString('base64') });
  for (const bad of ['/img/blog/none.png', '../../../etc/passwd', '/../../x.png', 'https://example.org/a.png', '/img/blog/first.md']) assert.equal(await b.picture(bad), null, bad);
  const beside = await site('beside', { 'a.md': POST }), c = new Blog(path.join(tmp, 'beside.json')); await c.choose(beside);
  assert.deepEqual(await c.addPicture('x.webp', png), { src: './images/blog/x.webp' }); assert.equal((await c.picture('./images/blog/x.webp'))?.type, 'image/webp');
});
test('a commit takes the posts and their pictures, and leaves other work alone', async () => {
  const root = await site('git', { 'src/content/blog/first.md': POST, 'astro.config.mjs': 'export default {}', 'public/img/.keep': '' });
  git(root, 'init', '-q', '-b', 'main'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'start');
  const b = new Blog(path.join(tmp, 'git.json')); let s = await b.choose(root);
  assert.deepEqual(s.git, { root, branch: 'main', changed: [], posts: [], ahead: 0, remote: false });
  await assert.rejects(b.commit('nothing'), /Nothing has changed/);
  await b.write('second.md', POST, undefined, true); await b.write('first.md', POST + 'x\n', undefined); await b.addPicture('p.png', Buffer.from('89504e47', 'hex')); await fs.writeFile(path.join(root, 'astro.config.mjs'), 'export default { other: 1 }');
  s = await b.state(); assert.deepEqual(s.git!.posts.sort(), ['first.md', 'second.md']); assert.equal(s.git!.changed.length, 4);
  await assert.rejects(b.commit('  '), /few words/);
  s = await b.commit('Post: second'); assert.deepEqual(s.git!.posts, []); assert.deepEqual(s.git!.changed, ['astro.config.mjs'], 'work outside the posts is not committed');
  assert.equal(git(root, 'log', '-1', '--format=%s').trim(), 'Post: second'); assert.deepEqual(git(root, 'show', '--name-only', '--format=').trim().split('\n').sort(), ['public/img/blog/p.png', 'src/content/blog/first.md', 'src/content/blog/second.md']);
  await assert.rejects(b.push(), /could not push/);
  const origin = path.join(tmp, 'origin.git'); execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]); git(root, 'remote', 'add', 'origin', origin); git(root, 'push', '-q', '-u', 'origin', 'main');
  await b.write('first.md', POST + 'y\n', undefined); s = await b.commit('Edit'); assert.equal(s.git!.ahead, 1); assert.equal(s.git!.remote, true);
  s = await b.push(); assert.equal(s.git!.ahead, 0); assert.equal(execFileSync('git', ['-C', origin, 'log', '-1', '--format=%s'], { encoding: 'utf8' }).trim(), 'Edit');
  await assert.rejects(new Blog(path.join(tmp, 'plain2.json')).choose(await site('plain2', { 'a.md': POST })).then(() => { const c = new Blog(path.join(tmp, 'plain2.json')); return c.load().then(() => c.commit('x')); }), /not a Git repository/);
});
test('properties are changed in the way the post writes them, and the rest stays as it is', () => {
  const { front, body } = splitPost(POST); assert.equal(body, 'Hello *there*.\n'); assert.equal(joinPost(front, body), POST);
  const doc = parseDocument(front), out = () => doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  assert.equal(out(), front, 'reading and writing changes nothing');
  put(doc, 'title', 'New "title"'); put(doc, 'tags', ['a', 'b', 'c']); put(doc, 'draft', true); put(doc, 'pubDate', '2026-07-01'); put(doc, 'readingTime', '');
  assert.equal(out(), 'title: "New \\"title\\""\ndescription: "About it."\npubDate: 2026-07-01\ncategory: "Practice"\ntags: ["a", "b", "c"]\ndraft: true\n');
  const bare = parseDocument('title: Plain\n'); put(bare, 'category', 'Tools'); put(bare, 'tags', []); assert.equal(bare.toString(), 'title: Plain\ncategory: Tools\n');
  assert.deepEqual(splitPost('no front'), { front: '', body: 'no front' });
  assert.equal(slug('Mérés 20–80 kHz: gyors & ŐŰ!'), 'meres-20-80-khz-gyors-ou'); assert.equal(slug('  '), ''); assert.equal(minutes('word '.repeat(660)), '3 min'); assert.equal(minutes(''), '1 min');
});
