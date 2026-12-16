# Keeps $CA_DIFF_OUT from filling up with images. Each run and comparison
# folder records when it was made in .ca-diff-created ("<epoch> <UTC time>");
# compare and capture remove the ones older than CA_DIFF_MAX_AGE_DAYS.

# ca_diff_mark_created <dir>: records that <dir> was made now
ca_diff_mark_created() {
  print -r -- "$(date +%s) $(date -u +%Y-%m-%dT%H:%M:%SZ)" > $1/.ca-diff-created
}

# When a folder was made, in epoch seconds: its record, else (made before
# ca-diff kept one) the folder's modification time
ca_diff_created_at() {
  local t
  t=$(cut -d' ' -f1 $1/.ca-diff-created 2>/dev/null)
  [[ $t == <-> ]] && echo $t || stat -f %m $1
}

# ca_diff_prune [days]: removes the runs and comparisons in $CA_DIFF_OUT made
# more than [days] (default CA_DIFF_MAX_AGE_DAYS) days ago, with their logs.
# 0 keeps everything. Only folders ca-diff made: a record, an archive/ or a
# report.html. Sets REPLY to how many it removed.
ca_diff_prune() {
  local days=${1:-$CA_DIFF_MAX_AGE_DAYS} dir limit n=0
  REPLY=0
  [[ $days == <-> ]] || { ca_diff_say "" fail "CA_DIFF_MAX_AGE_DAYS must be a whole number of days, not '$days'"; return 1; }
  (( days == 0 )) && return 0
  limit=$(( $(date +%s) - days * 86400 ))
  for dir in $CA_DIFF_OUT/*(N/); do
    [ -f $dir/.ca-diff-created ] || [ -d $dir/archive ] || [ -f $dir/report.html ] || continue
    (( $(ca_diff_created_at $dir) < limit )) || continue
    rm -rf $dir $CA_DIFF_OUT/${dir:t}-build.log(N) $CA_DIFF_OUT/${dir:t}-e2e.log(N)
    ca_diff_say "" skip "removed ${dir:t}: older than $days days"
    (( n++ ))
  done
  REPLY=$n
  return 0
}
