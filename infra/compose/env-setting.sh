# Reads .env settings as Compose does. Sourced by pitr.sh and upgrade-postgres.sh after they set
# ENV_FILE. backup-prod.sh is installed on its own (docs/self-host-backups.md), so it keeps a copy.

trim() {
  local value="$1"
  value="${value#"${value%%[![:space:]]*}"}"
  printf '%s' "${value%"${value##*[![:space:]]}"}"
}

# Unwraps a double-quoted value up to its first unescaped closing quote and decodes Compose escapes.
unquote_double() {
  local input="$1" out="" ch next i=1 len=${#1}
  while ((i < len)); do
    ch="${input:i:1}"
    if [[ "${ch}" == '"' ]]; then
      printf '%s' "${out}"
      return 0
    fi
    if [[ "${ch}" == '\' ]] && ((i + 1 < len)); then
      i=$((i + 1))
      next="${input:i:1}"
      case "${next}" in
        n) out+=$'\n' ;;
        r) out+=$'\r' ;;
        t) out+=$'\t' ;;
        '"' | '\' | '$') out+="${next}" ;;
        *) out+="\\${next}" ;;
      esac
    else
      out+="${ch}"
    fi
    i=$((i + 1))
  done
  return 1
}

# The last value .env gives NAME, read as Compose reads it: without surrounding quotes, a trailing
# comment or a Windows line ending.
setting() {
  local line raw value="" quoted decoded
  [[ -r "${ENV_FILE}" ]] || return 0
  while IFS= read -r line || [[ -n "${line}" ]]; do
    line="$(trim "${line%$'\r'}")"
    [[ "${line}" != "export"[[:space:]]* ]] || line="$(trim "${line#export}")"
    [[ "${line}" == *=* && "$(trim "${line%%=*}")" == "$1" ]] || continue
    raw="${line#*=}"
    value="$(trim "${raw}")"
    quoted="${value:0:1}"
    if [[ "${quoted}" == '"' ]] && decoded="$(unquote_double "${value}")"; then
      value="${decoded}"
    elif [[ "${quoted}" == "'" && "${value:1}" == *"'"* ]]; then
      value="${value:1}"
      value="${value%%"'"*}"
    else
      value="$(trim "${raw%%[[:space:]]#*}")"
    fi
  done <"${ENV_FILE}"
  printf '%s' "${value}"
}
