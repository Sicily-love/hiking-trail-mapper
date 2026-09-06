const assert = require('assert');
const core = require('../../src/core/index.ts');
const app = require('../../src/app/index.ts');

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    console.log(`  PASS ${name}`);
    passed += 1;
  } catch(error) {
    console.log(`  FAIL ${name}\n    ${error.stack || error.message}`);
    failed += 1;
  }
};

const location = {lat:29.74012, lng:99.65034, elevationM:4346, name:'Ridge Camp'};
const responseFixture = () => ({
  latitude:29.75,
  longitude:99.625,
  elevation:4321,
  timezone:'Asia/Shanghai',
  timezone_abbreviation:'GMT+8',
  current:{
    time:'2026-09-04T12:00',
    temperature_2m:3.4,
    apparent_temperature:-1.2,
    weather_code:71,
    wind_speed_10m:18.7,
    wind_gusts_10m:34.1,
  },
  hourly:{
    time:Array.from({length:49}, (_, index) => new Date(Date.UTC(2026, 8, 4, index)).toISOString().slice(0, 16)),
    temperature_2m:Array.from({length:49}, (_, index) => index % 24 - 10),
    weather_code:Array(49).fill(61),
    precipitation_probability:Array.from({length:49}, (_, index) => index % 24 === 14 ? 90 : 0),
    precipitation:Array.from({length:49}, (_, index) => index % 24 === 14 ? 3 : 0),
    rain:Array.from({length:49}, (_, index) => index % 24 === 14 ? 2.3 : 0),
    showers:Array.from({length:49}, (_, index) => index % 24 === 14 ? 0.7 : 0),
    snowfall:Array.from({length:49}, (_, index) => index % 24 === 15 ? 0.2 : 0),
    wind_speed_10m:Array.from({length:49}, (_, index) => index % 24 === 14 ? 50 : 10),
    wind_gusts_10m:Array.from({length:49}, (_, index) => index % 24 === 14 ? 70 : 20),
  },
  daily:{
    time:['2026-09-04', '2026-09-05'],
    weather_code:[71, 2],
    temperature_2m_max:[6.2, 8.1],
    temperature_2m_min:[-2.1, -0.2],
    precipitation_probability_max:[80, 20],
    precipitation_sum:[6.4, 0],
    snowfall_sum:[3.2, 0],
    wind_speed_10m_max:[31.2, 20.4],
    wind_gusts_10m_max:[52.6, 35.8],
  },
});

