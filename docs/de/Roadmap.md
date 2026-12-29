# Roadmap

🇬🇧 [English version](../../ROADMAP.md) · [Zurück zur deutschen Anleitung](../README.de.md)

Hier steht, wohin sich Smart Sensors für Homebridge entwickeln soll. Die Reihenfolge kann sich ändern, je nachdem, welche Rückmeldungen kommen.

## Woran gearbeitet wird

| Thema | Stand | Worum es geht |
| --- | --- | --- |
| **Eigene Regeln** | Fertig | Grenzwerte, Dauer, UND und ODER mit den Werten aller Homebridge-Plugins. |
| **Vorlagen** | Fertig | Zu warm oder zu kalt, zu lange offen, Gerät fertig, Gerät steht, Batterie schwach, Lüften lohnt sich, Luft verbraucht. |
| **Einstellungsseite** | Fertig | Auf Deutsch und Englisch, für das Handy gemacht. |
| **Matter-Werte** | Fertig | Zum Beispiel die Leistung einer Steckdose. |
| **Tests mit echten Geräten** | Offen | Auch in der Home-App. |
| **Stabile Version 1.0.0** | Offen | Wenn die Tests mit echten Geräten bestanden sind. |

## Ideen für später

| Thema | Worum es geht |
| --- | --- |
| **Gerät antwortet nicht** | Ein Sensor, der meldet, wenn ein Gerät eine Zeit lang weg ist. |
| **Zustand auf der Einstellungsseite** | Auf einen Blick sehen, welcher Sensor gerade meldet und warum. |

Fehlt dir etwas? [Schreib uns deinen Wunsch](https://github.com/2Qt2beStr8/homebridge-smart-sensors/issues/new?template=feature-request.yml), gerne auf Deutsch.

## Wie Versionen erscheinen

- **Betas** sind zum Ausprobieren da und sammeln Rückmeldungen.
- Jede Version muss die **automatischen Tests** mit Node.js 22, 24 und 26 und mit einer echten Homebridge bestehen.
- Der [Teststand](../README.de.md#teststand) zeigt, was wirklich getestet ist. Automatische Tests allein zählen nicht als Test mit echten Geräten.
