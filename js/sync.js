// Sincronización con Supabase (REST directo, sin librerías). Los datos se guardan siempre en localStorage
// y, si hay sesión, se copian a la tabla app_state (una fila por usuario, protegida con RLS).
const URL_BASE = 'https://pjoayeyvgnoqjdohcjzi.supabase.co';
const API_KEY = 'sb_publishable_l2nvWASOJtA9fXqxoX14BA_tiZKf31V';
const SKEY = 'forma.auth';

const H = (token) => ({ apikey: API_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) });
const readSession = () => { try { return JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch { return null; } };
const writeSession = (s) => { try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch {} };

let session = readSession();
export const email = () => session?.user?.email || null;
export const signedIn = () => !!session?.access_token;

async function call(path, opts = {}) {
  const r = await fetch(URL_BASE + path, opts);
  let body = null; try { body = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(body?.msg || body?.message || body?.error_description || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return body;
}

function adopt(b) {
  session = { access_token: b.access_token, refresh_token: b.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (b.expires_in || 3600), user: b.user || session?.user };
  writeSession(session);
}

// Registro / ingreso con correo y contraseña (sin enviar correos: desactiva "Confirm email" en Supabase).
export async function signUp(mail, pass) {
  const b = await call('/auth/v1/signup', { method: 'POST', headers: H(), body: JSON.stringify({ email: mail.trim(), password: pass }) });
  if (!b.access_token) { const e = new Error('confirm'); e.confirm = true; throw e; }
  adopt(b);
}

export async function signIn(mail, pass) {
  adopt(await call('/auth/v1/token?grant_type=password', { method: 'POST', headers: H(), body: JSON.stringify({ email: mail.trim(), password: pass }) }));
}

export function signOut() { session = null; writeSession(null); }

async function token() {
  if (!session) throw new Error('Sin sesión');
  if (session.expires_at - 60 < Date.now() / 1000) {
    try { adopt(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: H(), body: JSON.stringify({ refresh_token: session.refresh_token }) })); }
    catch (e) { if (e.status >= 400 && e.status < 500) signOut(); throw e; }
  }
  return session.access_token;
}

// Devuelve { data, updated_at } o null si aún no hay fila.
export async function pull() {
  const t = await token();
  const rows = await call(`/rest/v1/app_state?select=data,updated_at&user_id=eq.${session.user.id}`, { headers: H(t) });
  return rows[0] || null;
}

export async function push(data) {
  const t = await token();
  await call('/rest/v1/app_state?on_conflict=user_id', {
    method: 'POST', headers: { ...H(t), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: session.user.id, data, updated_at: new Date().toISOString() }),
  });
}

// Unión de dos copias: en conflicto gana "mine" (la copia de este dispositivo).
export function merge(theirs, mine) {
  const out = { ...theirs, ...mine, logs: {}, walk: { ...(theirs.walk || {}), ...(mine.walk || {}) }, warm: {} };
  for (const src of [theirs.logs || {}, mine.logs || {}]) for (const [d, exs] of Object.entries(src)) out.logs[d] = { ...(out.logs[d] || {}), ...exs };
  for (const src of [theirs.warm || {}, mine.warm || {}]) for (const [d, st] of Object.entries(src)) out.warm[d] = { ...(out.warm[d] || {}), ...st };
  out.t = Math.max(theirs.t || 0, mine.t || 0);
  return out;
}
