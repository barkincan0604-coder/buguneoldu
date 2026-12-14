// Cloudflare Worker: GitHub'ın zamanlayıcısı atladığında da güncellemenin yarım saatte bir başlaması için.
// Cloudflare panelinde Worker'a yapıştırılır; anahtar koda yazılmaz, Worker'ın GITHUB_TOKEN gizli değişkenindedir.
// Tetikleyiciler (UTC): "30 2 * * *" → tam güncelleme (05:30 TSİ); "0,30 3-20 * * *" ve "0 21 * * *" → hızlı güncelleme.
const REPO = 'barkincan0604-coder/buguneoldu';

export default {
  async scheduled(event, env) {
    const mod = event.cron === '30 2 * * *' ? 'full' : 'quick';
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/update.yml/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'buguneoldu-zamanlayici',
      },
      body: JSON.stringify({ ref: 'main', inputs: { mod } }),
    });
    if (!r.ok) throw new Error(`GitHub ${r.status}: ${await r.text()}`);
  },
  // Adres ziyaret edilirse hiçbir şey tetiklenmez.
  async fetch() {
    return new Response('Bugün Ne Oldu zamanlayıcısı çalışıyor.', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
};
