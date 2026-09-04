export type CampWeatherCondition =
  | 'clear'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'storm'
  | 'unknown';

export interface CampWeatherLocation {
  lat: number;
  lng: number;
  elevationM?: number;
  name?: string;
}

export interface CampWeatherCurrent {
  time: string;
  weatherCode: number;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
}

export interface CampWeatherDay {
  date: string;
  weatherCode: number;
  temperatureMinC: number | null;
  temperatureMaxC: number | null;
  precipitationProbabilityPercent: number | null;
  precipitationMm: number | null;
  snowfallCm: number | null;
  windSpeedMaxKmh: number | null;
  windGustMaxKmh: number | null;
}

export interface CampWeatherForecast {
  location: CampWeatherLocation;
  modelElevationM: number | null;
  timezone: string;
  timezoneAbbreviation: string;
  fetchedAt: string;
  current: CampWeatherCurrent | null;
  days: CampWeatherDay[];
}

const OPEN_METEO_FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const DAILY_FIELDS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_probability_max',
  'precipitation_sum',
  'snowfall_sum',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
] as const;
const CURRENT_FIELDS = [
  'temperature_2m',
  'apparent_temperature',
  'weather_code',
  'wind_speed_10m',
  'wind_gusts_10m',
] as const;

function finiteNumber(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function arrayValue(container: Record<string, unknown>, key: string, index: number): unknown {
  const values = container[key];
  return Array.isArray(values) ? values[index] : undefined;
}

function assertLocation(location: CampWeatherLocation): void {
  if(!Number.isFinite(location.lat) || location.lat < -90 || location.lat > 90) {
    throw new RangeError('Weather latitude must be between -90 and 90');
  }
  if(!Number.isFinite(location.lng) || location.lng < -180 || location.lng > 180) {
    throw new RangeError('Weather longitude must be between -180 and 180');
  }
}

export function campWeatherCondition(code: number): CampWeatherCondition {
  if(code === 0 || code === 1) return 'clear';
  if(code === 2 || code === 3) return 'cloudy';
  if(code === 45 || code === 48) return 'fog';
  if([51, 53, 55, 56, 57].includes(code)) return 'drizzle';
  if([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if([95, 96, 99].includes(code)) return 'storm';
  return 'unknown';
}

export function buildOpenMeteoForecastUrl(
  location: CampWeatherLocation,
  forecastDays = 7,
): string {
  assertLocation(location);
  const url = new URL(OPEN_METEO_FORECAST_ENDPOINT);
  url.searchParams.set('latitude', location.lat.toFixed(5));
  url.searchParams.set('longitude', location.lng.toFixed(5));
  if(Number.isFinite(location.elevationM)) {
    url.searchParams.set('elevation', String(Math.round(location.elevationM!)));
  }
  url.searchParams.set('current', CURRENT_FIELDS.join(','));
  url.searchParams.set('daily', DAILY_FIELDS.join(','));
  url.searchParams.set('temperature_unit', 'celsius');
  url.searchParams.set('wind_speed_unit', 'kmh');
  url.searchParams.set('precipitation_unit', 'mm');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', String(Math.min(16, Math.max(1, Math.round(forecastDays)))));
  return url.toString();
}

export function buildWindyLocationUrl(location: CampWeatherLocation, zoom = 11): string {
  assertLocation(location);
  const lat = location.lat.toFixed(4);
  const lng = location.lng.toFixed(4);
  const safeZoom = Math.min(18, Math.max(3, Math.round(zoom)));
  return `https://www.windy.com/${lat}/${lng}?${lat},${lng},${safeZoom}`;
}

export function buildMeteoblueMapUrl(location: CampWeatherLocation, zoom = 11): string {
  assertLocation(location);
  const lat = location.lat.toFixed(4);
  const lng = location.lng.toFixed(4);
  const safeZoom = Math.min(18, Math.max(3, Math.round(zoom)));
  return `https://www.meteoblue.com/en/weather/maps/index#coords=${safeZoom}/${lat}/${lng}`;
}

export function parseOpenMeteoForecast(
  payload: unknown,
  location: CampWeatherLocation,
  fetchedAt = new Date(),
): CampWeatherForecast {
  assertLocation(location);
  const root = record(payload);
  const daily = record(root?.daily);
  const times = daily?.time;
  if(!root || !daily || !Array.isArray(times) || times.length === 0) {
    throw new TypeError('Weather response does not contain a daily forecast');
  }

  const days:CampWeatherDay[] = times.slice(0, 16).flatMap((value, index) => {
    const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
    if(!date) return [];
    return [{
      date,
      weatherCode:Math.round(finiteNumber(arrayValue(daily, 'weather_code', index)) ?? -1),
      temperatureMinC:finiteNumber(arrayValue(daily, 'temperature_2m_min', index)),
      temperatureMaxC:finiteNumber(arrayValue(daily, 'temperature_2m_max', index)),
      precipitationProbabilityPercent:finiteNumber(arrayValue(daily, 'precipitation_probability_max', index)),
      precipitationMm:finiteNumber(arrayValue(daily, 'precipitation_sum', index)),
      snowfallCm:finiteNumber(arrayValue(daily, 'snowfall_sum', index)),
      windSpeedMaxKmh:finiteNumber(arrayValue(daily, 'wind_speed_10m_max', index)),
      windGustMaxKmh:finiteNumber(arrayValue(daily, 'wind_gusts_10m_max', index)),
    }];
  });
  if(days.length === 0) throw new TypeError('Weather response contains no valid forecast dates');

  const currentData = record(root.current);
  const currentCode = finiteNumber(currentData?.weather_code);
  const current = currentData && typeof currentData.time === 'string'
    ? {
        time:currentData.time,
        weatherCode:Math.round(currentCode ?? -1),
        temperatureC:finiteNumber(currentData.temperature_2m),
        apparentTemperatureC:finiteNumber(currentData.apparent_temperature),
        windSpeedKmh:finiteNumber(currentData.wind_speed_10m),
        windGustKmh:finiteNumber(currentData.wind_gusts_10m),
      }
    : null;

  return {
    location:{...location},
    modelElevationM:finiteNumber(root.elevation),
    timezone:typeof root.timezone === 'string' ? root.timezone : '',
    timezoneAbbreviation:typeof root.timezone_abbreviation === 'string'
      ? root.timezone_abbreviation
      : '',
    fetchedAt:fetchedAt.toISOString(),
    current,
    days,
  };
}
