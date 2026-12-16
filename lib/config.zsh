# Resolves ca-diff's configuration. Each CA_DIFF_* value comes from, in order:
#   1. a command-line option (ca-diff sets the variable before sourcing this)
#   2. a variable already set in the shell (export CA_DIFF_OLD=… in zsh)
#   3. the .env file (CA_DIFF_ENV_FILE, default: .env next to ca-diff)
#   4. the defaults below

# Sets each CA_DIFF_* key of an env file that is not set yet
ca_diff_load_env() {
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

ca_diff_load_env "${CA_DIFF_ENV_FILE:-$CA_DIFF_HOME/.env}"

CA_DIFF_KEYS=(
  REPO APP APP_DIR APP_ENV ARCHIVES_DIR SCREENSHOTS_DIR BUILD_CMD E2E_CMD
  SPEC_VAR TAG_VAR ENV_SET ENV_COPY PORT_VAR PORT PORT_SET
  WORKTREE_SCRIPT WORKTREE_DIR WORKTREE_PREFIX WORKTREE_SETUP
  OUT OLD NEW SPEC TAG KEEP REUSE_OLD SKIP_BUILD OPEN PARALLEL
  CHROME VIEWPORT JPEG_QUALITY SETTLE_MS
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
: ${CA_DIFF_WORKTREE_DIR:=$CA_DIFF_HOME/worktrees}
: ${CA_DIFF_WORKTREE_PREFIX:=ca-diff}
: ${CA_DIFF_WORKTREE_SETUP:=pnpm i --frozen-lockfile --prefer-offline}
# Runs
: ${CA_DIFF_OUT:=$CA_DIFF_HOME/out}
: ${CA_DIFF_OLD:=main}
: ${CA_DIFF_NEW:=local}
: ${CA_DIFF_SPEC:=}
: ${CA_DIFF_TAG:=}
: ${CA_DIFF_KEEP:=1}
: ${CA_DIFF_REUSE_OLD:=0}
: ${CA_DIFF_SKIP_BUILD:=0}
: ${CA_DIFF_OPEN:=report}
: ${CA_DIFF_PARALLEL:=0}
# Rendering
: ${CA_DIFF_CHROME:=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
: ${CA_DIFF_VIEWPORT:=1920x1080}
: ${CA_DIFF_JPEG_QUALITY:=90}
: ${CA_DIFF_SETTLE_MS:=1000}

for _key in $CA_DIFF_KEYS; do export CA_DIFF_$_key; done
unset _key

ca_diff_print_config() {
  local key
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
