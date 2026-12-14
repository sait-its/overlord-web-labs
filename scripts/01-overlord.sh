export PATH="/usr/local/bin:/usr/bin:/bin:/usr/games"
export TERM="${TERM:-xterm-256color}"
if [ -n "${BASH_VERSION:-}" ]; then
  PS1="\u@\h:\w\$ "
  __overlord_user="$(id -un)"
  PROMPT_COMMAND='printf "\033]0;%s@overlord\007" "$__overlord_user"'
  case "$-" in
    *i*) printf '\033]0;%s@overlord\007' "$__overlord_user" ;;
  esac
fi
