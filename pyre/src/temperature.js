// Pyre stores temperatures in Celsius. Reference phase boundaries are in kelvin.
export const celsius = (kelvin        ) => kelvin - 273.15;
export const MIN_TEMPERATURE = celsius(0);
export const MAX_TEMPERATURE = celsius(9999);
const ambient = 20;

export function clampTemperature(value        ) {
  return Number.isNaN(value) ? ambient : Math.max(MIN_TEMPERATURE, Math.min(MAX_TEMPERATURE, value));
}

export function brushTemperature(temperature        , delta        ) {
  // Keep fine control around freezing and boiling. A hotter sample takes a
  // larger step in either direction, so crossing the full range stays practical.
  const gain = 1 + Math.max(0, temperature - 300) / 320;
  return clampTemperature(temperature + delta * gain);
}

const hotSpan = Math.log1p((MAX_TEMPERATURE - ambient) / 180);
export function heatIndex(temperature        ) {
  const t = clampTemperature(temperature);
  const index = t <= ambient
    ? 78 * (t - MIN_TEMPERATURE) / (ambient - MIN_TEMPERATURE)
    : 78 + 177 * Math.log1p((t - ambient) / 180) / hotSpan;
  return Math.round(index);
}

// Display unit: a per-person preference, never part of a chamber. The engine
// always works in °C.
                                              
export const UNIT_SUFFIX                                  = { C: '°C', K: 'K', F: '°F' };
let displayUnit                  = 'C';
export const temperatureUnit = () => displayUnit;
export function setTemperatureUnit(unit                 ) {
  displayUnit = unit === 'K' || unit === 'F' ? unit : 'C';
}
/** °C in the display unit. */
export const toDisplay = (temperature        , unit = displayUnit) =>
  unit === 'K' ? temperature + 273.15 : unit === 'F' ? temperature * 9 / 5 + 32 : temperature;

import { lang } from './lang.js';

const formats                                    = {
  pl: new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2, useGrouping: false }),
  en: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2, useGrouping: false }),
};
/** The number alone, in the display unit ("−18,5" po polsku, "−18.5" after that). */
export function temperatureNumber(temperature        , unit = displayUnit) {
  return formats[lang.get()].format(toDisplay(temperature, unit)).replace('-', '−');
}
export function formatTemperature(temperature        , unit = displayUnit) {
  return temperatureNumber(temperature, unit) + ' ' + UNIT_SUFFIX[unit];
}
