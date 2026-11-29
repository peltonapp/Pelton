#!/bin/sh
# Adds what Pelton needs to an iOS Info.plist that the Wails templates do not
# write: the scene manifest current iOS requires, and the app icon's name.
# Safe to run more than once.
set -e

PLIST="$1"
[ -f "$PLIST" ] || exit 0
PB=/usr/libexec/PlistBuddy

if ! $PB -c 'Print :UIApplicationSceneManifest' "$PLIST" >/dev/null 2>&1; then
  $PB -c 'Add :UIApplicationSceneManifest dict' "$PLIST"
  $PB -c 'Add :UIApplicationSceneManifest:UIApplicationSupportsMultipleScenes bool false' "$PLIST"
  $PB -c 'Add :UIApplicationSceneManifest:UISceneConfigurations dict' "$PLIST"
  $PB -c 'Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication array' "$PLIST"
  $PB -c 'Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0 dict' "$PLIST"
  $PB -c 'Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0:UISceneConfigurationName string Default' "$PLIST"
  $PB -c 'Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0:UISceneDelegateClassName string PeltonSceneDelegate' "$PLIST"
fi

if ! $PB -c 'Print :CFBundleIcons' "$PLIST" >/dev/null 2>&1; then
  $PB -c 'Add :CFBundleIcons dict' "$PLIST"
  $PB -c 'Add :CFBundleIcons:CFBundlePrimaryIcon dict' "$PLIST"
  $PB -c 'Add :CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconName string Pelton' "$PLIST"
  $PB -c 'Add :CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconFiles array' "$PLIST"
  $PB -c 'Add :CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconFiles:0 string Pelton60x60' "$PLIST"
fi
