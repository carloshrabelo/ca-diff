# ca-diff: notes for Claude

`ca-diff` compares the Chromatic snapshots of two versions of a repo locally. The README explains it for people.

To run it for someone (build the command, run it in the background, report progress with `ca-diff status`, summarise and find the images), follow the skill in [skills/ca-diff/SKILL.md](skills/ca-diff/SKILL.md). `ca-diff skill install` makes it available in every Claude Code session.

## Working on ca-diff's code

- zsh scripts (`ca-diff`, `lib/*.zsh`) and one Node script (`lib/diff.mjs`), which writes `report.html` with `lib/report/*.mjs`. The report's interface is Preact + htm + signals: vendored in `lib/report/vendor/` (no build, no npm install), the report's modules in `lib/report/ui/`, which import each other as `ui/<file>` through the page's import map. Check with `zsh -n <file>` and `node --check` on `lib/diff.mjs`, `lib/report/*.mjs` and `lib/report/ui/*.js`.
- `lib/config.zsh` resolves every `CA_DIFF_*` key: option > shell variable > config file > default. A new key goes in `CA_DIFF_KEYS`, gets a default there, and is documented in `.env.sample`, `README.md` and `README-PT.md`.
- Messages go through `ca_diff_say <tag> <style> <message>` (`lib/ui.zsh`), never a bare `echo`, so they get the colours.
- Stages go through `ca_diff_status <run> <stage>` (`lib/status.zsh`).
- When the output, the commands or `out/` change, update the skill too.
- Keep `README.md` (English) and `README-PT.md` (Portuguese) in step.
- This repo is public and generic: no company, project, app or person names, URLs, env values or paths in it. Project settings belong in a config file that is shared privately, never committed. `.env` and `.env.*` are ignored, except `.env.sample`.
