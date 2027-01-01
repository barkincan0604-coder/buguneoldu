// 81 il merkezi için 16 günlük ve saatlik tahmin → data/hava-detay.json (il hava sayfaları okur, ana sayfa yüklemez).
// Open-Meteo'nun günlük istek sınırını zorlamamak için 3 saatte bir yenilenir.
// gunler: [tarih, kod, max, min, yağış %, yağış mm, kar cm, rüzgâr km/sa, gün doğumu, gün batımı] · saatler: [YYYY-MM-DDTHH, derece, yağış %, kod, rüzgâr]
export async function havaDetay(iller, get) {
  const byIl = {};
  for (let i = 0; i < iller.length; i += 27) {
    const grp = iller.slice(i, i + 27);
    const j = await get('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
      latitude: grp.map(x => x.lat).join(','), longitude: grp.map(x => x.lon).join(','),
      hourly: 'temperature_2m,precipitation_probability,weather_code,wind_speed_10m', forecast_hours: '48',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max,sunrise,sunset',
      timezone: 'Europe/Istanbul', forecast_days: '16',
    }), { type: 'json', retries: 3, timeout: 40000 });
    const arr = Array.isArray(j) ? j : [j];
    if (arr.length !== grp.length) throw new Error('Open-Meteo ayrıntı: eksik yanıt');
    const r = x => typeof x === 'number' ? Math.round(x) : null, o = x => typeof x === 'number' ? Math.round(x * 10) / 10 : null;
    arr.forEach((w, k) => {
      const d = w.daily, h = w.hourly;
      if (!Array.isArray(d?.time) || !Array.isArray(h?.time)) throw new Error('Open-Meteo ayrıntı: ' + grp[k].slug + ' için veri yok');
      byIl[grp[k].slug] = {
        gunler: d.time.map((t, n) => [t, d.weather_code[n], r(d.temperature_2m_max[n]), r(d.temperature_2m_min[n]), d.precipitation_probability_max[n] ?? null, o(d.precipitation_sum[n]), o(d.snowfall_sum[n]), r(d.wind_speed_10m_max[n]), String(d.sunrise[n] || '').slice(11, 16), String(d.sunset[n] || '').slice(11, 16)]).filter(g => g[2] !== null && g[3] !== null),
        saatler: h.time.map((t, n) => [t.slice(0, 13), r(h.temperature_2m[n]), h.precipitation_probability[n] ?? null, h.weather_code[n], r(h.wind_speed_10m[n])]).filter(s => s[1] !== null),
      };
    });
  }
  return { kaynak: { ad: 'Open-Meteo', url: 'https://open-meteo.com/' }, alindi: new Date().toISOString(), iller: byIl };
}
