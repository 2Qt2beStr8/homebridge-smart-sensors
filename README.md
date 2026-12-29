# Smart Sensors for Homebridge

### 🇩🇪 [Deutsche Anleitung: hier klicken](https://github.com/2Qt2beStr8/homebridge-smart-sensors/blob/main/docs/README.de.md)

<br>

<p align="center">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-smart-sensors/main/logo.png" alt="Logo: a sensor with radio waves under a yellow roof" width="160">
</p>

<p align="center">
  <strong>Create your own sensors for Apple Home, from the values of all your Homebridge devices.</strong><br>
  The fridge gets too warm. A window has been open for 20 minutes. The laundry is done. A battery is low.
</p>

<p align="center">
  <a href="https://github.com/homebridge/plugins/wiki/Certified-by-Homebridge"><img alt="Certified by Homebridge" src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/homebridge/plugins/latest/assets/badges/@2qt2bestr8/homebridge-smart-sensors.json&amp;style=for-the-badge&amp;logo=homebridge&amp;logoColor=white"></a>
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-smart-sensors"><img src="https://img.shields.io/npm/v/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="npm"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-smart-sensors"><img src="https://img.shields.io/npm/dt/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="npm downloads"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-smart-sensors/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/2Qt2beStr8/homebridge-smart-sensors/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-smart-sensors"><img src="https://img.shields.io/github/last-commit/2Qt2beStr8/homebridge-smart-sensors.svg?style=flat-square" alt="GitHub last commit"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-smart-sensors"><img src="https://img.shields.io/node/v/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="node"></a>
    <a href="https://github.com/homebridge/homebridge"><img src="https://img.shields.io/badge/homebridge-1.8%20%7C%202.x-0E94D2?style=flat-square" alt="Homebridge 1.8 and 2.x"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-smart-sensors/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="license"></a>
</p>

