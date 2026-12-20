# Changelog

## Unreleased

- Lights that miss a command no longer stay on: every control is read back and resent on a fresh connection until the bulb reports it (up to two resends), from the web page, the API and timers alike.
- A write that fails on a dropped socket is retried at once on a new connection.

## 1.0.0

- Local control for the legacy TCP 5577 type-53 RGB and warm/cool-white profile.
- Add, verify, rename, and remove your own bulbs.
- Individual and grouped power, brightness, color, and temperature controls.
- Dark/light themes, responsive controls, scenes, and off timers.
- Private local settings and a simulator for previews.
