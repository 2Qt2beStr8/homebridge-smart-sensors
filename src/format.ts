export type Language = 'en' | 'de';

/** One HomeKit value, as a bridge reports it. */
export interface Reading {
  /** HomeKit type, for example CurrentTemperature. */
  type: string;
  /** HomeKit type of the service, for example Lightbulb. */
  service: string;
  value: string | number | boolean | null | undefined;
  unit?: string | undefined;
  minStep?: number | undefined;
}

export interface FormatOptions {
  language: Language;
  fahrenheit: boolean;
}

type Words = Record<Language, string[]>;

const ON_OFF: Words = { en: ['off', 'on'], de: ['aus', 'an'] };
const NO_YES: Words = { en: ['no', 'yes'], de: ['nein', 'ja'] };
const OK_ALARM: Words = { en: ['ok', 'alarm'], de: ['ok', 'Alarm'] };
const DOOR: Words = { en: ['open', 'closed', 'opening', 'closing', 'stopped'], de: ['offen', 'zu', 'öffnet', 'schließt', 'gestoppt'] };
const LOCK: Words = { en: ['unlocked', 'locked', 'jammed', 'unknown'], de: ['offen', 'verriegelt', 'klemmt', 'unbekannt'] };
const HEATING: Words = { en: ['off', 'heating', 'cooling', 'auto'], de: ['aus', 'heizt', 'kühlt', 'auto'] };

/** The words for HomeKit values that are only numbers. The index is the HomeKit value. */
const WORDS: Record<string, Words> = {
  Active: ON_OFF,
  On: ON_OFF,
  AirQuality: { en: ['unknown', 'excellent', 'good', 'fair', 'inferior', 'poor'], de: ['unbekannt', 'sehr gut', 'gut', 'mittel', 'mäßig', 'schlecht'] },
  CarbonDioxideDetected: { en: ['ok', 'too high'], de: ['ok', 'zu hoch'] },
  CarbonMonoxideDetected: OK_ALARM,
  ChargingState: { en: ['not charging', 'charging', 'not chargeable'], de: ['lädt nicht', 'lädt', 'nicht ladbar'] },
  ContactSensorState: { en: ['closed', 'open'], de: ['zu', 'offen'] },
  CurrentDoorState: DOOR,
  TargetDoorState: DOOR,
  CurrentHeaterCoolerState: { en: ['off', 'idle', 'heating', 'cooling'], de: ['aus', 'bereit', 'heizt', 'kühlt'] },
  CurrentHeatingCoolingState: HEATING,
  TargetHeatingCoolingState: HEATING,
  FilterChangeIndication: { en: ['ok', 'change'], de: ['ok', 'wechseln'] },
  InUse: ON_OFF,
  LeakDetected: { en: ['dry', 'water'], de: ['trocken', 'Wasser'] },
  LockCurrentState: LOCK,
  LockTargetState: LOCK,
  MotionDetected: { en: ['no motion', 'motion'], de: ['keine Bewegung', 'Bewegung'] },
  OccupancyDetected: { en: ['empty', 'occupied'], de: ['frei', 'belegt'] },
  OutletInUse: NO_YES,
  SecuritySystemCurrentState: { en: ['home', 'away', 'night', 'off', 'alarm'], de: ['zu Hause', 'abwesend', 'Nacht', 'aus', 'Alarm'] },
  SecuritySystemTargetState: { en: ['home', 'away', 'night', 'off'], de: ['zu Hause', 'abwesend', 'Nacht', 'aus'] },
  SmokeDetected: { en: ['ok', 'smoke'], de: ['ok', 'Rauch'] },
  StatusLowBattery: { en: ['ok', 'low'], de: ['ok', 'schwach'] },
};

/** Units of HomeKit types that do not name one themselves. */
const UNITS: Record<string, string> = {
  Consumption: ' W',
  TotalConsumption: ' kWh',
  Voltage: ' V',
  ElectricCurrent: ' A',
  AirPressure: ' hPa',
  CarbonDioxideLevel: ' ppm',
  CarbonDioxidePeakLevel: ' ppm',
  CarbonMonoxideLevel: ' ppm',
  CarbonMonoxidePeakLevel: ' ppm',
  PM2_5Density: ' µg',
  PM10Density: ' µg',
  VOCDensity: ' µg',
};

/** Whether the numbers of this type are states with a name, such as open and closed. */
export function isWord(type: string): boolean {
  return Object.hasOwn(WORDS, type);
}

function decimals(minStep: number | undefined): number {
  if (minStep === undefined || minStep >= 1) {
    return minStep === undefined ? 1 : 0;
  }
  return Math.min(2, Math.ceil(-Math.log10(minStep)));
}

function numberText(value: number, places: number, language: Language): string {
  // Number() removes zeros at the end: 21.50 becomes 21.5.
  const text = String(Number(value.toFixed(places)));
  return language === 'de' ? text.replace('.', ',') : text;
}

function durationText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) {
    return `${Math.round(seconds)} s`;
  }
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
}

/** The text of a value with its unit. Undefined if there is no value. */
export function valueText(reading: Reading, options: FormatOptions): string | undefined {
  const { type, unit } = reading;
  const { language } = options;
  const value = typeof reading.value === 'boolean' ? Number(reading.value) : reading.value;
  if (value === null || value === undefined || value === '') {
    return undefined;
  }
  if (typeof value === 'string') {
    return value;
  }
  const word = (WORDS[type] ?? (typeof reading.value === 'boolean' ? NO_YES : undefined))?.[language][value];
  if (word !== undefined) {
    return word;
  }
  switch (unit) {
    case 'celsius':
      return options.fahrenheit
        ? `${numberText(value * 9 / 5 + 32, 1, language)}°F`
        : `${numberText(value, 1, language)}°C`;
    case 'percentage':
      return `${numberText(value, 0, language)}%`;
    case 'arcdegrees':
      return `${numberText(value, 0, language)}°`;
    case 'lux':
      return `${numberText(value, 0, language)} lx`;
    case 'seconds':
      return durationText(value);
    default:
      return `${numberText(value, decimals(reading.minStep), language)}${unit ? ` ${unit}` : UNITS[type] ?? ''}`;
  }
}
