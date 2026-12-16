// Renders captured runs to images and compares them, like Chromatic would,
// but locally. ca-diff calls it with its configuration in CA_DIFF_* variables.
//
//   node lib/diff.mjs <run>                  images of one run
//   node lib/diff.mjs <runA> <runB> [filter] compare two runs
//
// A run is a folder ca-diff captured: a name under $CA_DIFF_OUT or a path.
// Rendering builds the run's archive Storybook (build-archive-storybook), opens
// each story in headless Chrome at CA_DIFF_VIEWPORT with reduced motion and
// writes <run>/images/<story>.jpg. It also keeps a lossless copy in <run>/.png,
// which the comparison reads, so a run is rendered once.
//
// The comparison writes $CA_DIFF_OUT/<runA>-vs-<runB>/report.html, with A, B
// and a map of the changed pixels in red over a greyed A for each story that
// differs.
//
// Needs Google Chrome (CA_DIFF_CHROME). Playwright and build-archive-storybook
// come from the tested repo's node_modules (CA_DIFF_REPO).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const REPO = env.CA_DIFF_REPO;
if (!REPO) {
  console.error('CA_DIFF_REPO is not set: run this through ca-diff');
  process.exit(1);
}
const OUT = env.CA_DIFF_OUT || path.join(HOME, 'out');
const CHROME =
  env.CA_DIFF_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [WIDTH, HEIGHT] = (env.CA_DIFF_VIEWPORT || '1920x1080').split('x').map(Number);
const JPEG_QUALITY = Number(env.CA_DIFF_JPEG_QUALITY || 90);
const SETTLE_MS = Number(env.CA_DIFF_SETTLE_MS || 1000);
const [, , runA, runB, filter] = process.argv;

// Colours as ca-diff decided (CA_DIFF_COLOR), else when writing to a terminal.
// Same roles and defaults as lib/ui.zsh; CA_DIFF_COLORS ("old=36:skip=90")
// changes them.
const COLOR = env.CA_DIFF_COLOR ? env.CA_DIFF_COLOR === '1' : process.stdout.isTTY && !env.NO_COLOR;
const COLORS = {
  old: '34', new: '35', tag: '36', ok: '32', warn: '33', fail: '1;31', skip: '2', step: '1',
  ...Object.fromEntries((env.CA_DIFF_COLORS || '').split(':').filter(Boolean).map((p) => p.split('='))),
};
const paint = (role) => (text) => (COLOR ? `\x1b[${COLORS[role]}m${text}\x1b[0m` : text);
const [ok, warn, skip, step] = ['ok', 'warn', 'skip', 'step'].map(paint);
const side = (run) => (run.startsWith('old') ? 'old' : run.startsWith('new') ? 'new' : 'tag');
const tag = (run) => paint(side(run))(run);
if (!runA) {
  console.error('usage: node lib/diff.mjs <run> | <runA> <runB> [story name filter]');
  process.exit(1);
}

// playwright-core from the repo: hoisted (npm, yarn) or in pnpm's store
const findPlaywright = () => {
  const require = createRequire(import.meta.url);
  try {
    return require.resolve('playwright-core', { paths: [REPO] });
  } catch {
    const pnpm = path.join(REPO, 'node_modules/.pnpm');
    const dir = fs.existsSync(pnpm) && fs.readdirSync(pnpm).find((d) => d.startsWith('playwright-core@'));
    if (!dir) throw new Error(`playwright-core is not installed in ${REPO}`);
    return path.join(pnpm, dir, 'node_modules/playwright-core');
  }
};
const { chromium } = createRequire(import.meta.url)(findPlaywright());

const runDir = (run) => (fs.existsSync(run) ? path.resolve(run) : path.join(OUT, run));
const fileName = (story) => story.replace(/[^a-z0-9]+/gi, '_');
const browser = await chromium.launch({ executablePath: CHROME, headless: true });

const serve = (root) =>
  new Promise((resolve) => {
    const server = http
      .createServer((req, res) => {
        let file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
        if (fs.existsSync(file) && fs.statSync(file).isDirectory())
          file = path.join(file, 'index.html');
        fs.readFile(file, (err, data) => {
          if (err) return res.writeHead(404).end();
          const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
            '.json': 'application/json', '.svg': 'image/svg+xml' }[path.extname(file)];
          res.writeHead(200, type ? { 'Content-Type': type } : {}).end(data);
        });
      })
      .listen(0, () => resolve(server));
  });

