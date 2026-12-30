# Pelton - email client (Wails v3 + Svelte)

.PHONY: build cli build-mac build-win build-linux build-nix dmg run nice-potatoes run-nightly app-dev dev bindings clean tidy deps licenses icon disclaimer sync-docs e2e e2e-manual e2e-app e2e-channel e2e-unported ios-sim ios-device ios-archive android-emulator android-device android-release

# version string injected into the binary. it prefers the latest git tag (with a
# short commit suffix on untagged commits) and falls back to "dev". it is wired
# into main.version via ldflags and shown in the about section.
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
export VERSION

# the wails3 cli, run at the version go.mod pins rather than whatever happens
# to be installed. only the bindings generator and the windows build use it.
# gtk3 keeps the cli itself buildable on Linux with the GTK 3 headers Pelton
# needs anyway; the tag does nothing elsewhere.
WAILS_VERSION := $(shell go list -m -f '{{.Version}}' github.com/wailsapp/wails/v3 2>/dev/null)
WAILS3 := go run -tags gtk3 github.com/wailsapp/wails/v3/cmd/wails3@$(WAILS_VERSION)

# goolm selects mautrix's pure Go Olm for chat encryption. Without it the
# crypto package links libolm through cgo, which Pelton does not ship. Every
# go build, test and vet of the app needs it.
GO_TAGS := goolm

# production build for this OS into build/bin (the .app on macOS). see
# scripts/build.sh. The pelton command line tool comes along in build/bin/cli.
build: cli
	scripts/build.sh

# the pelton command line tool on its own, into build/bin/cli. The app binary
# answers the same commands on macOS and Linux; this one is for Windows and for
# using the tool without a full build.
cli:
	go build -trimpath -ldflags "-s -w -X main.version=$(VERSION)" -o build/bin/cli/pelton$(shell go env GOEXE) ./cmd/pelton

# compile the macOS Liquid Glass app icon (build/darwin/pelton.icon) into the
# built .app via actool. needs a one-time `sudo xcodebuild -runFirstLaunch`.
icon:
	scripts/build-icon.sh

# macOS build that also installs the Liquid Glass icon into the .app, and ships
# the warranty/liability terms inside the bundle so they travel with the copy.
build-mac: build icon
	cp DISCLAIMER.md build/bin/Pelton.app/Contents/Resources/DISCLAIMER.md

# macOS build packaged into a distributable .dmg (build/bin/Pelton.dmg), with a
# drag-to-Applications drop link. Needs create-dmg (`brew install create-dmg`).
dmg: build-mac
	rm -f build/bin/Pelton.dmg
	create-dmg \
		--volname "Pelton" \
		--volicon "build/icons/pelton.icns" \
		--window-size 540 380 \
		--icon-size 128 \
		--icon "Pelton.app" 130 170 \
		--app-drop-link 410 170 \
		--hide-extension "Pelton.app" \
		"build/bin/Pelton.dmg" \
		"build/bin/Pelton.app"

# windows build (amd64) with the NSIS installer. run on Windows with NSIS
# installed; makensis has to be on PATH.
build-win: disclaimer
	NSIS=1 scripts/build.sh

# linux build (amd64), then drop the .desktop launcher next to the binary so it
# is easy to install into ~/.local/share/applications (or a package). needs the
# gtk3 and webkit2gtk-4.1 development packages.
build-linux:
	scripts/build.sh
	cp build/linux/pelton.desktop build/bin/pelton.desktop
	@echo "linux binary + pelton.desktop in build/bin (install the .desktop and an icon named 'pelton')"

# nix packaging build: the frontend and a gtk3 binary named pelton, with no
# git or network (packaging/nix/package.nix passes VERSION).
build-nix:
	cd frontend && pnpm run build
	go build -tags "production gtk3 $(GO_TAGS)" -trimpath -ldflags "-s -w -X main.version=$(VERSION)" -o build/bin/pelton .

# regenerate the typescript bindings in frontend/bindings from the bound go
# methods. run after adding or changing a method on desktop.App.
bindings:
	$(WAILS3) generate bindings -ts -d frontend/bindings -silent -f "-tags=$(GO_TAGS)" ./...

# run the whole app in dev mode: vite serves the frontend with hot reload and
# the app loads it from there. PELTON_DEV points the app at a separate
# Pelton-dev config/database directory (see internal/storage/db.go), so testing
# here never touches a real install's accounts, mail cache or settings. go
# changes need a restart of make run.
run: deps bindings
	scripts/dev.sh

