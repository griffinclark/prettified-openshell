#!/usr/bin/env bash
# Tests mac/install.sh in a temporary folder. The build, the signature check,
# the list of open apps and `open` are stand-ins, so no real app is touched.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT
app="Prettified Openshell.app"
ours="io.github.griffinclark.better-openshell-ui"
failures=0

# app_at FOLDER ID VERSION
app_at() {
  mkdir -p "$1/$app/Contents"
  plutil -create xml1 "$1/$app/Contents/Info.plist"
  plutil -insert CFBundleIdentifier -string "$2" "$1/$app/Contents/Info.plist"
  echo "$3" >"$1/$app/version"
}

tool() {
  printf '#!/bin/bash\n%s\n' "$2" >"$root/bin/$1"
  chmod +x "$root/bin/$1"
}

# A home folder with no app in it, and tools that find nothing wrong.
fresh() {
  rm -rf "${root:?}"/*
  mkdir -p "$root/bin" "$root/mac" "$root/home"
  cp "$here/install.sh" "$root/mac/"
  tool lsappinfo ''
  tool codesign ''
  tool open "echo \"\$1\" >'$root/opened'"
  app_at "$root/new" "${1:-$ours}" new
  printf '#!/bin/bash\ntouch "%s/was-built"\nmkdir -p "%s/mac/build"\ncp -R "%s/new/%s" "%s/mac/build/"\n' \
    "$root" "$root" "$root" "$app" "$root" >"$root/mac/build.sh"
  chmod +x "$root/mac/build.sh"
}

# install [NAME=VALUE...]
install() {
  (cd "$root/mac" && env "HOME=$root/home" "PATH=$root/bin:$PATH" "$@" ./install.sh) >"$root/log" 2>&1
}

check() {
  if [ "$2" = "$3" ]; then
    echo "ok   $1"
  else
    echo "FAIL $1: \"$2\", want \"$3\""
    failures=$((failures + 1))
  fi
}

version_in() { cat "$1/$app/version" 2>/dev/null || echo none; }
was_built() { [ -e "$root/was-built" ] && echo yes || echo no; }
unset BUNDLE_ID OUT INSTALL_DIR
applications="$root/home/Applications"

fresh
install
check "installs: exit" $? 0
check "installs into the home folder" "$(version_in "$applications")" new
check "opens the installed app" "$(cat "$root/opened")" "$applications/$app"
check "leaves no second copy" "$(version_in "$root/mac/build")" none
check "leaves nothing else" "$(ls -A "$applications")" "$app"

fresh
app_at "$applications" "$ours" old
install
check "updates" "$(version_in "$applications")" new

fresh
app_at "$applications" "$ours" old
tool lsappinfo 'echo ASN:0x0-0x1:'
install
check "app open: exit" $? 1
check "app open: keeps it" "$(version_in "$applications")" old
check "app open: builds nothing" "$(was_built)" no

fresh
app_at "$applications" "$ours" old
tool lsappinfo "if [ -e '$root/was-built' ]; then echo ASN:0x0-0x1:; fi"
install
check "opened during the build: exit" $? 1
check "opened during the build: keeps it" "$(version_in "$applications")" old

fresh
app_at "$applications" "$ours" old
tool codesign 'exit 1'
install
check "bad signature: exit" $? 1
check "bad signature: keeps the old app" "$(version_in "$applications")" old
check "bad signature: leaves nothing else" "$(ls -A "$applications")" "$app"

fresh example.test
app_at "$applications" "$ours" old
install BUNDLE_ID=example.test
check "another app's place: exit" $? 1
check "another app's place: keeps it" "$(version_in "$applications")" old
check "another app's place: builds nothing" "$(was_built)" no

fresh
# shellcheck disable=SC2088 # As make passes it on.
install 'INSTALL_DIR=~/Apps'
check "a folder in the home folder" "$(version_in "$root/home/Apps")" new

fresh
install "INSTALL_DIR=$root/mac/build"
check "the build folder itself" "$(version_in "$root/mac/build")" new

exit "$((failures > 0))"
