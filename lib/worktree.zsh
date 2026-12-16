# Worktrees for refs: <prefix>-old and <prefix>-new in CA_DIFF_WORKTREE_DIR.
#
# With CA_DIFF_WORKTREE_SCRIPT, the repo's own script makes and removes them:
#   <script> new <branch>             creates the worktree in CA_DIFF_WORKTREE_DIR
#   <script> remove --force <branch>  removes it
# Without it, ca-diff runs git worktree add, copies the app env file from the
# repo and runs CA_DIFF_WORKTREE_SETUP in the worktree.

ca_diff_worktree_path() {
  local dir=$CA_DIFF_WORKTREE_DIR
  [[ $dir == /* ]] || dir=$CA_DIFF_REPO/$dir
  echo $dir/$CA_DIFF_WORKTREE_PREFIX-$1
}

# The commit a ref names: origin/<ref> first, then the ref itself
ca_diff_resolve() {
  git -C $CA_DIFF_REPO rev-parse -q --verify "origin/$1^{commit}" 2>/dev/null ||
    git -C $CA_DIFF_REPO rev-parse -q --verify "$1^{commit}" 2>/dev/null
}

ca_diff_worktree_create() {
  local side=$1 branch=$CA_DIFF_WORKTREE_PREFIX-$1 wt=$2
  local env=$CA_DIFF_APP_DIR/$CA_DIFF_APP_ENV
  if [ -n "$CA_DIFF_WORKTREE_SCRIPT" ]; then
    # From the repo: the script works on the checkout it runs in
    (cd $CA_DIFF_REPO && ./$CA_DIFF_WORKTREE_SCRIPT new $branch)
  else
    mkdir -p ${wt:h} &&
      git -C $CA_DIFF_REPO worktree add -f $wt $branch &&
      cp $CA_DIFF_REPO/$env $wt/$env &&
      (cd $wt && eval "$CA_DIFF_WORKTREE_SETUP")
  fi
}

# Prints the checkout to capture <ref> in: the repo for local, else a worktree
ca_diff_checkout_for() {
  local ref=$1 side=$2 sha wt branch=$CA_DIFF_WORKTREE_PREFIX-$2
  if [ $ref = local ]; then echo $CA_DIFF_REPO; return; fi
  sha=$(ca_diff_resolve $ref) || { ca_diff_say $side fail "unknown ref: $ref" >&2; return 1; }
  wt=$(ca_diff_worktree_path $side)
  if [ -d $wt ] && [ "$CA_DIFF_CACHE" = 1 ] && [ "$(git -C $wt rev-parse HEAD 2>/dev/null)" = $sha ] &&
    [ -z "$(git -C $wt status --porcelain --untracked-files=no 2>/dev/null)" ]; then
    ca_diff_say $side skip "$ref unchanged: reusing $wt as it is" >&2
  elif [ -d $wt ]; then
    ca_diff_say $side info "reusing $wt" >&2
    git -C $wt reset -q --hard $sha || return 1
    (cd $wt && eval "$CA_DIFF_WORKTREE_SETUP" >/dev/null) || return 1
  else
    git -C $CA_DIFF_REPO branch -f $branch $sha >/dev/null
    ca_diff_say $side step "creating a worktree for $ref (the install takes a few minutes)…" >&2
    mkdir -p $CA_DIFF_OUT
    ca_diff_worktree_create $side $wt > $CA_DIFF_OUT/worktree-$side.log 2>&1 ||
      { ca_diff_say $side fail "worktree setup failed: $CA_DIFF_OUT/worktree-$side.log" >&2; return 1; }
    [ -d $wt ] || { ca_diff_say $side fail "no worktree at $wt: check CA_DIFF_WORKTREE_DIR" >&2; return 1; }
  fi
  ca_diff_say $side info "$ref at $(git -C $wt rev-parse --short HEAD)" >&2
  echo $wt
}

ca_diff_remove_worktrees() {
  local side wt
  for side in old new; do
    wt=$(ca_diff_worktree_path $side)
    [ -d $wt ] || continue
    ca_diff_say $side info "removing $wt"
    if [ -n "$CA_DIFF_WORKTREE_SCRIPT" ]; then
      (cd $CA_DIFF_REPO && ./$CA_DIFF_WORKTREE_SCRIPT remove --force $CA_DIFF_WORKTREE_PREFIX-$side) >/dev/null 2>&1
    else
      git -C $CA_DIFF_REPO worktree remove --force $wt >/dev/null 2>&1
    fi
    git -C $CA_DIFF_REPO branch -D $CA_DIFF_WORKTREE_PREFIX-$side >/dev/null 2>&1
  done
}
