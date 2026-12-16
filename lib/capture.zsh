# Sets KEY=value in an env file: replaces the line, or adds it
ca_diff_set_env() {
  local file=$1 key=$2 val=$3
  if grep -qE "^$key=" $file; then
    sed -i '' "s|^$key=.*|$key=$val|" $file
  else
    printf '%s=%s\n' $key "$val" >> $file
  fi
}

# The port the E2E serves the build on, in a checkout
ca_diff_port_of() {
  local port
  port=$(grep -E "^$CA_DIFF_PORT_VAR=" $1/$CA_DIFF_APP_DIR/$CA_DIFF_APP_ENV 2>/dev/null |
    cut -d= -f2- | tr -d "\"' ")
  echo ${port:-$CA_DIFF_PORT}
}

ca_diff_port_busy() { lsof -nP -iTCP:$1 -sTCP:LISTEN >/dev/null 2>&1; }

# ca_diff_pick_port <checkout> [taken port...]
# The port a capture in <checkout> serves the build on: its own if free, else
# the next free one, when CA_DIFF_PORT_SET says how to move the app there.
ca_diff_pick_port() {
  local repo=$1; shift
  local taken=("$@") own port
  own=$(ca_diff_port_of $repo)
  port=$own
  while ca_diff_port_busy $port || (( ${taken[(Ie)$port]} )); do
    if [ -z "$CA_DIFF_PORT_SET" ]; then
      ca_diff_say "" fail "Port $port is in use (a dev server?): the E2E would test it, not this build." \
        "Stop it, or set CA_DIFF_PORT_SET so ca-diff can move the app to a free port." >&2
      return 1
    fi
    port=$((port + 1))
    (( port > own + 200 )) && { ca_diff_say "" fail "No free port from $own to $port." >&2; return 1; }
  done
  echo $port
}

