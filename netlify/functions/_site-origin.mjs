// Payment and OAuth callbacks must be built from trusted Netlify configuration,
// never from browser-controlled Origin or Host request headers.
export function siteOrigin() {
  const configured = String(process.env.DEPLOY_PRIME_URL || process.env.URL || '').trim();
  if (!configured) throw new Error('The secure site callback URL is not configured.');
  let parsed;
  try { parsed = new URL(configured); } catch { throw new Error('The secure site callback URL is invalid.'); }
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
    throw new Error('The secure site callback URL must be a valid HTTPS URL.');
  }
  return parsed.origin;
}
