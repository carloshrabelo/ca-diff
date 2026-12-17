# ca-diff

`ca-diff` shows what Chromatic would report for a change, without a Chromatic build and without spending snapshots. It runs an app's E2E on two versions of the code, renders the Chromatic snapshots it takes to JPEGs and compares them pixel by pixel. Use it to:

- check, before you push, whether a change alters any snapshot;
- tell a real change from noise (an animation, a loading state, a font);
- show a reviewer what changed, with pictures.

It works with apps whose Cypress E2E takes snapshots with [Chromatic's Cypress integration](https://www.chromatic.com/docs/cypress/), which writes archives that `build-archive-storybook` can turn into a Storybook.

Em português: [README-PT.md](README-PT.md).

## How it works

```mermaid
flowchart LR
  WT["checkouts<br/>(local, or a worktree per ref,<br/>set up one at a time)"]
  WT --> OB
  WT --> NB
  WT -.->|"ref unchanged:<br/>reuse its last run"| OR
  subgraph OLD["old version, on its own port"]
    direction LR
    OB["build"] --> OE["E2E<br/>(Chromatic archives)"] --> OR["render<br/>(1 JPEG per snapshot)"]
  end
  subgraph NEW["new version, on its own port"]
    direction LR
    NB["build"] --> NE["E2E<br/>(Chromatic archives)"] --> NR["render<br/>(1 JPEG per snapshot)"]
  end
  OR --> CMP["pixel-by-pixel<br/>comparison"]
  NR --> CMP
  CMP --> REP["report.html<br/>(opened in the browser)"]
```

The two versions run one after the other or, with `--parallel`, at the same time.

1. Each snapshot the E2E takes is written as a Chromatic archive in the app's `cypress/downloads/chromatic-archives`. The archives are JSON (the page's DOM), not images. `ca-diff` keeps that folder as a run.
2. It turns each run into a static Storybook with `build-archive-storybook`, the same tool Chromatic uses. Each snapshot becomes a story.
3. It opens each story in headless Chrome with reduced motion and saves a JPEG in `<run>/images/`. It also keeps a lossless copy in `<run>/.png/` for the comparison, so each run is rendered once.
4. It compares the two runs pixel by pixel, writes `report.html` and opens it.

The old and the new version each run in a checkout of their own:
- **`local`** is the repo's checkout as it is, uncommitted and untracked changes included.
- **A ref** (branch, tag or commit) runs in a git worktree, `<prefix>-old` or `<prefix>-new`. A branch is read from `origin` after a fetch, so `main` means `origin/main`. The worktree is made by the repo's own worktree script, if you set one, or by `git worktree add` and an install.

Each version serves its build on a port of its own: a worktree's, or for `local` the app's (a free one instead, with `CA_DIFF_PORT_SET`, when a dev server holds it). That is what lets them run in parallel. A ref whose commit, commands, env, spec and tag did not change since the last run skips the setup, the build and even the E2E (`CA_DIFF_CACHE`); `local` always runs, since git does not see its changes.

## Why it costs nothing

Chromatic bills for every snapshot it renders. `ca-diff` never sends anything to Chromatic: it does locally the part that Chromatic does in its cloud.

Both start the same way: the E2E runs and, at each snapshot, Chromatic's Cypress plugin writes an archive to disk (the page's DOM and styles, as JSON). That part is free; it is only Cypress writing files. After that they part:

| | Chromatic (for example a CI job running `npx chromatic --cypress`) | `ca-diff` |
| --- | --- | --- |
| Upload | Sends the archives to Chromatic's cloud, with the project token | Nothing leaves the machine; no token |
| Rendering | Chromatic's browsers take a screenshot of each snapshot | Your local Chrome, through Playwright |
| Comparison | Against the baseline stored in Chromatic (the last accepted on the main branch) | Against another local run (`old-main` and `new-local`) |
| Cost | Per rendered snapshot | Only your machine's time and CPU |

The cost is in rendering and storing snapshots in the cloud. `ca-diff` stops before the upload and does both itself, so it spends nothing.

What it does not replace:

- **A shared baseline.** In Chromatic, accepting a change updates the reference for everyone. With `ca-diff`, each person compares their own runs.
- **Approval on the pull request.** The Chromatic check and the accept or deny workflow only exist there.
- **Identical rendering.** Fonts, browser and window size can differ slightly from Chromatic's.