> [!NOTE]
> This is the first stable version. See [Testing status](#testing-status) for what has been tested so far. Your feedback is very welcome.

## Screenshots

<p>
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-smart-sensors/main/docs/images/en/list.png" alt="Settings page with sample devices: list of the own sensors" width="300">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-smart-sensors/main/docs/images/en/editor.png" alt="Settings page with sample devices: the sensor Fridge too warm with its limit and time" width="300">
</p>

## Why

Apple Home sends a notification when a sensor changes. But there is no sensor for "the fridge has been too warm for 15 minutes" or "the window is open **and** the heating is on". This plugin creates it. The new sensor is a normal sensor in the Home app: with notifications, automations, Siri and without another app.

## At a glance

| Template | What it reports | Default |
| --- | --- | --- |
| **Too warm or too cold** | A temperature is above or below a limit for some time | Above 8 °C for 15 minutes |
| **Open for too long** | A window, a door or one of several is open | 20 minutes |
| **Device on or off** | A light, an outlet or another device is still on, or is off although it should run | On for 60 minutes |
| **Appliance finished** | The washing machine, dryer or dishwasher is done, from the power of its outlet | Limit is learned |
| **Appliance has stopped** | A freezer, pump or server that should always run needs no power | 180 minutes |
| **Battery low** | One sensor for the batteries of all devices | 15 % or less |
| **Airing helps** | It is humid inside, and the air outside really is drier | 60 %, 2 g/m³ |
| **Stale air** | The CO2 value is too high | Above 1000 ppm for 5 minutes |
| **Your own rule** | Any values, combined with AND or OR | |

- **Works with all brands:** it uses the values that your other Homebridge plugins already offer, also of Matter devices.
- **Normal or critical:** a critical message also gets through when the iPhone is silent.
- **No false alarms:** a value close to its limit does not flutter, an unknown value changes nothing, and a restart of Homebridge neither reports twice nor forgets anything.
- **No cloud, no account:** everything stays in your network.

## Coming soon

These ideas are planned. There is no date, and plans can change.

| Idea | What you get |
| --- | --- |
| **Device does not answer** | A sensor that reports when a device has been gone for some time. |
| **State on the settings page** | See at a glance which sensor is on, and why. |

**What do you miss?** [Tell us your wish](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=feature-request.yml). The form takes a minute, and you are welcome to write in English or German. If your wish is [already there](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues?q=is%3Aissue+label%3Aenhancement), give it a 👍 so we can see what matters most.

## In 3 steps

| Step | What you do |
| :---: | --- |
| **1** | Install `@2qt2bestr8/homebridge-smart-sensors` in Homebridge. |
| **2** | Open the plugin settings, tap **New sensor**, choose a template and a device, and tap **Apply**. |
| **3** | Tap **Save**, restart Homebridge, and turn on the notifications of the new sensor in the Home app. |

## How it works

<p align="center">
  <img src="https://raw.githubusercontent.com/2Qt2beStr8/homebridge-smart-sensors/main/docs/how-it-works.svg" alt="The plugin runs in Homebridge, reads the values of your other plugins and offers new sensors to the Home app." width="640">
</p>

## Contents

- [Requirements](#requirements)
- [Setup](#setup)
- [The templates](#the-templates)
- [Normal or critical](#normal-or-critical)
- [Matter devices](#matter-devices)
- [Good to know](#good-to-know)
- [Configuration](#configuration)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Known limitations](#known-limitations)
- [Testing status](#testing-status)
- [Project roadmap](ROADMAP.md)
- [Support the project](#support-the-project)
- [Disclaimer and license](#disclaimer-and-license)

## Requirements

| Component | Requirement |
| --- | --- |
| Homebridge | 1.8.x or 2.x |
| Node.js | 22 (22.12 or later), 24 or 26 |
| Setting in the Homebridge UI | **Enable UI Accessory Control** is on. It often already is. |

The plugin reads the values the same way as the **Accessories** page of the Homebridge UI. If that page shows your devices, you are ready. If not, turn on **Enable UI Accessory Control** under **Settings > Startup & Environment** and restart Homebridge. Please read [Security](#security) first.

## Setup

1. In the Homebridge UI, go to **Plugins**, search for `@2qt2bestr8/homebridge-smart-sensors` and install it.
2. Open the plugin settings and tap **New sensor**. Choose what the sensor should report.
3. The plugin searches your devices. This takes up to 30 seconds. Tap the value, and change the limit and the time if you like.
4. Tap **Apply**, then **Save** at the bottom, and restart Homebridge.
5. The sensor appears in the Home app. Open its settings there and turn on **Notifications**.

The settings page is in German if Homebridge is shown in German, and in English for every other language.

It is a good idea to run the plugin as a [child bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges). A restart then only affects this plugin. A child bridge has to be added to the Home app once.

## The templates

### Too warm or too cold, open for too long, device on or off, stale air, your own rule

These are the same thing with different defaults. One or more values have to meet a condition for some time.

| Setting | Meaning |
| --- | --- |
| Value | Any value of any plugin. The list first shows what fits the template. **Show all values** shows the rest. |
| Condition | Numbers: above or below a limit. States: for example open or closed, on or off, motion or no motion. |
| Several values | **All of them have to apply (AND)** or **One of them is enough (OR)**. |
| For how long? | The sensor turns on after this time. It turns off as soon as the condition is no longer met. |

**The margin:** a value has to come back a bit further than the limit until the sensor turns off: 0.5 °C for temperatures, 2 % for percentages, and a twentieth of the limit for everything else. With a limit of 8 °C, the sensor turns off at 7.5 °C. So it does not flutter.

**OR with a time:** with several windows, the time runs as long as any of them is open.

### Appliance finished

Needs an outlet that measures power. The sensor turns on when the appliance has finished, and turns off after 10 minutes or when the appliance starts again.

- **Finished after:** the power has to stay low for this long. Take more if the appliance makes long breaks.
- **Counts as running from:** leave it empty. The plugin learns the limit from the highest power: a fifth of it, at least 1 W and at most 10 W.

### Appliance has stopped

For everything that should always run. The sensor turns on when the appliance needs no power for longer than its **longest normal pause**, and also when the outlet is off or does not answer for 10 minutes.

A freezer pauses all the time. Start with 180 minutes and take more if it reports without a reason. For a pump or a server, 10 minutes are enough.

### Battery low

One sensor for all devices with a battery, also for new ones. A battery is reported at the limit, or when the device itself says that it is low. If another battery gets low while the sensor is on, it turns off for five seconds, so that you get a new notification. The Homebridge log says which battery it is. You can leave out devices on the settings page.

### Airing helps

Compares how much water the air really holds, in grams per cubic meter. Relative humidity alone is misleading: cold air with 90 % is much drier than warm air with 60 %. The sensor turns on when it is too humid inside and the air outside holds clearly less water. On a muggy summer day, it stays off.

You need a sensor for temperature and humidity inside and one outside. The values of a weather plugin work, too.

## Normal or critical

| Kind of message | In the Home app |
| --- | --- |
| Normal (contact sensor) | "Fridge too warm" was opened. |
| Critical (leak sensor) | A critical alert, also when the iPhone is silent. Apple Home words it like a water leak and only names the room, not the sensor. |
| Occupancy sensor, motion sensor | For automations, or if you like these words better. |

You choose the name, Apple Home chooses the words around it.

**A critical message only names the room**, both in the notification and in the overview of the Home app. So give every critical sensor a room of its own in the Home app, for example "Fridge". Otherwise you cannot tell what it is about. Only use it for things that cannot wait.

If you change the kind later, notifications and automations of this sensor have to be set up again.

## Matter devices

Some plugins offer their devices over Matter instead of HomeKit, for example outlets with a power meter. Homebridge only hands out their values through its web interface, so the plugin needs a login there:

1. In the Homebridge UI, open **User Accounts** and add a user just for this plugin, **without** administrator rights and without two-factor authentication.
2. In the plugin settings, open **Matter devices** and enter this user name and password.

The devices are in the list the next time you create or edit a sensor. If your Homebridge UI has no login at all, you do not have to enter anything.

## Good to know

- **The first minute:** after a restart, the sensors keep their state for one minute. Many plugins report wrong values such as 0 °C until they have reached their devices.
- **Unknown values:** if a value is missing, for example because its bridge restarts, the sensor keeps its state.
- **Do you use [Tuya Auto](https://github.com/2Qt2beStr8/homebridge-tuya-auto), too?** It can already report when an appliance has finished or stopped. Use one of the two, or you get the message twice.
- **Names:** a sensor keeps its room and its automations when you change its name or its rule.

## Configuration

The settings page writes this for you. Example for `config.json`:

```json
{
  "platform": "SmartSensors",
  "name": "Smart Sensors",
  "sensors": [
    {
      "id": "8cf55a16bc86",
      "name": "Fridge too warm",
      "kind": "rule",
      "show": "leak",
      "match": "all",
      "conditions": [
        { "source": "0E:11:22:33:44:01/5/8/CurrentTemperature", "title": "Fridge: Temperature", "when": "above", "limit": 8, "margin": 0.5 }
      ],
      "minutes": 15
    }
  ]
}
```

| Setting | Meaning |
| --- | --- |
| `kind` | `rule`, `finished`, `stopped`, `battery` or `ventilation` |
| `show` | `contact`, `leak`, `occupancy` or `motion` |
| `match` | `all` (AND) or `any` (OR) |
| `when` | `above`, `below`, `active` or `inactive` |
| `limit` | Temperatures are always in degrees Celsius here, also if the settings page shows Fahrenheit |
| `margin` | Optional and only here: your own margin instead of the automatic one. `0` turns it off |
| `temperatureUnit` | `celsius` or `fahrenheit`, for the settings page and the log |
| `debug` | Write more to the log |

## Security

- The plugin only talks to your own Homebridge. It only reads values and never switches a device. It sends nothing to the internet and collects no data.
- **Enable UI Accessory Control**, also called insecure mode: with it, anyone in your network who knows the PIN of your Homebridge can control its devices. In most home networks this is fine, but do not use it if strangers are in your network.
- **Matter devices** need the login of a Homebridge user. Create one without administrator rights just for this plugin. It is stored in the `config.json` of Homebridge, so do not share your backups.
- **Not for emergencies:** this plugin does not replace smoke, water or medical alarms. A message can fail to arrive, for example without power or internet.

## Troubleshooting

| Log | What to do |
| --- | --- |
| `No values can be read from Homebridge` | Turn on **Enable UI Accessory Control**, see [Requirements](#requirements). In Docker, use the `host` network mode. |
| `The values of Matter devices cannot be read` | The rest of the line says why. See [Matter devices](#matter-devices). |
| `was not found in Homebridge` | The device is gone or was set up again. Edit the sensor and choose the value again. |
| `The sensor does not work. Open it in the plugin settings.` | Something is missing in the settings of this sensor. The rest of the line says what. |
| `the outlet reports 0 W` | Many outlets report very small loads as 0 W. Then the plugin cannot tell whether the appliance is running. |

**The sensor turns on, but there is no notification?** Open the sensor in the Home app, then its settings, and turn on the notifications under **Status and Notifications**, on every iPhone that should get them. The iPhone also has to allow notifications of the Home app, and a home hub is needed. A notification only comes when the sensor changes from off to on. If you change a rule for a test, wait until the Home app shows the sensor as off, or create a new sensor with a time of 5 minutes.

Still stuck? Turn on **Write more to the log** under **More settings** and [report a bug](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=bug-report.yml), or tell us about a [value that is missing or wrong](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=value-problem.yml).

## Known limitations

- Devices that are connected to Apple Home directly, not through Homebridge, cannot be read. If there is a Homebridge plugin for such a device, install it as a child bridge and do not add this bridge to the Home app. Its values can be read anyway, and the device does not appear twice.
- The words of a notification come from Apple Home. Only the name can be chosen.
- Values of Matter devices are not available while the web interface of Homebridge uses HTTPS.
- A few plugins use value types of their own that are not generally known. They do not appear in the list.

## Testing status

| | Status |
| --- | --- |
| Automatic tests on Node.js 22, 24 and 26 | Yes |
| Real Homebridge 2 with simulated devices: find values, turn sensors on and off, restart | Yes, automatically with every change |
| Settings page in the real Homebridge UI: create, change and delete sensors | Yes, automatically with every change |
| Real devices and the Home app | A critical sensor and its notification on iPhone and Apple Watch: yes. The other kinds: not yet |
| Values of Matter devices | Not yet |

Does it work for you? [Tell us what works](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=sensor-works.yml).

## Support the project

The plugin is free and stays free. If you like it, you can [buy me a coffee with PayPal](https://www.paypal.me/2Qt2beStr8). It is voluntary, and it does not unlock anything.

## Disclaimer and license

- This is an independent hobby project. It is **not an official product of Apple or Homebridge**. Neither of them is involved in it or is responsible for it.
- Apple, Apple Home, HomeKit, Siri, iPhone, Matter, Tuya, Homebridge and all other product and company names belong to their respective owners. They are only used to describe what the plugin works with.
- The software is provided "as is", without warranty of any kind, and you use it at your own risk. See the [license](./LICENSE).

**License:** [MIT](./LICENSE). Release history: [CHANGELOG](./CHANGELOG.md).
