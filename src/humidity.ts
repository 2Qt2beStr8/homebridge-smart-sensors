/**
 * Grams of water in one cubic meter of air, from the temperature in degrees Celsius and the relative humidity in percent.
 * Magnus formula. Only this number tells whether air from outside makes a room drier: cold air with 90 % holds less water than warm air with 50 %.
 */
export function waterInAir(celsius: number, percent: number): number {
  const saturation = 6.112 * Math.exp((17.62 * celsius) / (243.12 + celsius));
  return (216.7 * saturation * percent) / 100 / (273.15 + celsius);
}
