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

const uid = () => session.user.id;

// Lee todas las filas de una tabla (paginado de 1000 en 1000). RLS ya filtra por usuario.
export async function fetchAll(table, cols) {
  const t = await token(), out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await call(`/rest/v1/${table}?select=${cols}`, { headers: { ...H(t), 'Range-Unit': 'items', Range: `${from}-${from + 999}` } });
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// Reemplaza por completo lo guardado para esas fechas (series y marcas) por las filas dadas.
export async function replaceDates(dates, sets, checks) {
  const t = await token();
  for (const part of chunks(dates, 40)) {
    const list = `in.(${part.join(',')})`;
    await call(`/rest/v1/sets?performed_on=${list}`, { method: 'DELETE', headers: H(t) });
    await call(`/rest/v1/checks?day=${list}`, { method: 'DELETE', headers: H(t) });
  }
  const post = (table, rows, conflict) => call(`/rest/v1/${table}?on_conflict=${conflict}`, {
    method: 'POST', headers: { ...H(t), Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.map((r) => ({ user_id: uid(), ...r }))),
  });
  for (const part of chunks(sets, 500)) await post('sets', part, 'user_id,performed_on,exercise_id,set_no');
  for (const part of chunks(checks, 500)) await post('checks', part, 'user_id,day,kind,item');
}

// Registra los ejercicios que aparecen en las series (catálogo general; no sobrescribe los existentes).
export async function ensureExercises(list) {
  if (!list.length) return;
  const t = await token();
  await call('/rest/v1/exercises?on_conflict=user_id,id', {
    method: 'POST', headers: { ...H(t), Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(list.map((e) => ({ user_id: uid(), id: e.id, name: e.name }))),
  });
}
