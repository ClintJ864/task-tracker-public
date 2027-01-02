// Live, view-only Google and Outlook calendars, read straight from this browser.
// Sign-ins and events stay on this device. Errors carry a code: 'tap' means the person has to press Refresh.
import { msClientId } from './calendar-config.js';
const fail = (code, message) => Object.assign(new Error(message || code), { code });
// This tab only: other pages at the same web address cannot read the Google pass from their own tabs.
const store = { get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} }, del(k) { try { sessionStorage.removeItem(k); } catch {} } };

async function getJson(url, headers, retried) {
  let r;
  try { r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); } catch { throw fail('net'); }
  if (r.status === 429 && !retried) { await new Promise(d => setTimeout(d, Math.min(+r.headers.get('Retry-After') || 2, 10) * 1000)); return getJson(url, headers, true); }
  if (r.ok) return r.json();
  const t = await r.text().catch(() => '');
  if (r.status === 401) throw fail('tap');
  if (/SERVICE_DISABLED|accessNotConfigured/.test(t)) throw fail('api_off');
  if (/insufficient|ACCESS_TOKEN_SCOPE/i.test(t)) throw fail('denied');
  throw fail('http', 'HTTP ' + r.status);
}

/* Google: a one-hour pass from the Google account already signed in. A browser cannot renew it without a tap. */
const GK = 'hc_gtoken', G = 'https://www.googleapis.com/calendar/v3/';
const google = {
  async connect() { const t = await window.hcAccount.googleCalendar(); store.set(GK, { t, x: Date.now() + 55 * 6e4 }); },
  async call(path, q) {
    const s = store.get(GK); if (!s || s.x < Date.now()) throw fail('tap');
    try { return await getJson(G + path + '?' + new URLSearchParams(q), { Authorization: 'Bearer ' + s.t }); }
    catch (e) { if (e.code === 'tap' || e.code === 'denied') store.del(GK); throw e; }
  },
  async all(path, q) { const out = []; let p = ''; for (let i = 0; i < 20; i++) { const r = await google.call(path, { ...q, ...(p ? { pageToken: p } : {}) }); out.push(...(r.items || [])); p = r.nextPageToken; if (!p) break; } return out; },
  list: () => google.all('users/me/calendarList', { maxResults: 250 }),
  events: (id, from, to) => google.all(`calendars/${encodeURIComponent(id)}/events`, { singleEvents: true, timeMin: from.toISOString(), timeMax: to.toISOString(), maxResults: 250, fields: 'nextPageToken,items(id,status,summary,start,end)' }),
  async forget() { store.del(GK); }
};

/* Outlook: Microsoft sign-in by full-page redirect, then renewed quietly for about a day. */
const SC = ['Calendars.Read'], GRAPH = 'https://graph.microsoft.com/v1.0/', here = new URL('./', location.href).href;
let lib, app;
const ms = () => app ??= (async () => {
  lib = await import('./msal.js');
  const m = await lib.createStandardPublicClientApplication({ auth: { clientId: msClientId, authority: 'https://login.microsoftonline.com/consumers', redirectUri: here }, cache: { cacheLocation: 'localStorage' } });
  await m.handleRedirectPromise().catch(e => { outlook.problem = e.errorCode === 'access_denied' ? 'denied' : 'signin'; });
  return m;
})().catch(e => { app = null; throw fail('net', e.message); });
const outlook = {
  setUp: !!msClientId, problem: '',
  async connect() { const m = await ms(), account = m.getAllAccounts()[0]; await (account ? m.acquireTokenRedirect({ scopes: SC, account }) : m.loginRedirect({ scopes: SC, prompt: 'select_account' })); },
  async call(url) {
    const m = await ms(), account = m.getAllAccounts()[0];
    if (outlook.problem) { const p = outlook.problem; outlook.problem = ''; throw fail(p); }
    if (!account) throw fail('tap');
    let t;
    // No hidden-frame renewal: browsers block it, so after the quiet renewals run out it takes a tap.
    try { t = await m.acquireTokenSilent({ scopes: SC, account, cacheLookupPolicy: lib.CacheLookupPolicy.AccessTokenAndRefreshToken }); }
    catch (e) { throw fail(navigator.onLine === false || /network|timeout/.test(e.errorCode || '') ? 'net' : 'tap'); }
    // View only, always: refuse a sign-in that could change anything.
    if ((t.scopes || []).some(x => /write/i.test(x))) { await outlook.forget(); throw fail('wide'); }
    return getJson(url, { Authorization: 'Bearer ' + t.accessToken, Prefer: 'outlook.timezone="UTC"' });
  },
  async all(path) { const out = []; let u = GRAPH + path; for (let i = 0; i < 20 && u; i++) { if (!u.startsWith(GRAPH)) break; const r = await outlook.call(u); out.push(...(r.value || [])); u = r['@odata.nextLink']; } return out; },
  list: () => outlook.all('me/calendars?$select=id,name&$top=100'),
  events: (id, from, to) => outlook.all(`me/calendars/${encodeURIComponent(id)}/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$select=id,subject,start,end,isAllDay,isCancelled&$top=100`),
  async forget() { if (!msClientId) return; try { await (await ms()).clearCache(); } catch {} }
};
window.hcCal = { Google: google, Outlook: outlook };
// Coming back from Microsoft: finish the sign-in before the page changes the address.
if (msClientId && /[#&]state=/.test(location.hash) && /[#&](code|error)=/.test(location.hash)) await ms().catch(() => {});
