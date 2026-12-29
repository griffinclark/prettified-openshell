#!/usr/bin/env bash
# Builds the Mac app and moves it to your Applications folder:
# ~/Applications/Prettified Openshell.app, or to INSTALL_DIR. What mac/build.sh
# takes (SIGN_IDENTITY, BUNDLE_ID, OUT) works here too. An app with another
# BUNDLE_ID needs an INSTALL_DIR of its own.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bundle_id="${BUNDLE_ID:-io.github.griffinclark.better-openshell-ui}"
name="Prettified Openshell.app"
folder="${INSTALL_DIR:-$HOME/Applications}"
# The shell leaves this to us in `make mac-install INSTALL_DIR=~/Apps`.
case "$folder" in
  \~ | \~/*) folder="$HOME${folder#\~}" ;;
esac

# Its files must not change under a running app, and only you can say when its
# shells may end.
stop_if_open() {
  local open
  open="$(lsappinfo find bundleid="$bundle_id")"
  if [ -n "$open" ]; then
    echo "Quit Prettified Openshell first. Quitting ends its open shells." >&2
    exit 1
  fi
}

# The two would have the same name, and one would take the other's place, even
# while that one is open.
stop_if_another() {
  local there
  [ -e "$folder/$name" ] || return 0
  there="$(plutil -extract CFBundleIdentifier raw "$folder/$name/Contents/Info.plist" 2>/dev/null || true)"
  if [ "$there" != "$bundle_id" ]; then
    echo "Another app is in $folder: ${there:-one without an ID}, not $bundle_id." >&2
    echo "Name another folder with INSTALL_DIR." >&2
    exit 1
  fi
}

stop_if_open
stop_if_another
"$here/build.sh"
built="$(cd "$here" && cd "${OUT:-build}" && pwd)/$name"

mkdir -p "$folder"
folder="$(cd "$folder" && pwd)"
installed="$folder/$name"

# The old app stays until the new one is complete beside it, and comes back if
# the two cannot be swapped.
staging="$(mktemp -d "$folder/.prettified-openshell.XXXXXX")"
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
# macOS would offer both, and the next build deletes this one.
[ "$built" -ef "$installed" ] || rm -rf "$built"

echo "Installed $installed"
open "$installed"
