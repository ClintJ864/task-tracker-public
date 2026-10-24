# Bill Payer — new PWA (plan)

## Context
CJ wants a personal bill tracker that installs as its own app, separate from the Task Tracker. v1 tracks and reminds only. It never moves money. It covers recurring bills, due-date reminders, a monthly budget summary and payment history. It holds personal data only. Bill data lives only in each person's private Firestore path or in localStorage on the device. It is never committed to this public repo.

## Approach
Add a self-contained PWA in a new `bills/` folder. It follows the same pattern as the root app: one `index.html` with inline CSS and JS, an ES-module Firebase sync block, local-only fallback, and network-first service worker. It reuses the existing Firebase project, `firebase-config.js` and Google sign-in. GitHub Pages will serve it at `…/task-tracker-public/bills/`.

### Files
| File | Action |
|---|---|
| `bills/index.html` | New. The UI, the logic, and a Firebase module block copied from `index.html:1362-1460` and adapted |
| `bills/manifest.json` | New. Name "Bill Payer", `scope: "./"`, `start_url: "./index.html"`, its own theme colour |
| `bills/service-worker.js` | New. Copied from root `service-worker.js` with `CACHE_NAME = "bill-payer-v1"` and the bills shell paths |
| `bills/icons/` | New. 192/512 icons, regular and maskable (simple generated PNGs) |
| `index.html` | Small change: a header link to "Bill Payer" (optional) |
| `README.md` | Add a "Bill Payer" section covering install URL and sync |
| `firestore.rules` | **No change.** `users/{uid}/{document=**}` already covers `users/{uid}/bills/*` |

`bills/index.html` imports `../firebase-config.js` so there is one config for both apps.

### Data model
Firestore stores one doc per record, not one big state doc. That keeps history from hitting the 1MB doc limit.
- `users/{uid}/bills/{billId}`: `name, payee, category, amount, currency("AUD"), dueDate("YYYY-MM-DD"), frequency("once|weekly|fortnightly|monthly|quarterly|yearly"), remindDaysBefore(3), payRef/notes, active, updatedAt`
- `users/{uid}/payments/{paymentId}`: `billId, billName, amount, paidDate, dueDate, reference, createdAt`

The local fallback mirrors this as two localStorage keys, `bp-bills-v1` and `bp-payments-v1`. The keys use the same try/catch helpers as root `loadState`/`saveState` (`index.html:760-766`).

### Core logic (plain JS in `bills/index.html`)
- `nextDueDate(dateStr, frequency)`: advances the due date and clamps to month end, so Jan 31 becomes Feb 28. Reuses the date-helper style of `dateFromStr`/`addDaysStr` (`index.html:1129-1133`).
- `markPaid(bill, {amount, date, ref})`: writes a payment record. A recurring bill gets `dueDate = nextDueDate(...)`. A one-off bill gets `active=false`.
- `billStatus(bill, today)`: returns overdue, due soon (within `remindDaysBefore`) or upcoming.
- `monthSummary(yyyyMM)`: totals due, paid and outstanding for the month, plus totals by category. It covers projected recurring occurrences in that month and payments made in it.

### UI (tabs, same visual tokens as the root `.viz-root` CSS vars, light and dark)
1. **Upcoming**: overdue and due-soon banner at the top, then bills sorted by due date with a status chip and a "Mark paid" button. Paid opens a small sheet for amount, date and reference.
2. **Bills**: add, edit or archive a bill (form for name, payee, amount, due date, frequency, category, reminder days, notes).
3. **Summary**: month picker, three stat tiles (Due, Paid, Outstanding) and a category breakdown bar list.
4. **History**: payment log, newest first, filterable by bill, with CSV export.
- Header: sync status plus Sign in/Sign out, the same elements and IDs as the root app.

### Reminders (no backend, Spark plan)
- In-app: the due-soon/overdue banner, and an app-icon badge where `navigator.setAppBadge` is supported.
- System notification when the app is opened or focused and something is due. The app asks for permission once with `Notification.requestPermission()` and shows notifications through the service worker registration.
- An "Add to Google Calendar" button on each bill opens a prefilled `calendar.google.com/calendar/render?action=TEMPLATE&…` link with a recurrence rule. This gives reliable reminders even when the app is closed.
- Out of scope: background push while the app is closed. That needs FCM plus Cloud Functions on the paid Blaze plan.

### Sync module
Adapted from `index.html:1362-1460`, with these changes:
- Use `onSnapshot` on the `bills` and `payments` collections, and `setDoc`/`deleteDoc` for each record.
- On first sign-in, upload any local-only records.
- Register the change listener **once**, outside `onAuthStateChanged`, and read the current user from a variable. The root app re-adds `tracker:change` on every auth change, so it stacks duplicate writes. That bug is not copied here.

## Verification
1. `python3 -m http.server 8000` from the repo root, then open `http://localhost:8000/bills/`.
2. Playwright script in the scratchpad, run in local-only mode. It checks:
   - adding a monthly bill due Jan 31 and marking it paid sets the next due date to Feb 28;
   - a payment appears in History;
   - the Summary totals add up;
   - the overdue banner appears for a past due date;
   - the data survives a reload.
3. Screenshots at phone width (390px) and on desktop, in light and dark mode.
4. Confirm the service worker registers with scope `/bills/` and the app works offline after the first load.
5. Firebase sync is checked by hand after deploy: sign in on two devices and confirm a bill added on one appears on the other.
6. Commit to `claude/festive-dirac-4mq9ui` and push. No PR unless asked.
