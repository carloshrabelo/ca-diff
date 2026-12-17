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
// a map of the changed pixels, in green on white (diff.jpg), the same pixels on
// a transparent ground for the report (marks.png) and, for a merge request, B
// greyed and lightened with the changed pixels in red (with_diff.jpg), for
// each story that differs, or the one image of a snapshot only one run has.
// The report shows A and B side by side, in a swipe or as an onion skin. The folder records
// when it was made in .ca-diff-created, as capture does for a run.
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
import { reportHtml } from './report/report.mjs';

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
// Noise: a pixel whose channels differ by TOLERANCE or less counts as the same,
// and a snapshot with fewer than MIN_PIXELS changed pixels as unchanged
const TOLERANCE = Number(env.CA_DIFF_TOLERANCE || 0);
const MIN_PIXELS = Number(env.CA_DIFF_MIN_PIXELS || 0);
// The colour of the changed pixels in the maps (#00c853)
const MARK = [0, 200, 83];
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
  // Only in one run (a snapshot added or removed): the report shows it alone
  if (!fs.existsSync(a) || !fs.existsSync(b)) {
    const [only, run] = fs.existsSync(a) ? ['a', runA] : ['b', runB];
    fs.mkdirSync(path.join(report, name));
    fs.copyFileSync(path.join(runDir(run), 'images', `${name}.jpg`), path.join(report, name, `${only}.jpg`));
    rows.push({ name, only, note: `only in ${run}` });
    continue;
  }
  const r = await page.evaluate(
    async ([x, y, quality, MARK, TOLERANCE]) => {
      const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
      const [ia, ib] = await Promise.all([load(x), load(y)]);
      if (ia.width !== ib.width || ia.height !== ib.height)
        return { note: `size ${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
      const data = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
      const [da, db] = [data(ia), data(ib)];
      // map: the changed pixels in green on white; marks: the same pixels on
      // a transparent ground, which the report lays over B
      const marks = new ImageData(ia.width, ia.height);
      // withDiff, for a merge request: B greyed and lightened, the changed
      // pixels in red
      const withDiff = new ImageData(new Uint8ClampedArray(db.data), ia.width, ia.height);
      let diff = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const d = Math.max(...[0, 1, 2].map((k) => Math.abs(da.data[i + k] - db.data[i + k])));
        if (d > TOLERANCE) {
          diff++;
          for (const img of [da, marks]) [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]] = [...MARK, 255];
          [withDiff.data[i], withDiff.data[i + 1], withDiff.data[i + 2]] = [255, 0, 0];
        }
        else {
          da.data[i] = da.data[i + 1] = da.data[i + 2] = 255;
          const g = ((db.data[i] + db.data[i + 1] + db.data[i + 2]) / 3) * 0.4 + 150;
          withDiff.data[i] = withDiff.data[i + 1] = withDiff.data[i + 2] = g;
        }
      }
      if (!diff) return { diff };
      const size = { w: ia.width, h: ia.height };
      const canvas = (img) => { const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height; c.getContext('2d').putImageData(img, 0, 0); return c; };
      return { diff, ...size, map: canvas(da).toDataURL('image/jpeg', quality), marks: canvas(marks).toDataURL('image/png'), withDiff: canvas(withDiff).toDataURL('image/jpeg', quality) };
    },
    [dataUrl(a), dataUrl(b), JPEG_QUALITY / 100, MARK, TOLERANCE]
  );
  // Under MIN_PIXELS: unchanged, with the count kept for the terminal
  if (r.diff && r.diff < MIN_PIXELS) {
    rows.push({ name, diff: 0, few: r.diff });
    continue;
  }
  if (r.map) {
    fs.mkdirSync(path.join(report, name));
    fs.writeFileSync(path.join(report, name, 'diff.jpg'), Buffer.from(r.map.split(',')[1], 'base64'));
    fs.writeFileSync(path.join(report, name, 'marks.png'), Buffer.from(r.marks.split(',')[1], 'base64'));
    fs.writeFileSync(path.join(report, name, 'with_diff.jpg'), Buffer.from(r.withDiff.split(',')[1], 'base64'));
    fs.copyFileSync(path.join(runDir(runA), 'images', `${name}.jpg`), path.join(report, name, 'a.jpg'));
    fs.copyFileSync(path.join(runDir(runB), 'images', `${name}.jpg`), path.join(report, name, 'b.jpg'));
  }
  rows.push({ name, diff: r.diff, note: r.note, w: r.w, h: r.h });
}
await browser.close();

const changed = rows.filter((r) => r.diff || r.note);
const created = new Date();
fs.writeFileSync(
  path.join(report, '.ca-diff-created'),
  `${Math.floor(created / 1000)} ${created.toISOString().replace(/\.\d+Z$/, 'Z')}\n`
);
fs.writeFileSync(
  path.join(report, 'report.html'),
  reportHtml({ runA, runB, rows, created, css: env.CA_DIFF_REPORT_CSS, theme: env.CA_DIFF_THEME || 'mochi', palette: env.CA_DIFF_PALETTE || 'blue', warn: (m) => console.error(warn(m)) })
);
for (const r of rows)
  console.log(
    `${r.diff || r.note ? r.name : skip(r.name)}: ${
      r.note ? paint(side(r.note.replace('only in ', '')))(r.note) : r.diff ? warn(`${r.diff} pixels differ`) : r.few ? skip(`same (${r.few} pixels, under CA_DIFF_MIN_PIXELS)`) : skip('same')
    }`
  );
// file:// links: Cmd-click in Terminal or iTerm opens the report in the browser
// and the folder in Finder
const link = (file) => pathToFileURL(file).href;
console.log(`\n${(changed.length ? warn : ok)(`${changed.length} of ${rows.length} differ.`)}`);
console.log(`Report: ${link(path.join(report, 'report.html'))}`);
console.log(`Folder: ${link(report)}/`);
