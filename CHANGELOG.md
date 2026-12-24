# Changelog

## 0.88.0-rc.1 · December 24, 2026

Install with `react-native-roku@0.88.4-rc.2`. The optional renderer peer is
`>=0.88.4-rc.2 <0.89.0-0` across the 21 supported library bindings.

- **Breaking preview change.** Use the original `react-native-video@6.20.0`
  import and `VideoRef`. Move Roku callbacks and range queries to a scoped
  `SceneVideoObserver` from `react-native-roku/primitives`. The companion
  no longer exports `/video`. See the [migration steps](README.md#migration-details).
- Add native DRM configuration, SRT and TTML sidecars and a bitrate ceiling.
  Widevine playback ran on both reference devices. PlayReady and bandwidth
  limits have host checks only.
- Use the original Screens, Gesture Handler, Expo Image and Expo File System
  entries. Keep the CSS Interop alias. Reanimated and Worklets need no alias.
- Check renderer imports and field introductions against the reviewed
  binding ledger. An explicit binding level also sets a peer minimum.
