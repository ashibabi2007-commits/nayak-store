// Auth helpers: password hashing, HMAC session cookie, cookie utilities.
// Works in both Express (local/Render) and Vercel Node functions.
import crypto from 'crypto';

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const h = crypto.scryptSync(password, salt, 64).toString('hex');
  try { return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash)); }
  catch { return false; }
}

export function makeSession(secret) {
  const expiry = Date.now() + 7 * 24 * 3600 * 1000; // 7 days
  const sig = crypto.createHmac('sha256', secret).update('admin:' + expiry).digest('hex');
  return expiry + '.' + sig;
}

export function validSession(cookie, secret) {
  if (!cookie) return false;
  const [exp, sig] = cookie.split('.');
  if (!exp || !sig) return false;
  const expected = crypto.createHmac('sha256', secret).update('admin:' + exp).digest('hex');
  let ok = false;
  try { ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)); } catch { ok = false; }
  return ok && Number(exp) > Date.now();
}

export function parseCookies(req) {
  const out = {};
  const raw = req.headers?.cookie;
  if (!raw) return out;
  raw.split(';').forEach(c => {
    const i = c.indexOf('=');
    if (i > -1) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}

// Set a cookie via raw header (works in Express AND Vercel Node functions).
export function setCookie(res, name, value, opts = {}) {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (opts.maxAge) parts.push(`Max-Age=${Math.floor(opts.maxAge / 1000)}`);
  const header = 'Set-Cookie';
  const prev = res.getHeader(header);
  if (Array.isArray(prev)) res.setHeader(header, [...prev, parts.join('; ')]);
  else if (prev) res.setHeader(header, [prev, parts.join('; ')]);
  else res.setHeader(header, parts.join('; '));
}

export function clearCookie(res, name) {
  setCookie(res, name, '', { maxAge: 0 });
}