# run the app in the cosmetic demo mode (--potatoes-are-nice): the ui fills with
# fixed potato-themed sample data for website screenshots and never touches real
# accounts, mail or the network. Same dev setup as `run`, just with the flag.
nice-potatoes: deps bindings
	scripts/dev.sh --potatoes-are-nice

# run the app as a nightly build would behave: the launch warning dialog, the
# status bar marker and the nightly name/icon in the about block. PELTON_DEV
# still points it at the dev data directory, so this does not create the real
# nightly one either.
run-nightly: deps bindings
	CHANNEL=nightly scripts/dev.sh

dev: run

# playwright suite against Stalwart in Docker. see e2e/README.md for the
# prerequisites (Docker, trusted test CA, free ports).
e2e: e2e-unported
	e2e/run.sh

# the e2e harness drives the app through the Wails v2 dev server (wails dev
# and its browser IPC), which Wails v3 does not have. Until it is ported every
# e2e target stops here.
e2e-unported:
	@echo "make e2e: the end-to-end suite still drives Wails v2 (wails dev) and has not been ported to Wails v3; it cannot run on this build" >&2
	@exit 1

# same Stalwart, accounts and (smaller) seed as e2e, then the app instead of
# Playwright, so the mailboxes can be added and tried by hand. Quitting Pelton
# tears Stalwart down and wipes the Pelton-e2e-manual data directory.
e2e-manual: e2e-unported
	e2e/manual.sh

# the app as e2e/run.sh and e2e/manual.sh start it: wails dev built as channel
# $(E2E_CHANNEL), so it gets its own data directory, keyring service and
# single-instance lock (Pelton-$(E2E_CHANNEL)) and the scripts can wipe them
# without touching Pelton-dev, which every worktree's `make run` shares.
# PELTON_DEV is removed because it would win over the channel; PELTON_DEVTOOLS
# keeps the developer overlays. The Wails dev server gets its own address:
# `make run` keeps the default 34115, and wails dev only logs a failed bind, so
# sharing it would point Playwright at the developer's Pelton-dev app.
# Dependencies install from the lockfiles only (--frozen-lockfile).
E2E_CHANNEL ?= e2e
E2E_DEVSERVER_PORT ?= 34125
e2e-app: e2e-unported e2e-channel
	go mod download
	cd frontend && pnpm install --frozen-lockfile
	@# wails dev runs frontend:install (a plain pnpm install) when package.json.md5
	@# is missing or stale. Record the checksum it compares, so it skips that.
	cd frontend && { md5sum package.json 2>/dev/null || md5 -r package.json; } | cut -d' ' -f1 | tr -d '\n' >package.json.md5
	wails generate module
	env -u PELTON_DEV PELTON_DEVTOOLS=1 wails dev $(WEBKIT_TAGS) -devserver 127.0.0.1:$(E2E_DEVSERVER_PORT) -ldflags "$(LDFLAGS) -X main.channel=$(E2E_CHANNEL)"

# an empty channel would be the real Pelton data directory, and 34115 is the
# dev server of `make run`. The port must be plain digits (no leading zero, so
# 034115 cannot pass for something other than 34115) from 1 to 65535.
e2e-channel:
	@case "$(E2E_CHANNEL)" in e2e|e2e-*) ;; *) echo "E2E_CHANNEL must be e2e or e2e-<name>, got '$(E2E_CHANNEL)'" >&2; exit 1;; esac
	@p='$(E2E_DEVSERVER_PORT)'; case "$$p" in ''|*[!0-9]*|0*|??????*|34115) ok=;; *) ok=1;; esac; \
	if [ -z "$$ok" ] || [ "$$p" -gt 65535 ]; then echo "E2E_DEVSERVER_PORT must be a port from 1 to 65535 without leading zeros, other than 34115 (make run), got '$$p'" >&2; exit 1; fi

# alias kept for discoverability; identical to run.
app-dev: run

# sync go + npm dependencies (frontend uses pnpm)
deps:
	go mod download
	cd frontend && pnpm install

tidy:
	go mod tidy

# render DISCLAIMER.md into the plain text the windows installer shows on its
# liability page. the result is committed, so this only needs running after an
# edit to DISCLAIMER.md (build-win does it anyway).
disclaimer:
	node scripts/gen-installer-notice.mjs

# build licenses/manifest.json (embedded and shown in the about section).
licenses:
	node scripts/collect-licenses.mjs

clean:
	go clean
	rm -rf build/bin frontend/dist

