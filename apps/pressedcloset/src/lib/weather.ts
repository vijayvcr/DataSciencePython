import type { Season, WeatherSnapshot } from '../types'

const CODE_SUMMARY: Record<number, string> = {
  0: 'Clear',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  51: 'Light drizzle',
  61: 'Rain',
  71: 'Snow',
  80: 'Rain showers',
  95: 'Thunderstorm',
}

export function seasonFromDate(date = new Date()): Season {
  const month = date.getMonth() + 1
  if (month === 12 || month <= 2) return 'winter'
  if (month <= 5) return 'spring'
  if (month <= 8) return 'summer'
  return 'fall'
}

export function manualWeather(temperature_c: number, precipitation_mm: number, summary = 'Manual'): WeatherSnapshot {
  return {
    temperature_c,
    precipitation_mm,
    weather_code: precipitation_mm >= 0.5 ? 61 : 1,
    summary: summary === 'Manual' ? 'Set by you' : summary,
    source: 'manual',
    location_label: 'Manual override',
  }
}

export async function fetchWeather(): Promise<WeatherSnapshot> {
  const position = await new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation unavailable'))
      return
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 8000 })
  })
  const { latitude, longitude } = position.coords
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,precipitation,weather_code`
  const response = await fetch(url)
  if (!response.ok) throw new Error('Weather lookup failed')
  const data = (await response.json()) as {
    current: { temperature_2m: number; precipitation: number; weather_code: number }
  }
  const code = data.current.weather_code
  return {
    temperature_c: data.current.temperature_2m,
    precipitation_mm: data.current.precipitation,
    weather_code: code,
    summary: CODE_SUMMARY[code] ?? 'Current weather',
    source: 'open-meteo',
    location_label: `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`,
  }
}

export function fallbackWeather(): WeatherSnapshot {
  return {
    temperature_c: 8,
    precipitation_mm: 0,
    weather_code: 2,
    summary: 'Seasonal default',
    source: 'manual',
    location_label: 'Default',
  }
}
