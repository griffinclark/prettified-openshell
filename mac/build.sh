#!/usr/bin/env bash
# Builds the Mac app, for this Mac: mac/build/Prettified Openshell.app
#
# It is signed with the first Apple Development certificate of the keychain,
# or, without one, for this Mac only. SIGN_IDENTITY names another ("-" is this
# Mac only). BUNDLE_ID makes a second app, with permissions of its own.
set -euo pipefail
cd "$(dirname "$0")"

# The ID keeps an earlier name: macOS ties the permissions you gave the app, and
# its settings, to it.
bundle_id="${BUNDLE_ID:-io.github.griffinclark.better-openshell-ui}"
mkdir -p "${OUT:-build}"
out="$(cd "${OUT:-build}" && pwd)"
app="$out/Prettified Openshell.app"
version="$(git describe --tags --always --dirty 2>/dev/null || echo dev)"

identity="${SIGN_IDENTITY:-$(security find-identity -v -p codesigning |
  sed -n 's/.*"\(Apple Development: .*\)"/\1/p' | head -1)}"

server="$out/openshell-server"
(cd ../frontend && npm run build) &
pages=$!
(cd ../backend && CGO_ENABLED=0 go build -trimpath -o "$server" ./cmd/server) &
backend=$!
swift build -c release
wait "$pages"
wait "$backend"

rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$(swift build -c release --show-bin-path)/App" "$app/Contents/MacOS/Prettified Openshell"
mv "$server" "$app/Contents/MacOS/openshell-server"
cp -R ../frontend/dist "$app/Contents/Resources/web"
# The pages' sources are in the repository, not in the app.
find "$app/Contents/Resources/web" -name '*.map' -delete

swift icon.swift "$out/icon.iconset"
iconutil -c icns -o "$app/Contents/Resources/icon.icns" "$out/icon.iconset"
rm -r "$out/icon.iconset"

# macOS asks the first time a command in the app's shell looks there.
files="A command in the shell for this Mac wants to use files here."
cat >"$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>$bundle_id</string>
  <key>CFBundleName</key><string>Prettified Openshell</string>
  <key>CFBundleExecutable</key><string>Prettified Openshell</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSDocumentsFolderUsageDescription</key><string>$files</string>
  <key>NSDesktopFolderUsageDescription</key><string>$files</string>
  <key>NSDownloadsFolderUsageDescription</key><string>$files</string>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST

codesign --force --options runtime --sign "${identity:--}" "$app/Contents/MacOS/openshell-server"
codesign --force --options runtime --sign "${identity:--}" "$app"
codesign --verify --strict "$app"
echo "Built $app"