(async () => {
  console.log('\nCamp weather core and adapter');

  await test('builds an altitude-aware seven-day Open-Meteo request', () => {
    const url = new URL(core.buildOpenMeteoForecastUrl(location));
    assert.strictEqual(url.origin, 'https://api.open-meteo.com');
    assert.strictEqual(url.searchParams.get('latitude'), '29.74012');
    assert.strictEqual(url.searchParams.get('longitude'), '99.65034');
    assert.strictEqual(url.searchParams.get('elevation'), '4346');
    assert.strictEqual(url.searchParams.get('timezone'), 'auto');
    assert.strictEqual(url.searchParams.get('forecast_days'), '7');
    assert.ok(url.searchParams.get('daily').includes('snowfall_sum'));
    assert.ok(url.searchParams.get('current').includes('apparent_temperature'));
    assert.ok(url.searchParams.get('hourly').includes('rain,showers,snowfall'));
    assert.ok(url.searchParams.get('hourly').includes('wind_gusts_10m'));
    assert.strictEqual(url.searchParams.get('forecast_hours'), '192');
  });

  await test('maps Windy and meteoblue links to the exact camp coordinates', () => {
    assert.strictEqual(
      core.buildWindyLocationUrl(location),
      'https://www.windy.com/29.7401/99.6503?29.7401,99.6503,11',
    );
    assert.strictEqual(
      core.buildMeteoblueMapUrl(location),
      'https://www.meteoblue.com/en/weather/maps/index#coords=11/29.7401/99.6503',
    );
  });

  await test('normalizes current and daily weather without losing zero values', () => {
    const payload = responseFixture();
    payload.daily.precipitation_probability_max[1] = 0;
    const forecast = core.parseOpenMeteoForecast(payload, location, new Date('2026-09-04T04:00:00Z'));
    assert.deepStrictEqual(forecast.location, location);
    assert.strictEqual(forecast.modelElevationM, 4321);
    assert.strictEqual(forecast.current.weatherCode, 71);
    assert.strictEqual(forecast.current.temperatureC, 3.4);
    assert.strictEqual(forecast.days.length, 2);
    assert.strictEqual(forecast.days[0].snowfallCm, 3.2);
    assert.strictEqual(forecast.days[1].precipitationProbabilityPercent, 0);
    assert.strictEqual(forecast.fetchedAt, '2026-09-04T04:00:00.000Z');
    assert.strictEqual(forecast.hours.length, 49);
    assert.strictEqual(forecast.hours[14].rainMm, 3);
    assert.strictEqual(forecast.hours[15].rainMm, 0);
    assert.strictEqual(forecast.hours[15].snowfallCm, 0.2);
  });

  await test('three-hour periods preserve rain and gust peaks between display boundaries', () => {
    const forecast = core.parseOpenMeteoForecast(responseFixture(), location);
    const periods = core.selectCampWeatherPeriods(forecast, '2026-09-04');
    assert.strictEqual(periods.length, 4);
    assert.deepStrictEqual(periods[0], {
      startTime:'2026-09-04T12:00', endTime:'2026-09-04T15:00',
      temperatureMinC:3, temperatureMaxC:5,
      precipitationProbabilityPercent:90, rainMm:3, snowfallCm:0.2,
      windSpeedMaxKmh:50, windGustMaxKmh:70,
    });
    assert.strictEqual(periods[3].endTime, '2026-09-05T00:00');
    assert.strictEqual(core.selectCampWeatherPeriods(forecast, '2026-09-05').length, 8);
    const hourly = core.selectCampWeatherPeriods(forecast, '2026-09-04', 1);
    assert.strictEqual(hourly.length, 12);
    assert.strictEqual(hourly[1].rainMm, 3);
    assert.strictEqual(hourly[1].windGustMaxKmh, 70);
    assert.strictEqual(hourly[2].snowfallCm, 0.2);
    assert.strictEqual(core.selectCampWeatherPeriods(forecast, '2026-09-05', 1).length, 24);
  });

  await test('local periods include midnight totals and omit elapsed hours', () => {
    const payload = responseFixture();
    payload.hourly.rain[24] = 1.2;
    payload.current.time = '2026-09-04T13:15';
    const forecast = core.parseOpenMeteoForecast(payload, location);
    const today = core.selectCampWeatherPeriods(forecast, '2026-09-04');
    assert.strictEqual(today[0].startTime, '2026-09-04T13:00');
    assert.strictEqual(today[0].endTime, '2026-09-04T15:00');
    assert.strictEqual(today[3].rainMm, 1.2);
    assert.strictEqual(core.selectCampWeatherPeriods(forecast, '2026-09-05')[0].rainMm, 0);
    assert.deepStrictEqual(core.selectCampWeatherPeriods(forecast, '2026-09-03'), []);
  });

  await test('missing hourly data remains unknown instead of becoming dry or calm', () => {
    const payload = responseFixture();
    payload.hourly.rain[14] = null;
    payload.hourly.wind_speed_10m[14] = null;
    payload.current.temperature_2m = null;
    const forecast = core.parseOpenMeteoForecast(payload, location);
    assert.strictEqual(forecast.current.temperatureC, null);
    assert.strictEqual(forecast.hours[14].rainMm, null);
    const periods = core.selectCampWeatherPeriods(forecast, '2026-09-04');
    assert.strictEqual(periods[0].rainMm, null);
    assert.strictEqual(periods[0].windSpeedMaxKmh, null);
    assert.strictEqual(periods[0].windGustMaxKmh, 70);
    delete payload.hourly;
    assert.deepStrictEqual(core.selectCampWeatherPeriods(core.parseOpenMeteoForecast(payload, location), '2026-09-04'), []);
  });

  await test('classifies WMO codes used by the compact forecast', () => {
    assert.strictEqual(core.campWeatherCondition(0), 'clear');
    assert.strictEqual(core.campWeatherCondition(48), 'fog');
    assert.strictEqual(core.campWeatherCondition(65), 'rain');
    assert.strictEqual(core.campWeatherCondition(75), 'snow');
    assert.strictEqual(core.campWeatherCondition(99), 'storm');
    assert.strictEqual(core.campWeatherCondition(-1), 'unknown');
  });

  await test('rejects invalid coordinates and incomplete API responses', () => {
    assert.throws(() => core.buildOpenMeteoForecastUrl({lat:91, lng:0}), RangeError);
    assert.throws(() => core.parseOpenMeteoForecast({daily:{}}, location), /daily forecast/);
  });

  await test('reuses fresh forecasts and bypasses memory cache on refresh', async () => {
    let calls = 0;
    let now = Date.parse('2026-09-04T04:00:00Z');
    const client = app.createCampWeatherClient({
      now:() => now,
      cacheTtlMs:30_000,
      fetcher:async (_url, init) => {
        calls += 1;
        assert.strictEqual(init.method, 'GET');
        return {ok:true, status:200, json:async () => responseFixture()};
      },
    });
    const first = await client.load(location);
    const cached = await client.load(location);
    assert.strictEqual(calls, 1);
    assert.strictEqual(cached, first);
    await client.load(location, {force:true});
    assert.strictEqual(calls, 2);
    now += 31_000;
    await client.load(location);
    assert.strictEqual(calls, 3);
  });

  await test('surfaces HTTP failures without caching them', async () => {
    let calls = 0;
    const client = app.createCampWeatherClient({
      fetcher:async () => {
        calls += 1;
        return {ok:false, status:503, json:async () => ({})};
      },
    });
    await assert.rejects(() => client.load(location), /HTTP 503/);
    await assert.rejects(() => client.load(location), /HTTP 503/);
    assert.strictEqual(calls, 2);
  });

  console.log(`\nResult: ${passed}/${passed + failed} passed`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
