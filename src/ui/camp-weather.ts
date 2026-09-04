import {
  buildMeteoblueMapUrl,
  buildWindyLocationUrl,
  campWeatherCondition,
  type CampWeatherCondition,
  type CampWeatherDay,
  type CampWeatherForecast,
  type CampWeatherLocation,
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

function createIconText(
  document: Document,
  iconName: WorkbenchIconName,
  text: string,
  className: string,
): HTMLElement {
  const element = document.createElement('span');
  element.className = className;
  element.append(createWorkbenchIcon(document, iconName, {size:13, strokeWidth:2.2}));
  const value = document.createElement('span');
  value.textContent = text;
  element.append(value);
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
      createIconText(document, 'droplets', rounded(day.precipitationProbabilityPercent, '%'), 'camp-weather-metric'),
      createIconText(document, 'wind', rounded(day.windSpeedMaxKmh), 'camp-weather-metric'),
    );
    metrics.lastElementChild?.setAttribute('title', translate('weather.windUnit'));
    if((day.snowfallCm ?? 0) > 0) {
      metrics.append(createIconText(document, 'cloud-snow', rounded(day.snowfallCm, ' cm'), 'camp-weather-metric'));
    }
    row.append(date, summary, temperature, metrics);
    return row;
  };

  const renderForecast = (forecast: CampWeatherForecast): void => {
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
      const detail = document.createElement('span');
      detail.className = 'camp-weather-current__detail';
      detail.textContent = `${translate('weather.feelsLike')} ${rounded(forecast.current.apparentTemperatureC, '°')} · ${translate('weather.wind')} ${rounded(forecast.current.windSpeedKmh)} km/h`;
      current.append(primary, detail);
      fragments.push(current);
    }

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
    options.onLayoutChange?.();
  };

  const renderError = (): void => {
    const message = document.createElement('div');
    message.className = 'camp-weather__error';
    message.textContent = translate('weather.error');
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
      renderError();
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
  if(options.autoLoad) void load();
  else renderPrompt();

  return () => {
    if(disposed) return;
    disposed = true;
    generation += 1;
    request?.abort();
    request = null;
    refresh.removeEventListener('click', onRefresh);
    loadButton?.removeEventListener('click', onInitialLoad);
  };
}
