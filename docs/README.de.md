<p align="center">
  <img src="../logo.png" alt="Logo: ein Sensor mit Funkwellen unter einem gelben Dach" width="160">
</p>

# Smart Sensors für Homebridge

<p align="center">
  <a href="https://github.com/homebridge/plugins/wiki/Certified-by-Homebridge"><img alt="Certified by Homebridge" src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/homebridge/plugins/latest/assets/badges/@2qt2bestr8/homebridge-smart-sensors.json&amp;style=for-the-badge&amp;logo=homebridge&amp;logoColor=white"></a>
</p>

🇬🇧 [English version](../README.md)

<p align="center">
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-smart-sensors"><img src="https://img.shields.io/npm/v/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="npm"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-smart-sensors"><img src="https://img.shields.io/npm/dt/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="npm downloads"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-smart-sensors/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/2Qt2beStr8/homebridge-smart-sensors/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-smart-sensors"><img src="https://img.shields.io/github/last-commit/2Qt2beStr8/homebridge-smart-sensors.svg?style=flat-square" alt="GitHub last commit"></a>
    <a href="https://www.npmjs.com/package/@2qt2bestr8/homebridge-smart-sensors"><img src="https://img.shields.io/node/v/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="node"></a>
    <a href="https://github.com/homebridge/homebridge"><img src="https://img.shields.io/badge/homebridge-1.8%20%7C%202.x-0E94D2?style=flat-square" alt="Homebridge 1.8 and 2.x"></a>
    <a href="https://github.com/2Qt2beStr8/homebridge-smart-sensors/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@2qt2bestr8/homebridge-smart-sensors.svg?style=flat-square" alt="license"></a>
</p>

