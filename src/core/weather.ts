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

export interface CampWeatherHour {
  time: string;
  weatherCode: number;
  temperatureC: number | null;
  precipitationProbabilityPercent: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  snowfallCm: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
}

export interface CampWeatherPeriod {
  startTime: string;
  endTime: string;
  temperatureMinC: number | null;
  temperatureMaxC: number | null;
  precipitationProbabilityPercent: number | null;
  rainMm: number | null;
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
  hours: CampWeatherHour[];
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
const HOURLY_FIELDS = [
  'temperature_2m',
  'precipitation_probability',
  'precipitation',
  'rain',
  'showers',
  'snowfall',
  'weather_code',
  'wind_speed_10m',
  'wind_gusts_10m',
] as const;

function finiteNumber(value: unknown): number | null {
  if(value === null || value === undefined || value === '') return null;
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
  url.searchParams.set('hourly', HOURLY_FIELDS.join(','));
  url.searchParams.set('temperature_unit', 'celsius');
  url.searchParams.set('wind_speed_unit', 'kmh');
  url.searchParams.set('precipitation_unit', 'mm');
  url.searchParams.set('timezone', 'auto');
  const days = Math.min(16, Math.max(1, Math.round(forecastDays)));
  url.searchParams.set('forecast_days', String(days));
  // Hourly totals end at their timestamp; include the final midnight boundary.
  url.searchParams.set('forecast_hours', String((days + 1) * 24));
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

  const hourly = record(root.hourly);
  const hourlyTimes = hourly?.time;
  const hours:CampWeatherHour[] = Array.isArray(hourlyTimes)
    ? hourlyTimes.slice(0, 17 * 24).flatMap((value, index) => {
        const time = typeof value === 'string'
          && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
          ? value
          : '';
        if(!time || !hourly) return [];
        const rain = finiteNumber(arrayValue(hourly, 'rain', index));
        const showers = finiteNumber(arrayValue(hourly, 'showers', index));
        return [{
          time,
          weatherCode:Math.round(finiteNumber(arrayValue(hourly, 'weather_code', index)) ?? -1),
          temperatureC:finiteNumber(arrayValue(hourly, 'temperature_2m', index)),
          precipitationProbabilityPercent:finiteNumber(arrayValue(hourly, 'precipitation_probability', index)),
          precipitationMm:finiteNumber(arrayValue(hourly, 'precipitation', index)),
          rainMm:rain === null || showers === null ? null : rain + showers,
          snowfallCm:finiteNumber(arrayValue(hourly, 'snowfall', index)),
          windSpeedKmh:finiteNumber(arrayValue(hourly, 'wind_speed_10m', index)),
          windGustKmh:finiteNumber(arrayValue(hourly, 'wind_gusts_10m', index)),
        }];
      })
    : [];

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
    hours,
  };
}

export function selectCampWeatherPeriods(
  forecast: CampWeatherForecast,
  date: string,
  intervalHours: 1 | 3 = 3,
): CampWeatherPeriod[] {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  if(!Number.isFinite(midnight) || forecast.hours.length === 0) return [];
  const currentDate = forecast.current?.time.slice(0, 10) || '';
  if(currentDate && date < currentDate) return [];
  const startHour = date === currentDate ? Number(forecast.current!.time.slice(11, 13)) : 0;
  const byTime = new Map(forecast.hours.map(hour => [hour.time, hour]));
  // Treat local timestamps as calendar labels, independent of the browser timezone.
  const timeAt = (hour: number) => new Date(midnight + hour * 3_600_000).toISOString().slice(0, 16);
  const periods:CampWeatherPeriod[] = [];
  for(let hour = 0; hour < 24; hour += intervalHours) {
    const end = hour + intervalHours;
    if(end <= startHour) continue;
    const start = Math.max(hour, startHour);
    const samples = Array.from({length:end - start}, (_, index) => byTime.get(timeAt(start + index + 1)));
    const aggregate = (key: keyof CampWeatherHour, operation: 'sum' | 'min' | 'max') => {
      const values = samples.map(sample => sample?.[key]);
      if(values.some(value => typeof value !== 'number' || !Number.isFinite(value))) return null;
      const numbers = values as number[];
      if(operation === 'sum') return Math.round(numbers.reduce((sum, value) => sum + value, 0) * 1000) / 1000;
      return operation === 'min' ? Math.min(...numbers) : Math.max(...numbers);
    };
    periods.push({
      startTime:timeAt(start),
      endTime:timeAt(end),
      temperatureMinC:aggregate('temperatureC', 'min'),
      temperatureMaxC:aggregate('temperatureC', 'max'),
      precipitationProbabilityPercent:aggregate('precipitationProbabilityPercent', 'max'),
      rainMm:aggregate('rainMm', 'sum'),
      snowfallCm:aggregate('snowfallCm', 'sum'),
      windSpeedMaxKmh:aggregate('windSpeedKmh', 'max'),
      windGustMaxKmh:aggregate('windGustKmh', 'max'),
    });
  }
  return periods;
}
