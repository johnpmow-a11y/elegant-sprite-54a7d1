// 247Boostr Supplier 2 / Supplier 3 server-side API helper.
// Keep BOOSTR247_API_KEY in Netlify environment variables only.
export const BOOSTR247_BASE = 'https://247boostr.com/api/functions/userApi';
export const accountMarkup = (platform = '', title = '') => {
  const p = `${platform} ${title}`.toLowerCase();
  if (/instagram|\binsta\b/.test(p)) return 2500;
  if (/tiktok/.test(p)) return 3800;
  if (/youtube|\byt\b/.test(p)) return 3800;
  if (/facebook|\bfb\b/.test(p)) return 4500;
  if (/twitter|\bx\b|\bx\s*account|\bx\.com/.test(p)) return 3500;
  if (/outlook/.test(p)) return 1000;
  if (/gmail|google mail/.test(p)) return 1000;
  if (/telegram/.test(p)) return 1000;
  return null;
};
export const growthMarkup = (platform = '', name = '') => {
  const p = `${platform} ${name}`.toLowerCase();
  if (/instagram|\binsta\b/.test(p)) return 800;
  if (/tiktok/.test(p)) return 1000;
  if (/youtube|\byt\b/.test(p)) return 1000;
  if (/facebook|\bfb\b/.test(p)) return 2000;
  if (/twitter|\bx\s*\b|x\.com/.test(p)) return 1100;
  return 500;
};
export const naira = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.round(Number(value) * 100) / 100 : null;
export async function boostr(action, fields = {}) {
  const key = process.env.BOOSTR247_API_KEY;
  if (!key) throw new Error('247Boostr is not configured. BOOSTR247_API_KEY is missing from server environment variables.');
  const response = await fetch(BOOSTR247_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-Key': key },
    body: JSON.stringify({ action, ...fields }),
    signal: AbortSignal.timeout(18000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.status === false) {
    const error = new Error(data?.message || data?.error || `247Boostr request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}
export const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(body)
});