Mit diesem Plugin für [Homebridge](https://homebridge.io) baust du dir **eigene Sensoren für Apple Home**, aus den Werten aller deiner Homebridge-Geräte: Der Kühlschrank wird zu warm. Ein Fenster ist seit 20 Minuten offen. Die Wäsche ist fertig. Eine Batterie ist schwach. Es ist kostenlos und Open Source.

> [!NOTE]
> Das ist die erste stabile Version. Unter [Teststand](#teststand) steht, was bisher getestet ist. Rückmeldungen sind sehr willkommen.

<p align="center">
  <img src="how-it-works.de.svg" alt="Das Plugin läuft in Homebridge, liest die Werte deiner anderen Plugins und gibt neue Sensoren an die Home-App." width="640">
</p>

**Inhalt:** [Wozu?](#wozu) · [Funktionen](#das-kann-das-plugin) · [Bald verfügbar](#bald-verfügbar) · [Voraussetzungen](#das-brauchst-du) · [Installation](#installation-schritt-für-schritt) · [Vorlagen](#die-vorlagen) · [Normal oder kritisch](#normal-oder-kritisch) · [Matter-Geräte](#matter-geräte) · [Gut zu wissen](#gut-zu-wissen) · [Einstellungen](#einstellungen) · [Sicherheit](#sicherheit) · [Hilfe](#hilfe-bei-problemen) · [Teststand](#teststand) · [Roadmap](de/Roadmap.md)

## So sieht es aus

<p>
  <img src="images/de/list.png" alt="Einstellungsseite mit Beispielgeräten: Liste der eigenen Sensoren" width="300">
  <img src="images/de/editor.png" alt="Einstellungsseite mit Beispielgeräten: Sensor „Kühlschrank zu warm“ mit Grenzwert und Dauer" width="300">
</p>

## Wozu?

Apple Home schickt eine Mitteilung, wenn sich ein Sensor ändert. Einen Sensor für „der Kühlschrank ist seit 15 Minuten zu warm“ oder „das Fenster ist offen **und** die Heizung läuft“ gibt es aber nicht. Dieses Plugin baut ihn. Der neue Sensor ist in der Home-App ein ganz normaler Sensor: mit Mitteilungen, Automationen, Siri und ohne eine weitere App.

## Das kann das Plugin

| Vorlage | Was sie meldet | Voreinstellung |
| --- | --- | --- |
| **Zu warm oder zu kalt** | Eine Temperatur liegt eine Zeit lang über oder unter einem Grenzwert | Über 8 °C, 15 Minuten lang |
| **Zu lange offen** | Ein Fenster, eine Tür oder eines von mehreren ist offen | 20 Minuten |
| **Gerät an oder aus** | Ein Licht, eine Steckdose oder ein anderes Gerät ist noch an, oder es ist aus, obwohl es laufen soll | 60 Minuten lang an |
| **Gerät fertig** | Waschmaschine, Trockner oder Spülmaschine ist fertig, erkannt an der Leistung der Steckdose | Grenzwert wird gelernt |
| **Gerät steht** | Ein Gefrierschrank, eine Pumpe oder ein Server, der immer laufen soll, braucht keinen Strom | 180 Minuten |
| **Batterie schwach** | Ein Sensor für die Batterien aller Geräte | 15 % oder weniger |
| **Lüften lohnt sich** | Innen ist es feucht, und die Luft draußen ist wirklich trockener | 60 %, 2 g/m³ |
| **Luft verbraucht** | Der CO2-Wert ist zu hoch | Über 1000 ppm, 5 Minuten lang |
| **Eigene Regel** | Beliebige Werte, kombiniert mit UND oder ODER | |

- **Für alle Marken:** Das Plugin nutzt die Werte, die deine anderen Homebridge-Plugins schon liefern, auch von Matter-Geräten.
- **Normal oder kritisch:** Eine kritische Meldung kommt auch durch, wenn das iPhone stumm ist.
- **Kein Fehlalarm:** Ein Wert nahe am Grenzwert flattert nicht, ein unbekannter Wert ändert nichts, und ein Neustart von Homebridge meldet nichts doppelt und vergisst nichts.
- **Keine Cloud, kein Konto:** Alles bleibt in deinem Netzwerk.

## Bald verfügbar

Diese Ideen sind geplant. Einen Termin gibt es nicht, und Pläne können sich ändern.

| Idee | Was du davon hast |
| --- | --- |
| **Gerät antwortet nicht** | Ein Sensor, der meldet, wenn ein Gerät eine Zeit lang weg ist. |
| **Zustand auf der Einstellungsseite** | Auf einen Blick sehen, welcher Sensor gerade meldet und warum. |

**Was fehlt dir?** [Schreib uns deinen Wunsch](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=feature-request.yml), gerne auf Deutsch. Das Formular dauert eine Minute. Gibt es deinen Wunsch [schon](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues?q=is%3Aissue+label%3Aenhancement)? Dann gib ihm einen 👍, damit wir sehen, was am wichtigsten ist.

## Das brauchst du

- ein laufendes **Homebridge**, Version 1.8 oder 2
- **Node.js** 22 (ab 22.12), 24 oder 26
- in den Homebridge-Einstellungen die eingeschaltete **Gerätesteuerung über UI**, das ist oft schon so

Das Plugin liest die Werte auf demselben Weg wie die Seite **Geräte** der Homebridge-Oberfläche. Siehst du dort deine Geräte, ist alles bereit. Wenn nicht, schalte in den Homebridge-Einstellungen unter **Start & Umgebung** die **Gerätesteuerung über UI** ein und starte Homebridge neu. Lies bitte vorher den Abschnitt [Sicherheit](#sicherheit).

## Installation Schritt für Schritt

1. Öffne die Homebridge-Oberfläche, gehe zu **Plugins**, suche nach `@2qt2bestr8/homebridge-smart-sensors` und installiere das Plugin.
2. Öffne die Einstellungen des Plugins und tippe auf **Neuer Sensor**. Wähle, was der Sensor melden soll.
3. Das Plugin sucht deine Geräte. Das dauert bis zu 30 Sekunden. Tippe den Wert an und ändere bei Bedarf Grenzwert und Dauer.
4. Tippe auf **Übernehmen**, dann unten auf **Speichern**, und starte Homebridge neu.
5. Der Sensor erscheint in der Home-App. Öffne dort seine Einstellungen und schalte die **Mitteilungen** ein.

Die Einstellungsseite ist deutsch, wenn Homebridge auf Deutsch ist, sonst englisch.

Empfohlen ist, das Plugin in einer eigenen [Child Bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges) laufen zu lassen, also in einem getrennten Prozess. Dann betrifft ein Neustart nur dieses Plugin. Eine Child Bridge musst du einmal in der Home-App hinzufügen.

## Die Vorlagen

### Zu warm oder zu kalt, zu lange offen, Gerät an oder aus, Luft verbraucht, eigene Regel

Das ist alles dasselbe, nur mit anderen Voreinstellungen. Ein oder mehrere Werte müssen eine Zeit lang eine Bedingung erfüllen.

| Einstellung | Bedeutung |
| --- | --- |
| Wert | Jeder Wert jedes Plugins. Die Liste zeigt zuerst, was zur Vorlage passt. **Alle Werte zeigen** bringt den Rest. |
| Bedingung | Bei Zahlen: über oder unter einem Grenzwert. Bei Zuständen: zum Beispiel offen oder geschlossen, an oder aus, Bewegung oder keine. |
| Mehrere Werte | **Alle müssen zutreffen (UND)** oder **Einer genügt (ODER)**. |
| Wie lange? | Erst nach dieser Zeit meldet sich der Sensor. Er geht sofort wieder aus, wenn die Bedingung nicht mehr erfüllt ist. |

**Der Abstand:** Ein Wert muss etwas weiter zurückgehen als bis zum Grenzwert, damit der Sensor wieder ausgeht: 0,5 °C bei Temperaturen, 2 % bei Prozentwerten und ein Zwanzigstel des Grenzwerts bei allem anderen. Bei einem Grenzwert von 8 °C geht der Sensor also bei 7,5 °C aus. So flattert nichts.

**ODER mit Dauer:** Bei mehreren Fenstern läuft die Zeit, solange irgendeines davon offen ist.

### Gerät fertig

Braucht eine Steckdose, die die Leistung misst. Der Sensor geht an, wenn das Gerät fertig ist, und nach 10 Minuten wieder aus, oder wenn das Gerät neu startet.

- **Fertig nach:** So lange muss die Leistung niedrig bleiben. Nimm mehr, wenn das Gerät lange Pausen macht.
- **Gilt als laufend ab:** Einfach leer lassen. Das Plugin lernt den Wert aus der höchsten Leistung: ein Fünftel davon, mindestens 1 W und höchstens 10 W.

### Gerät steht

Für alles, was immer laufen soll. Der Sensor geht an, wenn das Gerät länger keinen Strom braucht als seine **längste normale Pause**. Er meldet sich auch, wenn die Steckdose 10 Minuten lang aus ist oder nicht antwortet.

Ein Gefrierschrank macht ständig Pausen. Beginne mit 180 Minuten und nimm mehr, wenn er sich grundlos meldet. Für Pumpe oder Server reichen 10 Minuten.

### Batterie schwach

Ein Sensor für alle Geräte mit Batterie, auch für neue. Gemeldet wird eine Batterie ab dem Grenzwert, oder wenn das Gerät sie selbst als schwach meldet. Wird eine weitere Batterie schwach, während der Sensor schon an ist, geht er für fünf Sekunden aus. So bekommst du eine neue Mitteilung. Welche Batterie es ist, steht im Homebridge-Log. Einzelne Geräte kannst du auf der Einstellungsseite ausnehmen.

### Lüften lohnt sich

Vergleicht, wie viel Wasser wirklich in der Luft ist, in Gramm pro Kubikmeter. Die relative Luftfeuchtigkeit allein täuscht: Kalte Luft mit 90 % ist viel trockener als warme Luft mit 60 %. Der Sensor geht an, wenn es innen zu feucht ist und die Luft draußen deutlich weniger Wasser enthält. An einem schwülen Sommertag bleibt er aus.

Du brauchst je einen Sensor für Temperatur und Luftfeuchtigkeit innen und außen. Die Werte eines Wetter-Plugins gehen auch.

## Normal oder kritisch

| Art der Meldung | In der Home-App |
| --- | --- |
| Normal (Kontaktsensor) | „Kühlschrank zu warm“ wurde geöffnet. |
| Kritisch (Wassersensor) | Ein kritischer Hinweis, auch wenn das iPhone stumm ist. Apple Home schreibt nur „Leck entdeckt“ und den Raum, nicht den Namen des Sensors. |
| Anwesenheitssensor, Bewegungssensor | Für Automationen, oder wenn dir diese Worte besser gefallen. |

Den Namen bestimmst du, die Worte drumherum kommen von Apple Home.

**Eine kritische Meldung nennt nur den Raum**, in der Mitteilung und in der Übersicht der Home-App. Gib jedem kritischen Sensor deshalb in der Home-App einen eigenen Raum, zum Beispiel „Kühlschrank“. Sonst weißt du nicht, worum es geht. Nimm diese Art nur für Dinge, die nicht warten können.

Änderst du später die Art, musst du Mitteilungen und Automationen dieses Sensors neu einrichten.

## Matter-Geräte

Manche Plugins bieten ihre Geräte über Matter statt über HomeKit an, zum Beispiel Steckdosen mit Leistungsmessung. Homebridge gibt deren Werte nur über seine Weboberfläche heraus. Deshalb braucht das Plugin dort einen Login:

1. Öffne in der Homebridge-Oberfläche die Seite **Benutzerkonten** und lege einen eigenen Benutzer für das Plugin an, **ohne** Administratorrechte und ohne Zwei-Faktor-Anmeldung.
2. Öffne in den Einstellungen des Plugins **Matter-Geräte** und trage Benutzername und Passwort ein.

Beim nächsten Anlegen oder Bearbeiten eines Sensors stehen auch diese Geräte in der Liste. Hat deine Homebridge-Oberfläche gar keinen Login, musst du nichts eintragen.

## Gut zu wissen

- **Die erste Minute:** Nach einem Neustart behalten die Sensoren eine Minute lang ihren Zustand. Viele Plugins melden falsche Werte wie 0 °C, bis sie ihre Geräte erreicht haben.
- **Unbekannte Werte:** Fehlt ein Wert, zum Beispiel weil seine Bridge neu startet, behält der Sensor seinen Zustand.
- **Du nutzt auch [Tuya Auto](https://github.com/2Qt2beStr8/homebridge-tuya-auto)?** Das kann schon melden, wenn ein Gerät fertig ist oder steht. Nimm eines von beiden, sonst kommt die Meldung doppelt.
- **Namen:** Ein Sensor behält Raum und Automationen, wenn du seinen Namen oder seine Regel änderst.
- **Geräte, die direkt in Apple Home sind**, also nicht über Homebridge laufen, kann das Plugin nicht lesen. Gibt es für so ein Gerät ein Homebridge-Plugin, installiere es als Child Bridge und füge diese Bridge nicht zur Home-App hinzu. Die Werte lassen sich trotzdem lesen, und das Gerät erscheint nicht doppelt.
- **Matter-Geräte und HTTPS:** Läuft die Homebridge-Oberfläche über HTTPS, sind die Werte von Matter-Geräten nicht verfügbar.
- **Eigene Werttypen:** Einzelne Plugins benutzen Werte, die nicht allgemein bekannt sind. Sie erscheinen nicht in der Liste.

## Einstellungen

Die Einstellungsseite schreibt das für dich. Beispiel für die `config.json`:

```json
{
  "platform": "SmartSensors",
  "name": "Smart Sensors",
  "sensors": [
    {
      "id": "8cf55a16bc86",
      "name": "Kühlschrank zu warm",
      "kind": "rule",
      "show": "leak",
      "match": "all",
      "conditions": [
        { "source": "0E:11:22:33:44:01/5/8/CurrentTemperature", "title": "Kühlschrank: Temperatur", "when": "above", "limit": 8, "margin": 0.5 }
      ],
      "minutes": 15
    }
  ]
}
```

| Einstellung | Bedeutung |
| --- | --- |
| `kind` | `rule` (Regel), `finished` (fertig), `stopped` (steht), `battery` (Batterie) oder `ventilation` (Lüften) |
| `show` | `contact` (Kontaktsensor), `leak` (Wassersensor), `occupancy` (Anwesenheit) oder `motion` (Bewegung) |
| `match` | `all` (UND) oder `any` (ODER) |
| `when` | `above` (über), `below` (unter), `active` (aktiv) oder `inactive` (nicht aktiv) |
| `limit` | Temperaturen stehen hier immer in Grad Celsius, auch wenn die Einstellungsseite Fahrenheit zeigt |
| `margin` | Nur hier möglich und nicht nötig: ein eigener Abstand statt des automatischen. `0` schaltet ihn aus |
| `temperatureUnit` | `celsius` oder `fahrenheit`, für die Einstellungsseite und das Log |
| `debug` | Mehr ins Log schreiben |

## Sicherheit

- Das Plugin spricht nur mit deinem eigenen Homebridge. Es liest nur Werte und schaltet nie ein Gerät. Es schickt nichts ins Internet und sammelt keine Daten.
- Die **Gerätesteuerung über UI** heißt auch „Insecure Mode“. Damit kann jeder in deinem Netzwerk, der die PIN deiner Homebridge kennt, ihre Geräte steuern. In den meisten Heimnetzen ist das in Ordnung. Benutze es aber nicht, wenn Fremde in deinem Netzwerk sind.
- **Matter-Geräte** brauchen den Login eines Homebridge-Benutzers. Lege dafür einen eigenen ohne Administratorrechte an. Er steht in der `config.json` von Homebridge. Gib deine Sicherungen deshalb nicht weiter.
- **Nicht für Notfälle:** Das Plugin ersetzt keine Rauchmelder, Wassermelder oder medizinischen Alarme. Eine Meldung kann ausbleiben, zum Beispiel ohne Strom oder Internet.

## Hilfe bei Problemen

| Log | Was tun |
| --- | --- |
| `No values can be read from Homebridge` | **Gerätesteuerung über UI** einschalten, siehe [Das brauchst du](#das-brauchst-du). In Docker den Netzwerkmodus `host` benutzen. |
| `The values of Matter devices cannot be read` | Der Rest der Zeile nennt den Grund. Siehe [Matter-Geräte](#matter-geräte). |
| `was not found in Homebridge` | Das Gerät ist weg oder wurde neu eingerichtet. Den Sensor bearbeiten und den Wert neu wählen. |
| `The sensor does not work. Open it in the plugin settings.` | In den Einstellungen dieses Sensors fehlt etwas. Der Rest der Zeile sagt, was. |
| `the outlet reports 0 W` | Viele Steckdosen melden sehr kleine Verbraucher als 0 W. Dann kann das Plugin nicht erkennen, ob das Gerät läuft. |

**Der Sensor geht an, aber es kommt keine Mitteilung?** Öffne den Sensor in der Home-App, dann seine Einstellungen, und schalte unter **Status und Mitteilungen** die Mitteilungen ein, auf jedem iPhone, das sie bekommen soll. Auch das iPhone muss Mitteilungen der Home-App erlauben, und eine Steuerzentrale ist nötig. Eine Mitteilung kommt nur, wenn der Sensor von aus auf an wechselt. Änderst du zum Testen eine Regel, warte, bis die Home-App den Sensor als aus zeigt, oder lege einen neuen Sensor mit einer Dauer von 5 Minuten an.

Hilft das nicht, schalte unter **Weitere Einstellungen** die Option **Mehr ins Log schreiben** ein.

**Fehler melden, Rückmeldung geben oder einen Wunsch äußern**

- [Fehler melden](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=bug-report.yml)
- [Ein Wert fehlt oder ist falsch](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=value-problem.yml)
- [Sensor funktioniert](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=sensor-works.yml)
- [Wunsch äußern](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=feature-request.yml)

Die Formulare sind auf Englisch, du kannst sie aber **gerne auf Deutsch ausfüllen**. Das Plugin ist ein Hobbyprojekt, deshalb gibt es keine feste Antwortzeit.

## Teststand

| | Stand |
| --- | --- |
| Automatische Tests mit Node.js 22, 24 und 26 | Ja |
| Echte Homebridge 2 mit simulierten Geräten: Werte finden, Sensoren ein und aus, Neustart | Ja, automatisch bei jeder Änderung |
| Einstellungsseite in der echten Homebridge-Oberfläche: Sensor anlegen, ändern, löschen | Ja, automatisch bei jeder Änderung |
| Echte Geräte und die Home-App | Kritischer Sensor mit Mitteilung auf iPhone und Apple Watch: ja. Die anderen Arten: noch nicht |
| Werte von Matter-Geräten | Noch nicht |

Läuft das Plugin bei dir? [Schreib uns, was funktioniert](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=sensor-works.yml).

## Projekt unterstützen

Das Plugin ist kostenlos und bleibt es auch. Wenn es dir gefällt, kannst du mir [über PayPal einen Kaffee ausgeben](https://www.paypal.me/2Qt2beStr8). Das ist freiwillig und schaltet nichts frei.

## Hinweise und Lizenz

- Dieses Plugin ist ein unabhängiges Hobbyprojekt. Es ist **kein offizielles Produkt von Apple oder Homebridge**. Keiner von ihnen ist daran beteiligt oder dafür verantwortlich.
- Apple, Apple Home, HomeKit, Siri, iPhone, Matter, Tuya, Homebridge und alle anderen Produkt- und Firmennamen gehören ihren jeweiligen Inhabern. Sie werden nur genannt, um zu beschreiben, womit das Plugin funktioniert.
- Die Software wird ohne jede Gewährleistung bereitgestellt, die Nutzung erfolgt auf eigene Gefahr.

Lizenz: [MIT](../LICENSE). Änderungen: [CHANGELOG](../CHANGELOG.md).