// Writes <run>/images/*.jpg and <run>/.png/*.png, once per run
const render = async (run) => {
  const dir = runDir(run);
  const pngDir = path.join(dir, '.png');
  if (fs.existsSync(pngDir)) return pngDir;
  if (!fs.existsSync(path.join(dir, 'archive')))
    throw new Error(`${dir} is not a ca-diff run (no archive/ folder)`);

  // build-archive-storybook reads <CHROMATIC_ARCHIVE_LOCATION>/chromatic-archives
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-diff-'));
  fs.symlinkSync(dir, path.join(tmp, 'chromatic-archives'));
  const sb = path.join(tmp, 'storybook');
  console.log(`${tag(run)}: ${step('building the archive Storybook…')}`);
  await promisify(execFile)('npx', ['build-archive-storybook', '-o', sb], {
    cwd: REPO,
    env: { ...process.env, CHROMATIC_ARCHIVE_LOCATION: tmp },
    maxBuffer: 64 * 1024 * 1024,
  });

  const server = await serve(sb);
  const index = JSON.parse(fs.readFileSync(path.join(sb, 'index.json'), 'utf8'));
  const stories = Object.values(index.entries).filter((e) => e.type === 'story');
  const imgDir = path.join(dir, 'images');
  fs.rmSync(imgDir, { recursive: true, force: true });
  fs.mkdirSync(imgDir);
  fs.mkdirSync(pngDir);
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const s of stories) {
    await page.goto(
      `http://localhost:${server.address().port}/iframe.html?id=${s.id}&viewMode=story`,
      { waitUntil: 'networkidle' }
    );
    await page.waitForTimeout(SETTLE_MS);
    const name = fileName(s.name);
    await page.screenshot({ path: path.join(pngDir, `${name}.png`) });
    await page.screenshot({
      path: path.join(imgDir, `${name}.jpg`),
      type: 'jpeg',
      quality: JPEG_QUALITY,
    });
  }
  await page.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${tag(run)}: ${ok(`${stories.length} images`)} in ${imgDir}`);
  return pngDir;
};

if (!runB) {
  await render(runA);
  await browser.close();
  process.exit(0);
}

// Both runs render at the same time, each in its own page
const [pngA, pngB] = await Promise.all([render(runA), render(runB)]);
const report = path.join(OUT, `${path.basename(runA)}-vs-${path.basename(runB)}`);
fs.rmSync(report, { recursive: true, force: true });
fs.mkdirSync(report, { recursive: true });

// Pixel comparison on the lossless copies, in the browser's canvas
const page = await browser.newPage();
const dataUrl = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
const rows = [];
const names = [...new Set([...fs.readdirSync(pngA), ...fs.readdirSync(pngB)])]
  .filter((f) => !filter || f.includes(fileName(filter)))
  .sort();
for (const file of names) {
  const [a, b] = [path.join(pngA, file), path.join(pngB, file)];
  const name = file.replace(/\.png$/, '');
  if (!fs.existsSync(a) || !fs.existsSync(b)) {
    rows.push({ name, note: fs.existsSync(a) ? `only in ${runA}` : `only in ${runB}` });
    continue;
  }
  const r = await page.evaluate(
    async ([x, y, quality]) => {
      const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
      const [ia, ib] = await Promise.all([load(x), load(y)]);
      if (ia.width !== ib.width || ia.height !== ib.height)
        return { note: `size ${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
      const data = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
      const [da, db] = [data(ia), data(ib)];
      let diff = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const d = Math.max(...[0, 1, 2].map((k) => Math.abs(da.data[i + k] - db.data[i + k])));
        if (d) { diff++; da.data[i] = 255; da.data[i + 1] = 0; da.data[i + 2] = 0; }
        else { const g = ((da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3) * 0.4 + 150; da.data[i] = da.data[i + 1] = da.data[i + 2] = g; }
      }
      if (!diff) return { diff };
      const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height;
      c.getContext('2d').putImageData(da, 0, 0);
      return { diff, map: c.toDataURL('image/jpeg', quality) };
    },
    [dataUrl(a), dataUrl(b), JPEG_QUALITY / 100]
  );
  if (r.map) {
    fs.mkdirSync(path.join(report, name));
    fs.writeFileSync(path.join(report, name, 'diff.jpg'), Buffer.from(r.map.split(',')[1], 'base64'));
    fs.copyFileSync(path.join(runDir(runA), 'images', `${name}.jpg`), path.join(report, name, 'a.jpg'));
    fs.copyFileSync(path.join(runDir(runB), 'images', `${name}.jpg`), path.join(report, name, 'b.jpg'));
  }
  rows.push({ name, diff: r.diff, note: r.note });
}
await browser.close();

const changed = rows.filter((r) => r.diff || r.note);
fs.writeFileSync(
  path.join(report, 'report.html'),
  `<!doctype html><meta charset="utf-8"><title>${runA} vs ${runB}</title>
<style>body{font:14px system-ui;margin:24px}figure{display:inline-block;margin:0 8px 0 0}img{width:600px;border:1px solid #ccc}h2{font-size:16px;margin-top:32px}</style>
<h1>${runA} vs ${runB}</h1><p>${changed.length} of ${rows.length} stories differ.</p>
${changed
  .map((r) => `<h2>${r.name}: ${r.note ?? `${r.diff} pixels differ`}</h2>${
    r.note ? '' : ['a', 'b', 'diff'].map((k) => `<figure><figcaption>${{ a: runA, b: runB, diff: 'changed pixels' }[k]}</figcaption><a href="${r.name}/${k}.jpg"><img src="${r.name}/${k}.jpg"></a></figure>`).join('')}`)
  .join('\n')}`
);
for (const r of rows)
  console.log(
    `${r.diff || r.note ? r.name : skip(r.name)}: ${
      r.note ? paint(side(r.note.replace('only in ', '')))(r.note) : r.diff ? warn(`${r.diff} pixels differ`) : skip('same')
    }`
  );
// file:// links: Cmd-click in Terminal or iTerm opens the report in the browser
// and the folder in Finder
const link = (file) => pathToFileURL(file).href;
console.log(`\n${(changed.length ? warn : ok)(`${changed.length} of ${rows.length} differ.`)}`);
console.log(`Report: ${link(path.join(report, 'report.html'))}`);
console.log(`Folder: ${link(report)}/`);
