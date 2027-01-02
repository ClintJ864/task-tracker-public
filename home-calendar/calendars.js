// The shared Outlook calendar "Your family", view only, read straight from this browser. No other calendar is read.
// The sign-in and events stay on this device. Errors carry a code: 'tap' means the person has to press Refresh.
import { msClientId } from './calendar-config.js';
const fail = (code, message) => Object.assign(new Error(message || code), { code });
async function getJson(url, headers, retried) {
  let r;
  try { r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); } catch { throw fail('net'); }
  if (r.status === 429 && !retried) { await new Promise(d => setTimeout(d, Math.min(+r.headers.get('Retry-After') || 2, 10) * 1000)); return getJson(url, headers, true); }
  if (r.ok) return r.json();
  const t = await r.text().catch(() => '');
  if (r.status === 401) throw fail('tap');
  if (/insufficient|ACCESS_TOKEN_SCOPE/i.test(t)) throw fail('denied');
  throw fail('http', 'HTTP ' + r.status);
}

/* Outlook: Microsoft sign-in by full-page redirect, then renewed quietly for about a day.
   After that renew() goes to Microsoft and straight back without asking, if it still remembers the person. */
const FAMILY = 'your family', AK = 'hc_ms_auto';
const SC = ['Calendars.Read'], GRAPH = 'https://graph.microsoft.com/v1.0/', here = new URL('./', location.href).href;
let lib, app;
const ms = () => app ??= (async () => {
  lib = await import('./msal.js');
  const m = await lib.createStandardPublicClientApplication({ auth: { clientId: msClientId, authority: 'https://login.microsoftonline.com/consumers', redirectUri: here }, cache: { cacheLocation: 'localStorage' } });
  await m.handleRedirectPromise().catch(e => { outlook.problem = /^(login|interaction|consent)_required$/.test(e.errorCode) ? 'tap' : /access_denied/.test((e.errorCode || '') + e.message) ? 'denied' : 'signin'; });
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
  async renew() {
    // At most one try in 6 hours, so a forgotten sign-in cannot bounce the page again and again.
    try { if (Date.now() - (+localStorage.getItem(AK) || 0) < 216e5) return false; localStorage.setItem(AK, Date.now()); } catch { return false; }
    const m = await ms(), account = m.getAllAccounts()[0]; if (!account) return false;
    await m.acquireTokenRedirect({ scopes: SC, account, prompt: 'none' }); return true;
  },
  async events(from, to) {
    const c = (await outlook.all('me/calendars?$select=id,name&$top=100')).find(x => (x.name || '').trim().toLowerCase() === FAMILY);
    if (!c) throw fail('nofamily');
    return outlook.all(`me/calendars/${encodeURIComponent(c.id)}/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$select=id,subject,start,end,isAllDay,isCancelled&$top=100`);
  },
  async forget() { if (!msClientId) return; try { await (await ms()).clearCache(); } catch {} }
};
window.hcCal = { Outlook: outlook };
// Coming back from Microsoft: finish the sign-in before the page changes the address.
if (msClientId && /[#&]state=/.test(location.hash) && /[#&](code|error)=/.test(location.hash)) await ms().catch(() => {});
