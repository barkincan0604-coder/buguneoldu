// Sitenin veri ayarları. Burada değişiklik yaptıktan sonra repoya gönderin; bir sonraki güncellemede geçerli olur.

// Altın (gram, çeyrek) için resmî ve ücretsiz bir kaynak yok.
// null  → altın satırları sitede GİZLİ.
// 'truncgil' → finans.truncgil.com/today.json (ücretsiz, gayriresmî, piyasa verisi) kullanılır.
export const ALTIN_KAYNAGI = 'truncgil';

// BIST 100 için ücretsiz ve güvenilir bir kaynak bulunamadı; satır gizli.
export const BIST_KAYNAGI = null;

export const SITE_URL = 'https://buguneoldu.com';
export const USER_AGENT = 'buguneoldu.com veri botu (+https://buguneoldu.com/hakkinda.html)';
