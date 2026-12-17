# Resolves ca-diff's configuration. Each CA_DIFF_* value comes from, in order:
#   1. a command-line option (ca-diff sets the variable before sourcing this)
#   2. a variable already set in the shell (export CA_DIFF_OLD=… in zsh)
#   3. the config file (see below)
#   4. the defaults below
#
# The config file is --env-file or CA_DIFF_ENV_FILE, else the user's file
# ~/.config/ca-diff/.env (kept across npm installs and updates), else .env
# next to ca-diff (a clone). ca-diff config set writes to the same file.

# Sets each CA_DIFF_* key of an env file that is not set yet
ca_diff_load_env() {
  setopt localoptions extendedglob
  local file=$1 line key val
  [ -f "$file" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%$'\r'}
    [[ -z ${line//[[:space:]]/} || $line == [[:space:]]#\#* ]] && continue
    line=${line#export }
    key=${${line%%=*}//[[:space:]]/}
    val=${line#*=}
    [[ $key == CA_DIFF_* ]] || continue
    # A value is plain, or quoted with " or '; a ~ at its start is $HOME
    val=${val##[[:space:]]#}
    val=${val%%[[:space:]]#}
    if [[ $val == \"*\" || $val == \'*\' ]]; then val=${val:1:-1}; fi
    val=${val/#\~/$HOME}
    [ -z "${(P)key+x}" ] && export $key="$val"
  done < "$file"
}

CA_DIFF_USER_ENV=${XDG_CONFIG_HOME:-$HOME/.config}/ca-diff/.env
if [ -z "${CA_DIFF_ENV_FILE:-}" ]; then
  if [ ! -f $CA_DIFF_USER_ENV ] && [ -f $CA_DIFF_HOME/.env ]; then
    CA_DIFF_ENV_FILE=$CA_DIFF_HOME/.env
  else
    CA_DIFF_ENV_FILE=$CA_DIFF_USER_ENV
  fi
fi
# Where runs and worktrees go by default: next to ca-diff in a clone, or the
# user's data folder when npm installed it (not inside node_modules)
if [[ $CA_DIFF_HOME == */node_modules/* ]]; then
  CA_DIFF_DATA=${XDG_DATA_HOME:-$HOME/.local/share}/ca-diff
else
  CA_DIFF_DATA=$CA_DIFF_HOME
fi
# Values set in the shell before the file is read (config set warns about them)
CA_DIFF_FROM_SHELL=(${(k)parameters[(I)CA_DIFF_*]})
ca_diff_load_env $CA_DIFF_ENV_FILE

CA_DIFF_KEYS=(
  REPO APP APP_DIR APP_ENV ARCHIVES_DIR SCREENSHOTS_DIR BUILD_CMD E2E_CMD
  SPEC_VAR TAG_VAR ENV_SET ENV_COPY PORT_VAR PORT PORT_SET
  WORKTREE_SCRIPT WORKTREE_DIR WORKTREE_PREFIX WORKTREE_SETUP
  OUT MAX_AGE_DAYS OLD NEW SPEC TAG KEEP REUSE_OLD SKIP_BUILD CACHE OPEN PARALLEL
  CHROME VIEWPORT JPEG_QUALITY SETTLE_MS TOLERANCE MIN_PIXELS REPORT_CSS THEME PALETTE COLORS
)

# The repo to test: default, the git checkout ca-diff is run from
: ${CA_DIFF_REPO:=$(git rev-parse --show-toplevel 2>/dev/null)}
# The app whose E2E takes the snapshots, and where its files are
: ${CA_DIFF_APP:=}
: ${CA_DIFF_APP_DIR:=apps/$CA_DIFF_APP}
: ${CA_DIFF_APP_ENV:=.env}
: ${CA_DIFF_ARCHIVES_DIR:=cypress/downloads/chromatic-archives}
: ${CA_DIFF_SCREENSHOTS_DIR:=cypress/screenshots}
# Commands, run from the checkout; {app} is replaced with CA_DIFF_APP
: ${CA_DIFF_BUILD_CMD:=npm run build --prefix {app_dir}}
: ${CA_DIFF_E2E_CMD:=npm run e2e --prefix {app_dir}}
# The app env file's keys that take the spec and the tag
: ${CA_DIFF_SPEC_VAR:=CYPRESS_SPEC}
: ${CA_DIFF_TAG_VAR:=CUCUMBER_TAG}
# Extra keys for the run: "KEY=value ..." and "file:KEY ..." (from another env file)
: ${CA_DIFF_ENV_SET:=}
: ${CA_DIFF_ENV_COPY:=}
# The key with the port the E2E serves the build on, and its default
: ${CA_DIFF_PORT_VAR:=PREVIEW_PORT}
: ${CA_DIFF_PORT:=3000}
# Worktrees for refs
: ${CA_DIFF_WORKTREE_SCRIPT:=}
: ${CA_DIFF_WORKTREE_DIR:=$CA_DIFF_DATA/worktrees}
: ${CA_DIFF_WORKTREE_PREFIX:=ca-diff}
: ${CA_DIFF_WORKTREE_SETUP:=pnpm i --frozen-lockfile --prefer-offline}
# Runs
: ${CA_DIFF_OUT:=$CA_DIFF_DATA/out}
# Runs and comparisons older than this many days are removed at the start of
# compare and capture; 0 keeps them all
: ${CA_DIFF_MAX_AGE_DAYS:=7}
: ${CA_DIFF_OLD:=main}
: ${CA_DIFF_NEW:=local}
: ${CA_DIFF_SPEC:=}
: ${CA_DIFF_TAG:=}
: ${CA_DIFF_KEEP:=1}
: ${CA_DIFF_REUSE_OLD:=0}
: ${CA_DIFF_SKIP_BUILD:=0}
: ${CA_DIFF_CACHE:=1}
: ${CA_DIFF_OPEN:=report}
: ${CA_DIFF_PARALLEL:=0}
# Rendering
: ${CA_DIFF_CHROME:=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
: ${CA_DIFF_VIEWPORT:=1920x1080}
: ${CA_DIFF_JPEG_QUALITY:=90}
: ${CA_DIFF_SETTLE_MS:=1000}
# Noise: how far a pixel's channels may differ (0-255) and still count as the
# same, and how few changed pixels a snapshot may have and still count as the same
: ${CA_DIFF_TOLERANCE:=0}
: ${CA_DIFF_MIN_PIXELS:=0}
# A stylesheet for report.html, after its own: a file (inlined) or a URL
: ${CA_DIFF_REPORT_CSS:=}
# The theme report.html opens with: mochi, or a file in lib/report/themes/
: ${CA_DIFF_THEME:=mochi}
# The colours report.html opens with: a file in lib/report/palettes/
: ${CA_DIFF_PALETTE:=blue}
# Colour per role, "old=36:new=33" (see lib/ui.zsh)
: ${CA_DIFF_COLORS:=}
export CA_DIFF_COLORS

for _key in $CA_DIFF_KEYS; do export CA_DIFF_$_key; done
unset _key

ca_diff_print_config() {
  local key
  echo "# config file: $CA_DIFF_ENV_FILE$([ -f $CA_DIFF_ENV_FILE ] || echo ' (not created yet)')"
  echo "# change a value: ca-diff config set <KEY> <value>"
  for key in $CA_DIFF_KEYS; do
    printf 'CA_DIFF_%-16s %s\n' $key "${(P)${:-CA_DIFF_$key}}"
  done
}

# Replaces {app} and {app_dir} in a command
ca_diff_cmd() {
  local cmd=$1
  cmd=${cmd//\{app_dir\}/$CA_DIFF_APP_DIR}
  echo ${cmd//\{app\}/$CA_DIFF_APP}
}

# CA_DIFF_<KEY> from KEY, key or CA_DIFF_KEY; fails for an unknown key
ca_diff_key() {
  local key=${(U)1}
  key=${key#CA_DIFF_}
  (( ${CA_DIFF_KEYS[(Ie)$key]} )) || { ca_diff_say "" fail "Unknown key: $1 (ca-diff config lists them)" >&2; return 1; }
  echo CA_DIFF_$key
}

# ca_diff_config_write <key> [value]: sets the key in the config file, or
# removes it with no value. Other lines and comments stay as they are.
ca_diff_config_write() {
  setopt localoptions extendedglob
  local key=$1 line found=0 out=()
  local -a lines
  mkdir -p ${CA_DIFF_ENV_FILE:h}
  [ -f $CA_DIFF_ENV_FILE ] && lines=("${(@f)$(<$CA_DIFF_ENV_FILE)}")
  for line in "${lines[@]}"; do
    if [[ $line == (export )#$key=* ]]; then
      found=1
      (( $# > 1 )) && out+="$key=\"$2\""
    else
      out+=$line
    fi
  done
  (( $# > 1 && ! found )) && out+="$key=\"$2\""
  print -rl -- "${out[@]}" > $CA_DIFF_ENV_FILE
}
