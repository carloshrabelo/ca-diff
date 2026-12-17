---
name: ca-diff
description: Compare the Chromatic snapshots of two versions of an app locally with the ca-diff command, and find the before/after/diff images it makes. Use when the user wants to see the visual impact of their changes, compare their checkout or a branch against main (or any two branches, tags or commits), check what an MR changes visually, get images for an MR, or asks how a ca-diff run is going. Not for running Chromatic itself.
---

# ca-diff

`ca-diff` runs an app's E2E on two versions of the code, renders each Chromatic snapshot to a JPEG and compares them pixel by pixel. Its settings (repo, app, commands) live in its config file: `ca-diff config` prints them, with the file's path.

## 1. Build the command

```sh
ca-diff [options] "<spec glob or comma-separated specs>" [tag]
```

- **Versions:** `--old <ref>` and `--new <ref>` take a branch, a tag, a commit or `local` (the checkout as it is, uncommitted changes included). Defaults: `--old main --new local`.
  - "My changes against main": no options.
  - "Only my uncommitted changes": `--old HEAD`.
  - "An MR" or "a colleague's branch": `--old <target branch> --new <source branch>`. Branches are read from `origin` after a fetch, so they need no checkout and the user's working copy stays as it is.
- **Specs:** keep the run short. For an MR or a branch, take the E2E feature files it changes (`git diff --name-only <old>...<new>` or the MR's changed files) under the app's E2E folder, and pass them comma-separated. When it changes none, pick the features of the screens it touches, and say which.
- **Useful options:** `--parallel` (both versions at once), `--no-open` (do not open the report in the browser), `--fresh` (redo a ref even when its commit did not change).
- Check `ca-diff config` first when anything looks unset: `CA_DIFF_REPO` and `CA_DIFF_APP` are required.

## 2. Run it in the background

A run takes minutes: a few with cached refs, about ten when a ref gets a new worktree. Start it with the shell tool's background option, never in the foreground, and tell the user it started and roughly how long it takes.

Only one run at a time per output folder. If it stops with "Another ca-diff run (pid …)", that is the user's own run or an earlier one: tell the user and wait for it (`ca-diff status` says when it ends). Never kill a ca-diff process you did not start.

## 3. Report progress

When the user asks how it is going, or when you check in, run `ca-diff status` and show its table: one line per version with its stage, the time in that stage and in all, and its port. Stages: `setup` (worktree), `waiting`, `build`, `e2e`, `render`, `done`, `reused` (cached), `failed`; then `comparison`. Do not reconstruct progress from logs or process lists.

## 4. Summarise the result

From the end of the output:
- how many snapshots differ, and which (`<Story>: N pixels differ`, `only in <run>`);
- **failing scenarios** (`some scenarios failed`) on either side. A failing scenario takes no snapshot, so it hides changes. If it fails on the old side too, it is the environment, not the change: say so;
- the report's path. It opens in the browser unless `--no-open`; `ca-diff open` reopens the latest. In it, Baseline (A, the old side) and Latest (B, the new side) show side by side, with **Swipe** as one image split by a draggable divider, or with **Onion** as A see-through over B (a slider sets how much); a button inside **Swipe** turns its divider (A left and B right, or A above and B below), **Diff** marks the changed pixels in green over B, **Focus** greys and darkens B under the coloured marks and gives a magnifier, and **Party** cycles the marks' colours. A round button at the bottom right switches the theme (uniform, mochi, Neo Retro, Retro: mochi is `lib/report/report.css`, the others CSS files in `lib/report/themes/`; `CA_DIFF_THEME` sets the one it opens with), its Auto / Light / Dark buttons the mode, and its Colours dropdown the palette (Blue, Pink, Purple, Yellow: `lib/report/palettes/`; `CA_DIFF_PALETTE`). Each card is an accordion (a toggle at the right) with **Approve** and **Reject** (kept in the browser); a bar under the controls filters the cards by name, sorts them and shows or hides them by status (To review, Approved, Rejected tags); keys: `j`/`k` next and previous, `a` approve, `x` reject, `o` open or close, `d` Diff, `f` Focus, `v` view, `/` filter. A snapshot only one side has shows alone, marked added or removed. Snapshots under `CA_DIFF_MIN_PIXELS` changed pixels (with `CA_DIFF_TOLERANCE` per channel) count as the same; the terminal says so.

Before describing a change, look at its `diff.jpg` (only the changed pixels, in green on white), and at `a.jpg` / `b.jpg` when you need to tell what moved. A difference of scattered pixels is usually antialiasing; a whole area in green is a real change or another state (loading, animation).

## Where the snapshots and diffs are

Under `CA_DIFF_OUT` (`ca-diff config` shows it):

```
<out>/
  old-<ref>/ , new-<ref>/          one folder per captured version; <ref> with / as -
    archive/*.snapshot.json        Chromatic archives (DOM, not images)
    images/<Story_name>.jpg        one JPEG per snapshot
  old-<ref>-vs-new-<ref>/          one folder per comparison
    report.html                    every changed snapshot: before, after, diff
    <Story_name>/a.jpg             before
    <Story_name>/b.jpg             after
    <Story_name>/diff.jpg          only the changed pixels, in green on white
    <Story_name>/with_diff.jpg     after, greyed and lightened, the changed pixels in red: for MRs
    <Story_name>/b.jpg (or a.jpg)  alone, for a snapshot only in the new (or old) run
  <run>-build.log, <run>-e2e.log   build and E2E output of each version
  <folder>/.ca-diff-created        when a run or comparison was made
```

Story names are the feature and snapshot names with anything other than letters and digits as `_`. For an MR, the image to attach for each changed snapshot is its `with_diff.jpg` (the new version, greyed, with the changes in red); add `a.jpg` and `b.jpg` when the reader needs the before and after in full colour. Give their full paths.

## Do not

- Edit the tested app's env file during a run: ca-diff edits it and puts it back.
- Remove `out/.env-backup/` or `.lock` by hand: the next run handles them.
- Clean `out/` by hand: `compare` and `capture` remove runs and comparisons older than `CA_DIFF_MAX_AGE_DAYS` (7 days) at the start, and `ca-diff prune [days]` does it on demand. If the user needs images from an older run, say they will be removed at the next run unless they copy them or pass `--max-age 0`.
- Run Chromatic or push anything to compare: ca-diff is local.
