// Signing in, and the blunders people with an account keep. No other file talks to Supabase.
import { GOOGLE_CLIENT_ID, SUPABASE_KEY, SUPABASE_URL } from './config.js';

const SESSION = 'bt:auth'; // where the browser remembers who is signed in
const GOOGLE = 'bt:google'; // what was sent to Google, to recognise its answer
const PAGE = 500;

export const configured = !!SUPABASE_URL;
export const me = { email: '' }; // empty until someone signs in

let client = null, connecting = null;

// The library is only loaded for people who sign in.
function connect() {
  return connecting ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/supabase.js', import.meta.url);
    script.onload = () => {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce', storageKey: SESSION } });
      resolve(client);
    };
    script.onerror = () => { connecting = null; script.remove(); reject(new Error('Supabase could not be loaded.')); };
    document.head.append(script);
  });
}

const checked = ({ data, error }) => { if (error) throw error; return data; };

async function refresh() {
  const { session } = checked(await client.auth.getSession());
  me.email = session?.user.email ?? '';
}

// Picks up an earlier session, the return from Google, or an emailed link.
export async function restore() {
  if (!configured) return;
  if (await fromGoogle()) return;
  const query = new URLSearchParams(location.search);
  const failure = query.get('error_description');
  if (failure) {
    history.replaceState(null, '', location.pathname);
    throw new Error(failure);
  }
  const returning = query.has('code');
  if (!returning && !localStorage.getItem(SESSION)) return;
  await connect();
  await refresh();
  // The link was opened in another browser, was used before, or has expired.
  if (returning && !me.email) {
    history.replaceState(null, '', location.pathname);
    throw new Error('');
  }
}

const here = () => location.origin + location.pathname;

const random = () => crypto.randomUUID() + crypto.randomUUID();
async function sha256(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Google sends people back here with a signed token, which Supabase then checks. Only the email address is asked for.
export async function withGoogle() {
  const sent = { state: random(), nonce: random() };
  sessionStorage.setItem(GOOGLE, JSON.stringify(sent));
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID, redirect_uri: here(), response_type: 'id_token', scope: 'openid email',
    state: sent.state, nonce: await sha256(sent.nonce), prompt: 'select_account',
  })}`);
}

// True when this visit is Google's answer and it signed someone in.
async function fromGoogle() {
  const answer = new URLSearchParams(location.hash.slice(1));
  if (!answer.has('state')) return false;
  const sent = JSON.parse(sessionStorage.getItem(GOOGLE) ?? 'null');
  sessionStorage.removeItem(GOOGLE);
  history.replaceState(null, '', location.pathname);
  if (answer.get('error') === 'access_denied') return false; // changed their mind
  if (sent?.state !== answer.get('state') || !answer.has('id_token')) throw new Error(answer.get('error') ?? '');
  await connect();
  checked(await client.auth.signInWithIdToken({ provider: 'google', token: answer.get('id_token'), nonce: sent.nonce }));
  await refresh();
  return true;
}
export async function sendEmail(email) {
  await connect();
  checked(await client.auth.signInWithOtp({ email, options: { emailRedirectTo: here() } }));
}
export async function enterCode(email, token) {
  checked(await client.auth.verifyOtp({ email, token, type: 'email' }));
  await refresh();
}
export async function signOut() {
  await client.auth.signOut({ scope: 'local' });
  me.email = '';
}

// ---------- saved blunders ----------

// Supabase caps the size of one answer, so long lists arrive in parts.
async function all(query) {
  const rows = [];
  for (;;) {
    const part = checked(await query().order('practised_at', { ascending: false }).order('id').range(rows.length, rows.length + PAGE - 1));
    rows.push(...part);
    if (part.length < PAGE) return rows;
  }
}

const review = r => ({ box: r.box, due: Date.parse(r.due), tries: r.tries, wins: r.wins });

// The review schedule for one chess player, and the positions that are due now.
export async function loadReviews(account) {
  const mine = columns => client.from('blunders').select(columns).eq('account', account);
  const [rows, due] = await Promise.all([
    all(() => mine('id,box,due,tries,wins')),
    all(() => mine('puzzle').lte('due', new Date().toISOString())),
  ]);
  return { reviews: Object.fromEntries(rows.map(r => [r.id, review(r)])), due: due.map(r => r.puzzle) };
}

// Everything on the shelf, newest first.
export async function loadBlunders() {
  const rows = await all(() => client.from('blunders').select('account,puzzle,box,due,tries,wins,practised_at'));
  return rows.map(r => ({ account: r.account, puzzle: r.puzzle, review: review(r), practised: Date.parse(r.practised_at) }));
}

// Takes blunders out of the history, a few at a time as their ids travel in the address.
export async function remove(items) {
  for (let i = 0; i < items.length; i += 100) {
    const ids = items.slice(i, i + 100).map(item => item.puzzle.id);
    for (const id of ids) unsaved.delete(id);
    checked(await client.from('blunders').delete().in('id', ids));
  }
}

const unsaved = new Map(); // kept until the database has them, so a lost connection loses nothing

export async function save(...items) {
  for (const item of items) unsaved.set(item.puzzle.id, item);
  const batch = [...unsaved.values()];
  for (let i = 0; i < batch.length; i += PAGE) {
    const part = batch.slice(i, i + PAGE);
    checked(await client.from('blunders').upsert(part.map(({ account, puzzle, review: r, practised }) => ({
      id: puzzle.id, account, puzzle, box: r.box, due: new Date(r.due).toISOString(), tries: r.tries, wins: r.wins,
      practised_at: new Date(practised).toISOString(),
    })), { onConflict: 'user_id,id' }));
    for (const item of part) if (unsaved.get(item.puzzle.id) === item) unsaved.delete(item.puzzle.id);
  }
}
