# Progress of the current run, for ca-diff status: one file per run in
# $CA_DIFF_OUT/.status holding "<stage> <stage start> <run start> <port> [note]"
# (times in epoch seconds). Stages: setup, waiting, build, e2e, render, done,
# reused, failed; the comparison is the run "comparison".

# ca_diff_status <run> <stage> [port] [note…]
ca_diff_status() {
  local run=$1 stage=$2 port=${3:-} note=${(j: :)@[4,-1]}
  local f=$CA_DIFF_OUT/.status/$run now=$(date +%s) start=
  mkdir -p ${f:h}
  if [ -f $f ]; then
    start=$(cut -d' ' -f3 $f)
    [ -n "$port" ] || port=$(cut -d' ' -f4 $f)
  fi
  print -r -- "$stage $now ${start:-$now} ${port:--} $note" > $f
}

# The current stage of a run, empty if it has none
ca_diff_status_stage() { cut -d' ' -f1 $CA_DIFF_OUT/.status/$1 2>/dev/null; }

ca_diff_duration() {
  local s=$1
  (( s >= 60 )) && print -n "$((s / 60))m$((s % 60))s" || print -n "${s}s"
}

# Prints the stage of each run of the current (or last) run
ca_diff_print_status() {
  local dir=$CA_DIFF_OUT/.status pid f run stage t0 r0 port note now style where
  pid=$(cat $CA_DIFF_OUT/.lock 2>/dev/null)
  if [ -n "$pid" ] && kill -0 $pid 2>/dev/null; then
    ca_diff_say "" step "ca-diff is running (pid $pid)"
  else
    ca_diff_say "" skip "No run in progress. The last one:"
  fi
  [ -d $dir ] && [ -n "$(ls $dir)" ] || { echo "No run yet in $CA_DIFF_OUT."; return 0; }
  now=$(date +%s)
  for f in $dir/old*(N) $dir/new*(N) $dir/^(old*|new*|comparison)(N) $dir/comparison(N); do
    run=${f:t}
    read -r stage t0 r0 port note < $f
    case $stage in
      done|reused) style=ok ;;
      failed) style=fail ;;
      *) style=step ;;
    esac
    # A finished stage stops its clock at its own start
    [[ $stage == (done|reused|failed) ]] && now=$t0 || now=$(date +%s)
    where=; [ "$port" != - ] && where="  ·  port $port"
    printf '%s %s %s%s%s\n' \
      "$(ca_diff_style $run)${(r:34:)run}$(ca_diff_style reset)" \
      "$(ca_diff_style $style)${(r:8:)stage}$(ca_diff_style reset)" \
      "${(l:7:)$(ca_diff_duration $((now - t0)))} in stage, ${(l:7:)$(ca_diff_duration $((now - r0)))} in all" \
      "$where" "${note:+  $note}"
  done
}
