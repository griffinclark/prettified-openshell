#!/usr/bin/env bash
# Builds the Mac app and puts it in your Applications folder:
# ~/Applications/Better OpenShell.app, or in INSTALL_DIR. What mac/build.sh
# takes (SIGN_IDENTITY, BUNDLE_ID, OUT) works here too.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bundle_id="${BUNDLE_ID:-io.github.griffinclark.better-openshell-ui}"
name="Better OpenShell.app"

# Its files must not change under a running app, and only you can say when its
# shells may end.
stop_if_open() {
  local open
  open="$(lsappinfo find bundleid="$bundle_id")"
  if [ -n "$open" ]; then
    echo "Quit Better OpenShell first. Quitting ends its open shells." >&2
    exit 1
  fi
}

stop_if_open
"$here/build.sh"
built="$(cd "$here" && cd "${OUT:-build}" && pwd)/$name"

mkdir -p "${INSTALL_DIR:-$HOME/Applications}"
folder="$(cd "${INSTALL_DIR:-$HOME/Applications}" && pwd)"
installed="$folder/$name"

# The old app stays until the new one is complete beside it, and comes back if
# the two cannot be swapped.
staging="$(mktemp -d "$folder/.better-openshell.XXXXXX")"
clean_up() {
  if [ -e "$staging/old.app" ] && [ ! -e "$installed" ]; then
    mv "$staging/old.app" "$installed"
  fi
  rm -rf "$staging"
}
trap clean_up EXIT
ditto "$built" "$staging/$name"
codesign --verify --strict "$staging/$name"

# Building takes a while. The app may have been opened since.
stop_if_open
if [ -e "$installed" ]; then
  mv "$installed" "$staging/old.app"
fi
mv "$staging/$name" "$installed"

echo "Installed $installed"
open "$installed"
