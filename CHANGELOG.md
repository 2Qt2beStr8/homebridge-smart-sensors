# Changelog

All notable changes to this project are documented in this file.

## Unreleased

- A value that is the text "false", "off", "0" or "inactive" now counts as not active.

## 1.0.0

First stable version. A critical sensor has been tested with a real device, up to the notification on iPhone and Apple Watch.

- New template: device on or off, for example a light or an iron that is still on.
- Settings page: the search also finds values that do not fit the template, and says so if none of your devices reports what the template needs.
- Settings page: the search and "Show all values" start fresh for every sensor.
- Settings page and guides: a critical message of Apple Home only names the room, not the sensor. So give every critical sensor a room of its own.
- Guides: how to use the values of a device that is already in Apple Home.

## 1.0.0-beta.1

First beta. It has been tested with a real Homebridge and simulated devices, but not yet with real devices and the Home app.

- Create your own sensors for the Home app from the values of all your Homebridge plugins, also of Matter devices.
- Templates: too warm or too cold, open for too long, appliance finished, appliance has stopped, battery low, airing helps, stale air.
- Your own rules: limits and states, combined with AND or OR, with a duration.
- Normal (contact sensor) or critical (leak sensor) messages, or an occupancy or motion sensor.
- No false alarms: a margin at every limit, unknown values change nothing, and the state survives a restart of Homebridge.
- Settings page in English and German, made for the phone.
