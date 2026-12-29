import {GeoServiceError} from '../features/geo/contracts.ts';
import {
  buildMeteoblueMapUrl,
  buildWindyLocationUrl,
  campWeatherCondition,
  selectCampWeatherPeriods,
  type CampWeatherCondition,
  type CampWeatherDay,
  type CampWeatherForecast,
  type CampWeatherLocation,
  type CampWeatherPeriod,
} from '../core/weather.ts';
import type {CampWeatherClient} from '../adapters/weather.ts';
import {createWorkbenchIcon, type WorkbenchIconName} from './icons.ts';

export interface CampWeatherPanelOptions {
  document: Document;
  client: CampWeatherClient;
  language: () => 'zh' | 'en';
  translate: (key: string) => string;
  onLayoutChange?: () => void;
  autoLoad?: boolean;
}

const CONDITION_ICONS:Readonly<Record<CampWeatherCondition, WorkbenchIconName>> = Object.freeze({
  clear:'sun',
  cloudy:'cloud-sun',
  fog:'cloud-fog',
  drizzle:'cloud-rain',
  rain:'cloud-rain',
  snow:'cloud-snow',
  storm:'cloud-lightning',
  unknown:'cloud-sun',
});

function rounded(value: number | null, suffix = ''): string {
  return value === null ? '-' : `${Math.round(value)}${suffix}`;
}

function amount(value: number | null, unit: string): string {
  if(value === null) return '-';
  return `${Number(value.toFixed(2))} ${unit}`;
}

function forecastDateLabel(date: string, language: 'zh' | 'en', today: boolean): string {
  if(today) return language === 'zh' ? '今天' : 'Today';
  const parsed = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-US', {
    weekday:'short',
    month:'numeric',
    day:'numeric',
    timeZone:'UTC',
  }).format(parsed);
}

function createWeatherReading(
  document: Document,
  label: string,
  value: string,
  className: string,
  iconName?: WorkbenchIconName,
): HTMLElement {
  const element = document.createElement('span');
  element.className = className;
  element.title = `${label}: ${value}`;
  element.setAttribute('aria-label', `${label}: ${value}`);
  const labelElement = document.createElement('span');
  labelElement.className = 'camp-weather-reading__label';
  if(iconName) labelElement.append(createWorkbenchIcon(document, iconName, {size:12, strokeWidth:2.2}));
  const labelText = document.createElement('span');
  labelText.textContent = label;
  labelElement.append(labelText);
  const valueElement = document.createElement('strong');
  valueElement.className = 'camp-weather-reading__value';
  valueElement.textContent = value;
  element.append(labelElement, valueElement);
  return element;
}

function stopPropagation(event: Event): void {
  event.stopPropagation();
}