# the phone apps, from the projects in mobile/. Both build the frontend when
# frontend/dist is missing or stale and the Go side with GOTOOLCHAIN and
# GOCACHE as set. iOS needs Xcode; signing for a device reads the team from
# mobile/ios/Local.xcconfig (copy Local.xcconfig.example). Android needs
# JAVA_HOME and ANDROID_HOME (or ANDROID_SDK_ROOT) with an NDK, or
# ANDROID_NDK_HOME.
MOBILE_BUILD ?= build/mobile
IOS_PROJECT := mobile/ios/Pelton.xcodeproj
IOS_DERIVED ?= $(MOBILE_BUILD)/ios
IOS_BUNDLE_ID := app.pelton.mobile
# the simulator to install on (a UDID, or the booted one) and the device to
# install on (a UDID from `xcrun devicectl list devices`; empty takes the
# first one connected).
IOS_SIM ?= booted
IOS_DEVICE ?=
# the simulator runs the host's architecture; building only that one halves
# the Go build.
IOS_SIM_ARCH ?= $(shell uname -m)
IOS_BUILD = xcodebuild -project $(IOS_PROJECT) -scheme Pelton -derivedDataPath $(IOS_DERIVED)

ANDROID_ID := app.pelton.mobile
# the emulator runs the host's architecture; phones are arm64.
ANDROID_EMULATOR_ABI ?= $(if $(filter x86_64,$(shell uname -m)),x86_64,arm64-v8a)
GRADLE = cd mobile/android && ./gradlew

# debug build, installed and started on the simulator (boot one first:
# xcrun simctl boot <udid>).
ios-sim:
	$(IOS_BUILD) -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' ARCHS=$(IOS_SIM_ARCH) build
	xcrun simctl install $(IOS_SIM) $(IOS_DERIVED)/Build/Products/Debug-iphonesimulator/Pelton.app
	xcrun simctl launch $(IOS_SIM) $(IOS_BUNDLE_ID)

# debug build signed with the team in Local.xcconfig, installed and started on
# a connected iPhone.
ios-device:
	$(IOS_BUILD) -configuration Debug -sdk iphoneos -destination 'generic/platform=iOS' -allowProvisioningUpdates build
	@device='$(IOS_DEVICE)'; \
	if [ -z "$$device" ]; then device=$$(xcrun devicectl list devices --hide-headers 2>/dev/null | awk '/connected/ { print $$3; exit }'); fi; \
	if [ -z "$$device" ]; then echo "no connected iPhone found; pass IOS_DEVICE=<udid>" >&2; exit 1; fi; \
	xcrun devicectl device install app --device "$$device" $(IOS_DERIVED)/Build/Products/Debug-iphoneos/Pelton.app && \
	xcrun devicectl device process launch --device "$$device" $(IOS_BUNDLE_ID)

# release archive for App Store Connect, in $(MOBILE_BUILD)/Pelton.xcarchive.
ios-archive:
	$(IOS_BUILD) -configuration Release -destination 'generic/platform=iOS' -allowProvisioningUpdates archive -archivePath $(MOBILE_BUILD)/Pelton.xcarchive

# debug build for the emulator's architecture, installed and started on the
# running emulator.
android-emulator:
	$(GRADLE) assembleDebug -Ppelton.abis=$(ANDROID_EMULATOR_ABI)
	adb -e install -r mobile/android/app/build/outputs/apk/debug/app-debug.apk
	adb -e shell am start -n $(ANDROID_ID)/.PeltonActivity

# debug build for arm64, installed and started on the connected phone.
android-device:
	$(GRADLE) assembleDebug -Ppelton.abis=arm64-v8a
	adb -d install -r mobile/android/app/build/outputs/apk/debug/app-debug.apk
	adb -d shell am start -n $(ANDROID_ID)/.PeltonActivity

# release APK (GitHub releases) and AAB (Google Play) for arm64 and x86_64,
# both signed with the keystore named by PELTON_ANDROID_KEYSTORE,
# PELTON_ANDROID_KEYSTORE_PASSWORD, PELTON_ANDROID_KEY_ALIAS and
# PELTON_ANDROID_KEY_PASSWORD. Without them both are left unsigned.
android-release:
	$(GRADLE) assembleRelease bundleRelease
	@ls mobile/android/app/build/outputs/apk/release/*.apk mobile/android/app/build/outputs/bundle/release/*.aab

# regenerate docs/contributing/{guidelines,code-of-conduct,dco}.md from the
# canonical CONTRIBUTING.md, CODE_OF_CONDUCT.md and DCO.md at the repo root.
# run this after editing any of those three before building or serving docs.
sync-docs:
	scripts/sync-root-docs.sh
