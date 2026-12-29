# Roadmap

🇩🇪 [Deutsche Version](docs/de/Roadmap.md) · [Back to the README](README.md)

This roadmap describes the direction of Smart Sensors for Homebridge. Priorities may change as feedback comes in.

## Current focus

- [x] **Own rules:** limits, durations, AND and OR with the values of all Homebridge plugins.
- [x] **Templates:** too warm or too cold, open for too long, device on or off, appliance finished, appliance has stopped, battery low, airing helps, stale air.
- [x] **Settings page** in English and German, made for the phone.
- [x] **Values of Matter devices**, for example the power of an outlet.
- [x] **Stable version 1.0.0**.
- [ ] **More tests with real devices** and the Home app. The [testing status](README.md#testing-status) says what is still missing.

## Ideas for later

- [ ] **Device does not answer:** a sensor that reports when a device has been gone for some time.
- [ ] **State on the settings page:** see at a glance which sensor is on, and why.

Do you miss something? [Tell us your wish](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=feature-request.yml).

## Release policy

- Beta releases are for gathering feedback and for tests with real devices.
- Every version has to pass the automatic tests on Node.js 22, 24 and 26, and with a real Homebridge.
- The [testing status](README.md#testing-status) in the README says what has really been tested. Automatic tests alone do not count as a test with real devices.