So `ca-diff` tells you **before** a Chromatic build whether and where something changed, and saves builds that would find nothing or would have to be redone. The final check is still the Chromatic build, once the change is ready to merge.

## Set up

1. Clone the repo and link the `ca-diff` command (`npm link` puts it on your `PATH`):

   ```sh
   git clone https://github.com/carloshrabelo/ca-diff.git
   cd ca-diff && npm link
   ```

   There is nothing to install: `npm link` only creates the command. A `git pull` updates it. Without npm, link it by hand: `ln -s "$PWD/ca-diff" ~/.local/bin/ca-diff`.

2. Create your config file and set at least `CA_DIFF_REPO` and `CA_DIFF_APP`, then the commands and env keys your app uses:

   ```sh
   ca-diff config init                  # from .env.sample, or: ca-diff config init <shared file>
   ca-diff config set REPO ~/code/my-app
   ca-diff config set APP web
   ca-diff config edit                  # the rest, in $EDITOR
   ```

3. Check the result with `ca-diff config`.
4. Optional: `ca-diff skill install`, so Claude Code can run it for you (see [With Claude Code](#with-claude-code)).

You need:
- macOS, zsh, Node.js 18 or later and git;
- the repo's dependencies installed: Playwright (`playwright-core`) and `chromatic` (`build-archive-storybook`) come from its `node_modules`;
- Google Chrome, at `CA_DIFF_CHROME`;
- the port the E2E serves the build on (`CA_DIFF_PORT_VAR` in the app env file, or `CA_DIFF_PORT`) free, or `CA_DIFF_PORT_SET` set. With something listening there, the E2E would test that server instead of the build: `ca-diff` moves the app to a free port when `CA_DIFF_PORT_SET` says how, and otherwise stops before any capture.

## Configuration

Every setting is a `CA_DIFF_*` variable. Each one comes from, in order:

1. the command-line option;
2. a variable already set in the shell: `export CA_DIFF_OLD=feature/header`, or `CA_DIFF_OLD=… ca-diff`;
3. the config file;
4. the default.

The config file is the one given with `--env-file` (or `CA_DIFF_ENV_FILE`), else `~/.config/ca-diff/.env`, else `.env` next to `ca-diff` in a clone. The one in `~/.config` stays across npm installs and updates, and keeps the variables out of your shell.

| Command | What it does |
| --- | --- |
| `ca-diff config` | Prints the config file and the values it resolved |
| `ca-diff config set <KEY> <value>` | Saves a value in the config file. The key may be `OLD` or `CA_DIFF_OLD`; a value that starts with `-` goes after `--` |
| `ca-diff config unset <KEY>` | Removes a value from the config file |
| `ca-diff config init [file]` | Creates the config file from `.env.sample`, or from a file your team shares |
| `ca-diff config edit` | Opens the config file in `$EDITOR` |
| `ca-diff config path` | Prints the config file's path |

`.env.sample` describes every key.

### Repo and app

| Variable | Option | What it is | Default |
| --- | --- | --- | --- |
| `CA_DIFF_REPO` | `--repo` | Repo to test | the git checkout you run from |
| `CA_DIFF_APP` | `--app` | App whose E2E takes the snapshots | required |
| `CA_DIFF_APP_DIR` | | The app's folder in the repo | `apps/<app>` |
| `CA_DIFF_APP_ENV` | | The app's env file, from its folder, edited for each run | `.env` |
| `CA_DIFF_ARCHIVES_DIR` | | Where the E2E writes the archives, from the app's folder | `cypress/downloads/chromatic-archives` |
| `CA_DIFF_SCREENSHOTS_DIR` | | Cypress's screenshots, deleted after each run | `cypress/screenshots` |
| `CA_DIFF_BUILD_CMD` | | Build command, run from the checkout. `{app}` and `{app_dir}` are replaced | `npm run build --prefix {app_dir}` |
| `CA_DIFF_E2E_CMD` | | E2E command, run from the checkout | `npm run e2e --prefix {app_dir}` |
| `CA_DIFF_SPEC_VAR` | | App env key that receives the spec | `CYPRESS_SPEC` |
| `CA_DIFF_TAG_VAR` | | App env key that receives the tag | `CUCUMBER_TAG` |
| `CA_DIFF_ENV_SET` | | Extra `KEY=value` pairs for the run, space-separated | |
| `CA_DIFF_ENV_COPY` | | Extra `file:KEY` pairs: KEY takes its value from another env file of the app | |
| `CA_DIFF_PORT_VAR` | | App env key with the port the E2E serves the build on | `PREVIEW_PORT` |
| `CA_DIFF_PORT` | | That port when the key is not set | `3000` |
| `CA_DIFF_PORT_SET` | | When that port is in use, the app env pairs that move the app to a free one; `{port}` is the free port. Example: `"PREVIEW_PORT={port} BASE_URL=http://localhost:{port}/"`. Empty: `ca-diff` stops instead | |

### Versions and runs

| Variable | Option | What it is | Default |
| --- | --- | --- | --- |
| `CA_DIFF_OLD` | `--old` | Old version: `local` or a ref | `main` |
| `CA_DIFF_NEW` | `--new` | New version: `local` or a ref | `local` |
| `CA_DIFF_SPEC` | `--spec`, 1st argument | E2E spec: a glob or comma-separated paths, from the app's folder | every spec |
| `CA_DIFF_TAG` | `--tag`, 2nd argument | E2E tag. Empty leaves the app's own | |
| `CA_DIFF_OUT` | `--out` | Runs, images and reports | `out/` next to `ca-diff`; installed with npm, `~/.local/share/ca-diff/out` |
| `CA_DIFF_MAX_AGE_DAYS` | `--max-age` | At the start of `compare` and `capture`, removes the runs and comparisons in `CA_DIFF_OUT` made more than this many days ago, with their logs, so images do not pile up. 0 keeps them all | `7` |
| `CA_DIFF_KEEP` | `--no-keep` sets 0 | 1 keeps the worktrees for the next run, which then only resets them; 0 removes them at the end | `1` |
| `CA_DIFF_REUSE_OLD` | `--reuse-old` sets 1 | 1 keeps an old run already in `CA_DIFF_OUT` instead of capturing it again. Only with the same spec and tag | `0` |
| `CA_DIFF_SKIP_BUILD` | `--skip-build` sets 1 | 1 skips the build, when only scenarios or steps changed | `0` |
| `CA_DIFF_CACHE` | `--fresh` sets 0 | For a ref, whose commit says all there is: 1 skips the worktree setup, the build and even the E2E when nothing they depend on changed since the last run (commit, commands, env, spec and tag). The local side always runs. 0 redoes everything | `1` |
| `CA_DIFF_PARALLEL` | `--parallel` sets 1, `--no-parallel` 0 | 1 captures both versions at once, each on its own port. Faster, but two builds and two E2E runs share the machine | `0` |
| `CA_DIFF_OPEN` | `--open <mode>`, `--no-open` sets 0 | At the end (macOS): `report` opens the report in the default browser, `file` opens its folder in Finder, `0` opens nothing | `report` |
| `CA_DIFF_WORKTREE_DIR` | | Folder of the worktrees, relative to the repo or absolute | `worktrees/` next to `ca-diff`; installed with npm, `~/.local/share/ca-diff/worktrees` |
| `CA_DIFF_WORKTREE_PREFIX` | | Worktree and branch names: `<prefix>-old`, `<prefix>-new` | `ca-diff` |
| `CA_DIFF_WORKTREE_SCRIPT` | | A repo script, called as `<script> new <branch>` and `<script> remove --force <branch>`, that makes worktrees in `CA_DIFF_WORKTREE_DIR` | |
| `CA_DIFF_WORKTREE_SETUP` | | Without a script: the install run in a new worktree | `pnpm i --frozen-lockfile --prefer-offline` |
| `CA_DIFF_ENV_FILE` | `--env-file` | Config file | `~/.config/ca-diff/.env`, else `.env` next to `ca-diff` |

### Rendering

| Variable | What it is | Default |
| --- | --- | --- |
| `CA_DIFF_CHROME` | Chrome executable | `/Applications/Google Chrome.app/…` |
| `CA_DIFF_VIEWPORT` | Screenshot size | `1920x1080` |
| `CA_DIFF_JPEG_QUALITY` | JPEG quality, 1–100 | `90` |
| `CA_DIFF_SETTLE_MS` | Wait after a snapshot loads, before the screenshot | `1000` |
| `CA_DIFF_TOLERANCE` | Noise: how far a pixel's channels may differ, 0–255, and still count as the same | `0` |
| `CA_DIFF_MIN_PIXELS` | Noise: a snapshot with fewer changed pixels counts as the same (the terminal shows how many) | `0` |
| `CA_DIFF_REPORT_CSS` | A stylesheet for `report.html`, applied after its own: a file (inlined, so the report stays one file) or a URL (linked). The report's colours, font and sizes are CSS variables (`--bg`, `--surface`, `--surface-muted`, `--selected`, `--border`, `--fg`, `--fg-muted`, `--heading`, `--brand`, `--brand-ink`, `--focus`, `--changed`, `--new`, `--radius`, `--gap`, `--font`, `--font-display`), in `lib/report/report.css` | |
| `CA_DIFF_THEME` | The theme `report.html` opens with: `mochi`, or the name of a CSS file in `lib/report/themes/` (`uniform`, `neo-retro`, `retro`). The theme button in the report switches it, and the browser remembers that choice | `mochi` |
| `CA_DIFF_PALETTE` | The colours `report.html` opens with: the name of a CSS file in `lib/report/palettes/` (`blue`, `pink`, `purple`, `yellow`). The Colours dropdown in the report's theme menu switches them, and the browser remembers that choice | `blue` |
| `CA_DIFF_COLORS` | ANSI colour per role, `old=36:new=33:skip=90`. Roles: `old`, `new`, `ok`, `warn`, `fail`, `skip`, `step`, `tag` | |

## Use

### Compare two versions

`compare` is the default command: it captures the old and the new version, renders both and compares them.

```sh
# The current checkout (with uncommitted changes) against main
ca-diff "cypress/features/settings/*.feature"

# Only the uncommitted changes: the last commit against the checkout
ca-diff --old HEAD "cypress/features/settings/*.feature"

# Any two branches, whatever is checked out: an MR's branch against its target
ca-diff --old main --new feature/new-header "cypress/features/settings/*.feature"

# Two feature branches, or a branch against a tag or a commit
ca-diff --old feature/a --new feature/b "cypress/features/settings/*.feature"
ca-diff --old v1.4.0 --new main "cypress/features/settings/*.feature"

# The same, with shell variables
CA_DIFF_OLD=main CA_DIFF_NEW=feature/new-header ca-diff

# Both versions at once, each on its own port
ca-diff --parallel "cypress/features/settings/*.feature"

# Keep the old capture even if main moved since
ca-diff --reuse-old "cypress/features/settings/*.feature"

# Set up, build and capture the refs again, even when nothing changed
ca-diff --fresh "cypress/features/settings/*.feature"
```

`--old` and `--new` take a branch, a tag, a commit or `local`. A branch is read from `origin` after a fetch, so it needs no checkout and your working copy stays as it is: each ref runs in its own worktree.

An unchanged `main` is not set up, built or captured again (see `CA_DIFF_CACHE`), so a second run with the same spec only redoes the local side.

The output lists each snapshot as `same` or with the number of differing pixels, and ends with links to the report and its folder:

```
Settings_page: same
Settings_page_Edit_dialog: 5321 pixels differ
...
1 of 7 differ.
Report: file:///path/to/ca-diff/out/old-main-vs-new-local/report.html
Folder: file:///path/to/ca-diff/out/old-main-vs-new-local/
```

The report opens in your browser at the end (`CA_DIFF_OPEN`; `--no-open` to skip it). For each snapshot that changed, it shows the old side as **Baseline** (A) and the new one as **Latest** (B), each a chip with its ref beside it. While a card scrolls, its title stays under the report's header. The controls at the top, from left to right (Focus and Party slide out of Diff while it is on): **Focus** (while the diff shows) greys and darkens B under the changed pixels and turns the pointer, over the images, into a magnifier (near a swipe's divider it stays a pointer, to drag it); **Party** (while the diff shows) swings the changed pixels to the opposite hue and back, fading a little (one still colour with reduced motion); **Diff** marks the changed pixels over B in two copies, one white and glowing underneath and one in green on top; and **Side by side** / **Swipe** / **Onion** shows A and B next to each other, as one image cut by a divider, A before it and B after it, or as an onion skin, A see-through over B (the slider inside **Onion** sets how much A shows; moving it switches to the onion skin). The icon button inside **Swipe** turns the divider: down the image (A left, B right) or across it (A above, B below); pressed while another view shows, it only switches to the swipe. Each card is an accordion: the button at the right of its head opens or closes it, and **Approve** and **Reject** give it a verdict, which closes it and colours its border (pressed again, the card goes back to review). A verdict stays in the browser until the snapshot's changed pixels change. Under the controls, a bar filters the cards by name, sorts them (by name, most or least changed), shows or hides them by status with a tag each (**To review**, **Approved**, **Rejected**, with their counts) and counts the reviewed ones. Keys: `j` / `k` (or `n` / `p`) next and previous card, `a` approves it and `x` rejects it, then go to the next, `o` opens or closes it, `d` Diff, `f` Focus, `v` the next view, `/` the filter. Drag the divider (or click where it should go); with it focused, the arrow keys move it 2%, 10% with Shift, and Home and End take it to the ends. A round button at the bottom right switches the report's theme: **uniform** (`uniform`, after the uniform design system's components), listed first, **mochi**, the base look of `lib/report/report.css`, and one more per CSS file in `lib/report/themes/` (now **Neo Retro** (`neo-retro`) and **Retro** (`retro`)), each applied on top of `lib/report/report.css`; to add a theme, add a file there. Under the themes, a **Colours** dropdown picks the palette every theme paints with: one per CSS file in `lib/report/palettes/` (now **Blue**, the design system's colours, **Pink**, **Purple** and **Yellow**), which only sets the `--p-*` colours, each as `light-dark(light, dark)`; to add one, copy a file there. Between them, **Auto** / **Light** / **Dark** sets the mode: Auto follows the system's light or dark theme, the others force one. `CA_DIFF_THEME` and `CA_DIFF_PALETTE` set the theme and colours a report opens with. The browser remembers Diff, the view, the divider's direction, the theme, the mode and the colours for the next report. A snapshot only one version has shows alone, centred, marked **added** or **removed**. The header also says when the report was generated. The report is a single file that works offline: its interface (Preact, htm and Preact Signals, MIT and Apache 2.0 licences, in `lib/report/vendor/`; the report's own modules in `lib/report/ui/`, given to the page through an import map), its stylesheet, fonts (Nunito, Fredoka, Space Grotesk, Pixelify Sans and Open Sans, under the SIL Open Font License, in `lib/report/fonts/`) and icons (Phosphor Icons, Pixelarticons for the Retro theme, and Heroicons and Sidekick Icons for uniform, MIT License, in `lib/report/icons.mjs`) are inside it, and it follows the system's light or dark theme. Each changed snapshot's folder also holds `diff.jpg`, only the changed pixels in green on white; `marks.png`, the same pixels on a transparent ground, which the report lays over B; and `with_diff.jpg`, B greyed and lightened with the changed pixels in red, the image to put in a merge request (each card links to it).

### Other commands

| Command | What it does |
| --- | --- |
| `ca-diff capture <name> [ref]` | Captures one version (default: `local`) as run `<name>`, with its JPEGs |
| `ca-diff render <run>` | Renders a run's archives to JPEGs |
| `ca-diff diff <runA> <runB> [filter]` | Compares two runs already captured; the filter keeps the snapshots whose name contains it |
| `ca-diff open [name]` | Opens a comparison (with no name, the latest) as `CA_DIFF_OPEN` says, or a run's folder. The report and folder paths printed at the end are also `file://` links: Cmd-click them in Terminal or iTerm |
| `ca-diff status` | The stage of each version in the run in progress (or the last one), with its time and port. Useful from another terminal |
| `ca-diff prune [days]` | Removes the runs and comparisons older than `[days]` (default: `CA_DIFF_MAX_AGE_DAYS`), with their logs. `compare` and `capture` already do it at the start |
| `ca-diff skill install` / `uninstall` | Adds or removes the Claude Code skill: see [With Claude Code](#with-claude-code) |
| `ca-diff remove-worktrees` | Removes the `<prefix>-old` and `<prefix>-new` worktrees and their branches |
| `ca-diff config …` | See [Configuration](#configuration) |

A run is a name under `CA_DIFF_OUT` or a path. `compare` names its runs `old-<ref>` and `new-<ref>`.

In a terminal the output is coloured: the old side in blue, the new one in magenta, failures in red and skipped steps dimmed. They are the terminal's 16 ANSI colours, so they follow its theme, as a zsh prompt does. `CA_DIFF_COLORS` picks another colour for a role, as ANSI codes: `ca-diff config set COLORS "old=36:new=33:skip=90"` (roles: `old`, `new`, `ok`, `warn`, `fail`, `skip`, `step`, `tag`). `NO_COLOR=1` turns colours off.

## What is in `out/`

```
out/
  old-main/
    archive/            Chromatic archives (JSON) from the E2E
    images/*.jpg        one image per snapshot
    .png/               lossless copies, read by the comparison
  new-local/            the same for the other run
  old-main-vs-new-local/
    report.html
    <snapshot>/a.jpg, b.jpg, diff.jpg, marks.png, with_diff.jpg
    <snapshot>/b.jpg    only b.jpg for a new snapshot, only a.jpg for a removed one
  <run>-build.log, <run>-e2e.log, worktree-<side>.log
  .lock                 the run in progress (one at a time)
  .status/              each version's stage, for ca-diff status
  .env-backup/          app env files of captures in progress, until they end
```

Each run and comparison folder holds `.ca-diff-created`, when it was made (`<epoch seconds> <UTC time>`). `compare` and `capture` remove the folders older than `CA_DIFF_MAX_AGE_DAYS` (7 by default) with their logs; a folder made before this record goes by its modification time. A run captured from a ref also holds `.ca-diff-key`, what it was captured with, so an unchanged ref reuses it. Installed with npm, `out/` is `~/.local/share/ca-diff/out`.

## What it changes in the repo

- During a capture, the app env file gets the run's spec and tag, `CA_DIFF_ENV_SET`, `CA_DIFF_ENV_COPY` and, when the port moves, `CA_DIFF_PORT_SET`. The original comes back at the end, even after an error, Ctrl-C or closing the terminal. If a capture is killed, `out/.env-backup/` keeps the original until the next run puts it back.
- One capture at a time per `CA_DIFF_OUT`: a second one stops and names the run in progress, since both would share the worktrees and the env backups.
- Cypress's screenshots are deleted after each capture.
- For refs, the `<prefix>-old` and `<prefix>-new` worktrees and the branches of the same name. They stay by default; `ca-diff remove-worktrees` removes them.

## Run only some scenarios

A full run takes a while. To look at a few scenarios:

1. Add a tag such as `@focus` to the scenarios, keeping the existing ones.
2. Run with that tag and the specs:

   ```sh
   ca-diff --tag @focus "cypress/features/settings/*.feature"
   ```

3. Remove the tags at the end.

The tags must be in both versions. For an old ref, that means a commit that has them, so with tags you usually compare `--old HEAD` against `local`.

## Tell a change from noise

A difference can be rendering noise: an animation frame, a skeleton, or a font that had not loaded yet. To find out:

1. Capture the same version twice: `ca-diff capture a` and `ca-diff capture b`.
2. Compare them with `ca-diff diff a b`. Whatever shows up there is noise.
3. A difference between the old and the new version that does not show up between `a` and `b` comes from the change.

A few scattered pixels are usually antialiasing. A whole area in green on the map is usually a real change or a different state (loading, animation). A higher `CA_DIFF_SETTLE_MS` gives slow states more time. To leave out antialiasing, raise `CA_DIFF_TOLERANCE` (say 16) or `CA_DIFF_MIN_PIXELS` (say 50).

## With Claude Code

`ca-diff` comes with a [Claude Code](https://claude.com/claude-code) skill. Install it once:

```sh
ca-diff skill install     # links skills/ca-diff into ~/.claude/skills
```

Then, in any Claude Code session (in the app's repo, for example), ask things like "compare my changes with main", "what does MR 123 change visually?" or "how is the comparison going?". Claude builds the command (an MR's branch against its target, with only the specs it touches), runs it in the background, reports each stage with `ca-diff status`, and at the end says which snapshots changed, which scenarios failed and where the `a.jpg`, `b.jpg` and `diff.jpg` to attach to an MR are. The link means a `git pull` updates the skill too; `ca-diff skill uninstall` removes it.

## Limitations

- The screenshot is taken from the archive's Storybook, not by Chromatic. Fonts, window size and browser can differ slightly from what Chromatic shows. Use `ca-diff` to learn **whether** and **where** something changed; your Chromatic build is still the final check.
- It covers one app at a time.
- Failing scenarios write no snapshot. `ca-diff` warns when the E2E ends with failures: check the log before you trust the comparison.
- The first run with a ref installs the dependencies in its worktree, which takes a few minutes; later runs reuse it.
- `--parallel` runs two builds and two E2E runs at once: on a busy machine, slow states may time out. Without it, the sides run one after the other.
- It uses `sed -i ''` and `lsof`, so it runs on macOS.
