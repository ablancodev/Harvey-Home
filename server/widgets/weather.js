// Tiempo actual y próximos días con Open-Meteo (sin API key).
const lat = process.env.WEATHER_LAT || '40.4168';
const lon = process.env.WEATHER_LON || '-3.7038';

module.exports = {
  ttl: 15 * 60,

  async fetch() {
    const url = 'https://api.open-meteo.com/v1/forecast'
      + `?latitude=${lat}&longitude=${lon}`
      + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset'
      + '&timezone=auto&forecast_days=4';
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo respondió ${res.status}`);
    const json = await res.json();

    return {
      current: {
        temp: json.current.temperature_2m,
        feels: json.current.apparent_temperature,
        code: json.current.weather_code,
        wind: json.current.wind_speed_10m,
        humidity: json.current.relative_humidity_2m,
        isDay: json.current.is_day === 1,
      },
      days: json.daily.time.map((date, i) => ({
        date,
        code: json.daily.weather_code[i],
        max: json.daily.temperature_2m_max[i],
        min: json.daily.temperature_2m_min[i],
        rain: json.daily.precipitation_probability_max[i],
        sunrise: json.daily.sunrise[i],
        sunset: json.daily.sunset[i],
      })),
    };
  },
};
