# Coloured messages, when ca-diff writes to a terminal and NO_COLOR is not set.
# The codes are the terminal's 16 ANSI colours, so they follow its theme.
# CA_DIFF_COLORS changes the colour of a role: "old=36:new=33:skip=90"
# (roles: old, new, ok, warn, fail, skip, step, tag).

if [ -z "${CA_DIFF_COLOR+x}" ]; then
  if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then CA_DIFF_COLOR=1; else CA_DIFF_COLOR=0; fi
  export CA_DIFF_COLOR
fi

ca_diff_style() {
  [ "$CA_DIFF_COLOR" = 1 ] || return 0
  local role=$1 code
  [[ $role == old* ]] && role=old
  [[ $role == new* ]] && role=new
  # A colour from CA_DIFF_COLORS, else the default below
  code=${${(M)${(s.:.)${CA_DIFF_COLORS:-}}:#$role=*}#*=}
  [ -n "$code" ] && [ $role != reset ] && { print -n $'\e['"${code}m"; return; }
  case $1 in
    ok) print -n $'\e[32m' ;;      # green
    warn) print -n $'\e[33m' ;;    # yellow
    fail) print -n $'\e[1;31m' ;;  # bold red
    skip) print -n $'\e[2m' ;;     # dim
    step) print -n $'\e[1m' ;;     # bold
    old*) print -n $'\e[34m' ;;    # blue
    new*) print -n $'\e[35m' ;;    # magenta
    reset) print -n $'\e[0m' ;;
    *) print -n $'\e[36m' ;;       # cyan: any other tag
  esac
}

# ca_diff_say <tag> <style> <message…>: "[tag] message", the tag coloured by
# side (old blue, new magenta) and the message by style: info, ok, warn,
# fail, skip or step. An empty tag prints the message alone.
ca_diff_say() {
  local tag=$1 style=$2; shift 2
  local r=$(ca_diff_style reset)
  [ -n "$tag" ] && print -rn -- "$(ca_diff_style $tag)[$tag]$r "
  if [ $style = info ]; then print -r -- "$*"; else print -r -- "$(ca_diff_style $style)$*$r"; fi
}