# Puts back the app env files of captures that did not finish (killed, Ctrl-C
# in a parallel run). Each capture keeps the original in $CA_DIFF_OUT/.env-backup/.
ca_diff_restore_envs() {
  local backup
  for backup in $CA_DIFF_OUT/.env-backup/*.orig(N); do
    cp $backup "$(cat ${backup%.orig}.path)"
    rm -f $backup ${backup%.orig}.path
  done
}

# A short hash of an env file, leaving out the lines of the given keys
ca_diff_env_digest() {
  local file=$1; shift
  grep -vE "^(${(j:|:)@})=" $file | shasum | cut -c1-12
}

# ca_diff_capture <name> <checkout> [port]
# Runs the app's E2E in <checkout>, keeps the Chromatic archives it writes in
# $CA_DIFF_OUT/<name> and renders them to JPEGs. The E2E serves the build on
# [port] (default: the checkout's own, or the next free one). The app's env
# file is edited for the run and put back afterwards, even after an error or
# Ctrl-C.
#
# In a worktree (a ref, never local, whose changes git does not see), with
# CA_DIFF_CACHE=1: the build is skipped when the commit, the build command and
# the env that goes into the build are the ones of the last build there, and
# the whole capture when the run in $CA_DIFF_OUT/<name> also had the same
# spec, tag and E2E command.
ca_diff_capture() {
  local name=$1 repo=$2 port=${3:-}
  local app=$repo/$CA_DIFF_APP_DIR
  local env=$app/$CA_DIFF_APP_ENV dest=$CA_DIFF_OUT/$name
  local backup pair file key val rc cache=0 sha strip key_build key_run build_mark
  [ $repo != $CA_DIFF_REPO ] && [ "$CA_DIFF_CACHE" = 1 ] && cache=1
  [ -f $env ] || { ca_diff_say $name fail "no $env (CA_DIFF_APP_DIR, CA_DIFF_APP_ENV)"; return 1; }
  [ -n "$port" ] || port=$(ca_diff_pick_port $repo) || { ca_diff_status $name failed; return 1; }
  ca_diff_status $name build $port
  local captured=0

  mkdir -p $CA_DIFF_OUT/.env-backup
  backup=$CA_DIFF_OUT/.env-backup/$name.orig
  cp $env $backup
  echo $env > $CA_DIFF_OUT/.env-backup/$name.path
  {
    if [ $port != "$(ca_diff_port_of $repo)" ]; then
      ca_diff_say $name warn "port $(ca_diff_port_of $repo) is in use: serving the build on $port"
      for pair in ${(z)CA_DIFF_PORT_SET}; do
        ca_diff_set_env $env ${pair%%=*} "${${pair#*=}//\{port\}/$port}"
      done
    fi
    [ -n "$CA_DIFF_TAG" ] && ca_diff_set_env $env $CA_DIFF_TAG_VAR "\"$CA_DIFF_TAG\""
    ca_diff_set_env $env $CA_DIFF_SPEC_VAR "\"$CA_DIFF_SPEC\""
    for pair in ${(z)CA_DIFF_ENV_SET}; do
      ca_diff_set_env $env ${pair%%=*} "${pair#*=}"
    done
    for pair in ${(z)CA_DIFF_ENV_COPY}; do
      file=$app/${pair%%:*} key=${pair#*:}
      val=$(grep -E "^$key=" $file 2>/dev/null | head -1 | cut -d= -f2-)
      [ -n "$val" ] && ca_diff_set_env $env $key "$val"
    done

    if (( cache )); then
      # The port keys change nothing in the build or the snapshots
      sha=$(git -C $repo rev-parse HEAD)
      strip=($CA_DIFF_PORT_VAR ${${(z)CA_DIFF_PORT_SET}%%=*})
      key_build="$sha $(ca_diff_env_digest $env $strip $CA_DIFF_SPEC_VAR $CA_DIFF_TAG_VAR) $CA_DIFF_BUILD_CMD"
      key_run="$key_build $(ca_diff_env_digest $env $strip) $CA_DIFF_E2E_CMD"
      build_mark=$(git -C $repo rev-parse --absolute-git-dir)/ca-diff-build
      if [ -d $dest/archive ] && [ "$(cat $dest/.ca-diff-key 2>/dev/null)" = "$key_run" ]; then
        ca_diff_say $name skip "${sha:0:10} already captured with this spec and config: reusing $dest"
        ca_diff_status $name reused
        captured=1
        return 0
      fi
    fi

    rm -rf $app/$CA_DIFF_ARCHIVES_DIR
    if [ "$CA_DIFF_SKIP_BUILD" = 1 ]; then
      :
    elif (( cache )) && [ "$(cat $build_mark 2>/dev/null)" = "$key_build" ]; then
      ca_diff_say $name skip "${sha:0:10} already built with this config: skipping the build"
    else
      ca_diff_say $name step "building $CA_DIFF_APP…"
      (( cache )) && rm -f $build_mark
      (cd $repo && eval "$(ca_diff_cmd $CA_DIFF_BUILD_CMD)") > $CA_DIFF_OUT/$name-build.log 2>&1 ||
        { ca_diff_say $name fail "build failed: $CA_DIFF_OUT/$name-build.log"; return 1; }
      (( cache )) && echo $key_build > $build_mark
    fi
    ca_diff_status $name e2e
    ca_diff_say $name step "running the E2E${CA_DIFF_TAG:+ (tag $CA_DIFF_TAG)}${CA_DIFF_SPEC:+ (spec $CA_DIFF_SPEC)}…"
    (cd $repo && eval "$(ca_diff_cmd $CA_DIFF_E2E_CMD)") > $CA_DIFF_OUT/$name-e2e.log 2>&1
    rc=$?
    sed 's/\x1b\[[0-9;]*m//g' $CA_DIFF_OUT/$name-e2e.log | grep -E '^\s+(✓|[0-9]+\)) ' | head -40 |
      sed 's/^ *//' | while IFS= read -r line; do
        if [[ $line == ✓* ]]; then ca_diff_say $name ok "  $line"; else ca_diff_say $name fail "  $line"; fi
      done
    [ $rc -ne 0 ] && ca_diff_say $name fail "some scenarios failed (exit $rc): $CA_DIFF_OUT/$name-e2e.log"
    local failed_note=; [ $rc -ne 0 ] && failed_note="some scenarios failed"

    if [ ! -d $app/$CA_DIFF_ARCHIVES_DIR ]; then
      ca_diff_say $name fail "no Chromatic archives in $app/$CA_DIFF_ARCHIVES_DIR: did any scenario take a snapshot?"
      return 1
    fi
    rm -rf $dest
    cp -R $app/$CA_DIFF_ARCHIVES_DIR $dest
    ca_diff_mark_created $dest
    (( cache )) && [ $rc -eq 0 ] && echo $key_run > $dest/.ca-diff-key
    rm -rf $app/$CA_DIFF_SCREENSHOTS_DIR
    ca_diff_say $name ok "$(ls $dest/archive/*.snapshot.json(N) | wc -l | tr -d ' ') snapshots captured"
    captured=1
  } always {
    cp $backup $env
    rm -f $backup $CA_DIFF_OUT/.env-backup/$name.path
    (( captured )) || ca_diff_status $name failed
  }
  [ "$(ca_diff_status_stage $name)" = reused ] && return 0
  # The archives are JSON: render them to JPEGs in $dest/images
  ca_diff_status $name render "" $failed_note
  if node $CA_DIFF_HOME/lib/diff.mjs $name; then
    ca_diff_status $name done "" $failed_note
  else
    ca_diff_status $name failed "" "render failed"
    return 1
  fi
}