/** Mounts one cancellable camp forecast view and returns its cleanup callback. */
export function mountCampWeatherPanel(
  container: HTMLElement,
  location: CampWeatherLocation,
  options: CampWeatherPanelOptions,
): () => void {
  const {document, client} = options;
  const translate = (key: string) => options.translate(key);
  const section = document.createElement('section');
  section.className = 'camp-weather';
  section.dataset.state = 'idle';
  section.setAttribute('aria-label', translate('weather.title'));
  section.setAttribute('aria-busy', 'false');

  const header = document.createElement('header');
  header.className = 'camp-weather__header';
  const heading = document.createElement('b');
  heading.textContent = translate('weather.title');
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.className = 'camp-weather__refresh';
  refresh.title = translate('weather.refresh');
  refresh.setAttribute('aria-label', translate('weather.refresh'));
  refresh.hidden = true;
  refresh.append(createWorkbenchIcon(document, 'refresh', {size:14}));
  header.append(heading, refresh);

  const locationLine = document.createElement('div');
  locationLine.className = 'camp-weather__location';
  const elevation = Number.isFinite(location.elevationM) ? ` · ${Math.round(location.elevationM!)} m` : '';
  locationLine.textContent = `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}${elevation}`;

  const body = document.createElement('div');
  body.className = 'camp-weather__body';
  body.setAttribute('role', 'status');

  const sources = document.createElement('div');
  sources.className = 'camp-weather__sources';
  const sourceLabel = document.createElement('span');
  sourceLabel.textContent = translate('weather.openIn');
  const link = (label: string, href: string) => {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.addEventListener('click', stopPropagation);
    anchor.append(label, createWorkbenchIcon(document, 'external-link', {size:12}));
    return anchor;
  };
  sources.append(
    sourceLabel,
    link('Windy', buildWindyLocationUrl(location)),
    link('meteoblue', buildMeteoblueMapUrl(location)),
  );

  const caution = document.createElement('div');
  caution.className = 'camp-weather__caution';
  caution.textContent = translate('weather.caution');
  section.append(header, locationLine, body, sources, caution);
  container.replaceChildren(section);

  let request:AbortController | null = null;
  let disposed = false;
  let generation = 0;
  let loadButton:HTMLButtonElement | null = null;
  let displayedForecast:CampWeatherForecast | null = null;
  let intervalHours:1 | 3 = 3;
  let expandedDate:string | null | undefined;

  const renderPeriod = (period: CampWeatherPeriod, peaks: {rain:number; snow:number; wind:number}): HTMLElement => {
    const row = document.createElement('div');
    row.className = 'camp-weather-hour';
    row.setAttribute('role', 'listitem');
    const overview = document.createElement('div');
    overview.className = 'camp-weather-hour__overview';
    const time = document.createElement('span');
    time.className = 'camp-weather-hour__time';
    const endLabel = period.endTime.slice(0, 10) === period.startTime.slice(0, 10)
      ? period.endTime.slice(11, 16) : '24:00';
    time.textContent = `${period.startTime.slice(11, 16)}–${endLabel}`;
    const temperature = document.createElement('span');
    temperature.className = 'camp-weather-hour__temperature';
    temperature.textContent = period.temperatureMinC === period.temperatureMaxC
      ? rounded(period.temperatureMaxC, '°C')
      : `${rounded(period.temperatureMinC, '°')} / ${rounded(period.temperatureMaxC, '°C')}`;
    overview.append(time, temperature);

    const metrics = document.createElement('div');
    metrics.className = 'camp-weather-hour__metrics';
    const metric = (
      label: string, value: string, detail: string, kind: string,
      numeric: number | null, peak: number, icon: WorkbenchIconName,
    ) => {
      const reading = createWeatherReading(document, label, value, `camp-weather-reading camp-weather-hour__${kind}`, icon);
      const secondary = document.createElement('span');
      secondary.className = 'camp-weather-hour__detail';
      secondary.textContent = detail;
      reading.append(secondary);
      const bar = document.createElement('span');
      bar.className = 'camp-weather-hour__bar';
      bar.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.style.width = `${numeric === null || peak <= 0 ? 0 : Math.min(100, numeric / peak * 100)}%`;
      bar.append(fill);
      reading.append(bar);
      reading.setAttribute('aria-label', `${label}: ${value}${detail ? `; ${detail}` : ''}`);
      return reading;
    };
    metrics.append(
      metric(translate('weather.rainfall'), amount(period.rainMm, 'mm'),
        `${translate('weather.precipitationProbability')} ${rounded(period.precipitationProbabilityPercent, '%')}`,
        'rain', period.rainMm, peaks.rain, 'droplets'),
      metric(translate('weather.snowfall'), amount(period.snowfallCm, 'cm'), '',
        'snow', period.snowfallCm, peaks.snow, 'cloud-snow'),
      metric(translate('weather.wind'), rounded(period.windSpeedMaxKmh, ' km/h'),
        `${translate('weather.gust')} ${rounded(period.windGustMaxKmh, ' km/h')}`,
        'wind', period.windSpeedMaxKmh, peaks.wind, 'wind'),
    );
    row.append(overview, metrics);
    return row;
  };

  const updateHourlyViews = (): void => {
    if(!displayedForecast) return;
    for(const button of body.querySelectorAll<HTMLButtonElement>('[data-weather-interval]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.weatherInterval) === intervalHours));
    }
    for(const row of body.querySelectorAll<HTMLElement>('.camp-weather-day')) {
      const toggle = row.querySelector<HTMLButtonElement>('.camp-weather-day__toggle')!;
      const detail = row.querySelector<HTMLElement>('.camp-weather-day__hours')!;
      const expanded = toggle.dataset.weatherDate === expandedDate;
      toggle.setAttribute('aria-expanded', String(expanded));
      detail.hidden = !expanded;
      detail.replaceChildren();
      if(!expanded) continue;
      const periods = selectCampWeatherPeriods(displayedForecast, expandedDate!, intervalHours);
      if(periods.length === 0) {
        detail.textContent = translate('weather.hourlyUnavailable');
        continue;
      }
      const basis = document.createElement('p');
      basis.className = 'camp-weather-hourly__basis';
      basis.textContent = `${displayedForecast.timezone || displayedForecast.timezoneAbbreviation} · ${translate('weather.hourlyBasis')}`;
      const list = document.createElement('div');
      list.className = 'camp-weather-hours';
      list.setAttribute('role', 'list');
      list.tabIndex = 0;
      list.setAttribute('aria-label', `${expandedDate} ${translate('weather.hourly')}`);
      const peaks = {
        rain:Math.max(...periods.map(period => period.rainMm ?? 0)),
        snow:Math.max(...periods.map(period => period.snowfallCm ?? 0)),
        wind:Math.max(...periods.map(period => period.windSpeedMaxKmh ?? 0)),
      };
      list.append(...periods.map(period => renderPeriod(period, peaks)));
      detail.append(basis, list);
    }
    options.onLayoutChange?.();
  };

  const renderDay = (
    forecast: CampWeatherForecast,
    day: CampWeatherDay,
    index: number,
  ): HTMLElement => {
    const language = options.language();
    const condition = campWeatherCondition(day.weatherCode);
    const row = document.createElement('div');
    row.className = 'camp-weather-day';
    row.setAttribute('role', 'listitem');

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'camp-weather-day__toggle';
    toggle.dataset.weatherDate = day.date;
    toggle.title = `${day.date} · ${translate('weather.hourly')}`;
    toggle.setAttribute('aria-expanded', 'false');

    const date = document.createElement('span');
    date.className = 'camp-weather-day__date';
    date.textContent = forecastDateLabel(day.date, language, index === 0);

    const summary = document.createElement('span');
    summary.className = 'camp-weather-day__summary';
    summary.append(createWorkbenchIcon(document, CONDITION_ICONS[condition], {size:15}));
    const conditionLabel = document.createElement('span');
    conditionLabel.textContent = translate(`weather.condition.${condition}`);
    summary.append(conditionLabel);

    const temperature = document.createElement('span');
    temperature.className = 'camp-weather-day__temperature';
    temperature.textContent = `${rounded(day.temperatureMinC, '°')} / ${rounded(day.temperatureMaxC, '°')}`;

    const metrics = document.createElement('span');
    metrics.className = 'camp-weather-day__metrics';
    metrics.append(
      createWeatherReading(
        document,
        translate('weather.precipitationProbability'),
        rounded(day.precipitationProbabilityPercent, '%'),
        'camp-weather-reading',
        'droplets',
      ),
      createWeatherReading(
        document,
        translate('weather.snowfall'),
        amount(day.snowfallCm, 'cm'),
        'camp-weather-reading',
        'cloud-snow',
      ),
      createWeatherReading(
        document,
        translate('weather.maxWind'),
        rounded(day.windSpeedMaxKmh, ' km/h'),
        'camp-weather-reading',
        'wind',
      ),
      createWeatherReading(
        document,
        translate('weather.maxGust'),
        rounded(day.windGustMaxKmh, ' km/h'),
        'camp-weather-reading',
        'wind',
      ),
    );
    toggle.append(date, summary, temperature, createWorkbenchIcon(document, 'chevron-down', {size:14}));
    const hours = document.createElement('div');
    hours.className = 'camp-weather-day__hours';
    hours.hidden = true;
    row.append(toggle, metrics, hours);
    return row;
  };

  const renderForecast = (forecast: CampWeatherForecast): void => {
    displayedForecast = forecast;
    if(expandedDate === undefined || (expandedDate && !forecast.days.some(day => day.date === expandedDate))) {
      expandedDate = forecast.days[0]?.date ?? null;
    }
    const fragments:HTMLElement[] = [];
    if(forecast.current) {
      const condition = campWeatherCondition(forecast.current.weatherCode);
      const current = document.createElement('div');
      current.className = 'camp-weather-current';
      const primary = document.createElement('span');
      primary.className = 'camp-weather-current__primary';
      primary.append(createWorkbenchIcon(document, CONDITION_ICONS[condition], {size:20}));
      const temperature = document.createElement('strong');
      temperature.textContent = rounded(forecast.current.temperatureC, '°C');
      const label = document.createElement('span');
      label.textContent = translate(`weather.condition.${condition}`);
      primary.append(temperature, label);
      const detail = document.createElement('div');
      detail.className = 'camp-weather-current__detail';
      detail.append(
        createWeatherReading(
          document,
          translate('weather.feelsLike'),
          rounded(forecast.current.apparentTemperatureC, '°C'),
          'camp-weather-reading',
        ),
        createWeatherReading(
          document,
          translate('weather.wind'),
          rounded(forecast.current.windSpeedKmh, ' km/h'),
          'camp-weather-reading',
        ),
        createWeatherReading(
          document,
          translate('weather.gust'),
          rounded(forecast.current.windGustKmh, ' km/h'),
          'camp-weather-reading',
        ),
      );
      current.append(primary, detail);
      fragments.push(current);
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'camp-weather-hourly__toolbar';
    const label = document.createElement('b');
    label.textContent = translate('weather.hourly');
    const intervals = document.createElement('div');
    intervals.className = 'camp-weather-hourly__intervals';
    intervals.setAttribute('role', 'group');
    intervals.setAttribute('aria-label', translate('weather.hourly'));
    for(const hours of [3, 1] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.weatherInterval = String(hours);
      button.textContent = translate(hours === 3 ? 'weather.threeHours' : 'weather.oneHour');
      intervals.append(button);
    }
    toolbar.append(label, intervals);
    fragments.push(toolbar);

    const days = document.createElement('div');
    days.className = 'camp-weather-days';
    days.setAttribute('role', 'list');
    days.append(...forecast.days.slice(0, 7).map((day, index) => renderDay(forecast, day, index)));
    fragments.push(days);

    const source = document.createElement('div');
    source.className = 'camp-weather__attribution';
    const updated = new Intl.DateTimeFormat(options.language() === 'zh' ? 'zh-CN' : 'en-US', {
      hour:'2-digit',
      minute:'2-digit',
    }).format(new Date(forecast.fetchedAt));
    source.textContent = `${translate('weather.source')} Open-Meteo · ${translate('weather.updated')} ${updated}`;
    fragments.push(source);

    body.replaceChildren(...fragments);
    section.dataset.state = 'ready';
    section.setAttribute('aria-busy', 'false');
    updateHourlyViews();
  };

  const renderError = (error?:unknown): void => {
    const message = document.createElement('div');
    message.className = 'camp-weather__error';
    const english=options.language()==='en';
    const code=error instanceof GeoServiceError?error.code:null;
    message.textContent = code==='timeout' ? (english?'Weather service timed out. Try again.':'天气服务响应超时，请重试。') : code==='rate-limit' ? (english?'Weather service is busy. Try again later.':'天气服务请求较多，请稍后重试。') : code==='unavailable' ? (english?'Weather service is unavailable.':'天气服务暂不可用。') : translate('weather.error');
    body.replaceChildren(message);
    section.dataset.state = 'error';
    section.setAttribute('aria-busy', 'false');
    options.onLayoutChange?.();
  };

  const load = async (force = false): Promise<void> => {
    const currentGeneration = ++generation;
    request?.abort();
    request = new AbortController();
    section.dataset.state = 'loading';
    section.setAttribute('aria-busy', 'true');
    refresh.hidden = false;
    refresh.disabled = true;
    const loading = document.createElement('div');
    loading.className = 'camp-weather__loading';
    loading.textContent = translate('weather.loading');
    body.replaceChildren(loading);
    options.onLayoutChange?.();
    try {
      const forecast = await client.load(location, {force, signal:request.signal});
      if(disposed || currentGeneration !== generation) return;
      renderForecast(forecast);
    } catch(error) {
      if(disposed || currentGeneration !== generation || (error instanceof DOMException && error.name === 'AbortError')) return;
      renderError(error);
    } finally {
      if(!disposed && currentGeneration === generation) refresh.disabled = false;
    }
  };

  const onRefresh = (event: Event) => {
    event.stopPropagation();
    void load(true);
  };
  const onInitialLoad = (event: Event) => {
    event.stopPropagation();
    void load();
  };
  const onBodyClick = (event: Event) => {
    event.stopPropagation();
    const target = event.target instanceof Element
      ? event.target.closest<HTMLButtonElement>('[data-weather-date], [data-weather-interval]') : null;
    if(!target || !body.contains(target)) return;
    if(target.dataset.weatherDate) {
      expandedDate = expandedDate === target.dataset.weatherDate ? null : target.dataset.weatherDate;
    } else {
      intervalHours = target.dataset.weatherInterval === '1' ? 1 : 3;
    }
    updateHourlyViews();
  };
  const renderPrompt = () => {
    const prompt = document.createElement('div');
    prompt.className = 'camp-weather__prompt';
    const privacy = document.createElement('span');
    privacy.textContent = translate('weather.privacy');
    loadButton = document.createElement('button');
    loadButton.type = 'button';
    loadButton.className = 'camp-weather__load';
    loadButton.append(createWorkbenchIcon(document, 'cloud-sun', {size:15}));
    const label = document.createElement('span');
    label.textContent = translate('weather.load');
    loadButton.append(label);
    loadButton.addEventListener('click', onInitialLoad);
    prompt.append(privacy, loadButton);
    body.replaceChildren(prompt);
    options.onLayoutChange?.();
  };
  refresh.addEventListener('click', onRefresh);
  body.addEventListener('click', onBodyClick);
  if(options.autoLoad) void load();
  else renderPrompt();

  return () => {
    if(disposed) return;
    disposed = true;
    generation += 1;
    request?.abort();
    request = null;
    refresh.removeEventListener('click', onRefresh);
    body.removeEventListener('click', onBodyClick);
    loadButton?.removeEventListener('click', onInitialLoad);
  };
}
