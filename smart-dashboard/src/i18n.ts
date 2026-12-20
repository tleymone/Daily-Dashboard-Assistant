export type Language = 'en' | 'fr'

export const languageNames = { en: 'English', fr: 'Français' }

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'fr'
}

const english = {
  title: 'Dashboard',
  language: 'Language',
  serverDefault: 'Server default',
  themes: { auto: 'System theme', light: 'Light theme', dark: 'Dark theme' },
  theme: 'Theme',
  widgets: { clock: 'Clock', weather: 'Weather', trains: 'RER B' },
  edit: 'Widgets',
  done: 'Done',
  widgetSettings: 'Widget settings',
  moveUp: (name: string) => `Move up: ${name}`,
  moveDown: (name: string) => `Move down: ${name}`,
  trainsPerDirection: 'Trains per direction',
  reset: 'Reset',
  addWidgets: 'Add widgets',
  loading: 'Loading…',
  departures: 'RER · Next departures',
  refreshDepartures: 'Refresh departures',
  directions: { north: 'North', south: 'South', unknown: 'Direction unconfirmed' },
  platform: (name: string) => `Platform ${name}`,
  departuresUnavailable: 'Departures unavailable · retrying automatically',
  lastDepartureUpdate: (time: string) => `Last update at ${time}`,
  updated: (time: string) => `Updated at ${time}`,
  noDepartures: 'No departures announced',
  leaveNow: 'Leave now',
  leaveBefore: (time: string) => `Leave before ${time}`,
  leaveAround: (time: string) => `Leave around ${time}`,
  walkTime: (minutes: number) => `Walk to station: ${minutes} min`,
  delayed: 'Delayed',
  cancelled: 'Cancelled',
  imminent: 'Due now',
  refreshWeather: 'Refresh weather',
  feelsLike: (temperature: string) => `Feels like ${temperature}°`,
  hourlyForecast: 'Hourly forecast',
  weatherUnavailable: 'Weather unavailable',
  lastWeatherUpdate: (time: string) => `Last update: ${time}`,
  conditions: {
    clear: 'Clear sky',
    mostlyClear: 'Mostly clear',
    partlyCloudy: 'Partly cloudy',
    overcast: 'Overcast',
    fog: 'Fog',
    drizzle: 'Drizzle',
    rain: 'Rain',
    showers: 'Showers',
    snow: 'Snow',
    thunderstorm: 'Thunderstorm',
    unknown: 'Unknown conditions',
  },
}

export type Messages = typeof english

export const messages: Record<Language, Messages> = {
  en: english,
  fr: {
    title: 'Tableau de bord',
    language: 'Langue',
    serverDefault: 'Langue du serveur',
    themes: { auto: 'Thème système', light: 'Thème clair', dark: 'Thème sombre' },
    theme: 'Thème',
    widgets: { clock: 'Horloge', weather: 'Météo', trains: 'RER B' },
    edit: 'Widgets',
    done: 'Terminer',
    widgetSettings: 'Réglages des widgets',
    moveUp: (name) => `Monter : ${name}`,
    moveDown: (name) => `Descendre : ${name}`,
    trainsPerDirection: 'Trains par sens',
    reset: 'Réinitialiser',
    addWidgets: 'Ajouter des widgets',
    loading: 'Chargement…',
    departures: 'RER · Prochains départs',
    refreshDepartures: 'Actualiser les départs',
    directions: { north: 'Nord', south: 'Sud', unknown: 'Sens à confirmer' },
    platform: (name) => `Quai ${name}`,
    departuresUnavailable: 'Horaires indisponibles · nouvelle tentative automatique',
    lastDepartureUpdate: (time) => `Dernier relevé à ${time}`,
    updated: (time) => `Actualisé à ${time}`,
    noDepartures: 'Aucun départ annoncé',
    leaveNow: 'Pars maintenant',
    leaveBefore: (time) => `Pars avant ${time}`,
    leaveAround: (time) => `Départ vers ${time}`,
    walkTime: (minutes) => `Trajet à pied : ${minutes} min`,
    delayed: 'Retardé',
    cancelled: 'Supprimé',
    imminent: 'Imminent',
    refreshWeather: 'Actualiser la météo',
    feelsLike: (temperature) => `Ressenti ${temperature}°`,
    hourlyForecast: 'Prévisions des prochaines heures',
    weatherUnavailable: 'Météo indisponible',
    lastWeatherUpdate: (time) => `Relevé du ${time}`,
    conditions: {
      clear: 'Ciel dégagé',
      mostlyClear: 'Peu nuageux',
      partlyCloudy: 'Partiellement nuageux',
      overcast: 'Couvert',
      fog: 'Brouillard',
      drizzle: 'Bruine',
      rain: 'Pluie',
      showers: 'Averses',
      snow: 'Neige',
      thunderstorm: 'Orage',
      unknown: 'Conditions inconnues',
    },
  },
}

function createFormats(locale: string) {
  const parisTime = { timeZone: 'Europe/Paris', hourCycle: 'h23' } as const
  return {
    date: new Intl.DateTimeFormat(locale, { ...parisTime, dateStyle: 'full' }),
    time: new Intl.DateTimeFormat(locale, { ...parisTime, timeStyle: 'short' }),
    clock: new Intl.DateTimeFormat(locale, { ...parisTime, timeStyle: 'medium' }),
    dateTime: new Intl.DateTimeFormat(locale, { ...parisTime, dateStyle: 'short', timeStyle: 'short' }),
    number: new Intl.NumberFormat(locale),
  }
}

export const formats = { en: createFormats('en-GB'), fr: createFormats('fr-FR') }
