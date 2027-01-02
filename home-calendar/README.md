# Home calendar (no Claude needed)

Runs in any browser. Uses the same Firebase project as the task tracker.

1. Firebase console > cj-task-tracker > Firestore Database > Rules. Paste the contents of
   rules-to-add.txt straight after the line `match /databases/{database}/documents {`.
   Leave everything else as it is. Publish.
2. Put this folder on your site, for example as `home-calendar` in task-tracker-public.
3. Open it, sign in with Google, then Settings > Family sharing > add a family member's Google email.
4. On their device, open the same address, sign in with their own Google account, then
   browser menu > Add to Home screen.

The code is public. The calendar itself can only be opened by you and the people you add.

## Family calendar from Outlook (view only)
- Shows one calendar: the Microsoft family group's shared "Your family". Nothing else is read.
- Needs its own app registration (personal accounts, single-page application, redirect URI = this page's address,
  permission Calendars.Read only). Put its client ID in calendar-config.js. Do not reuse an app that has write
  permissions: the page refuses a sign-in that carries any.
- The sign-in and events stay on the connected device. When the sign-in runs out (about a day) and nobody is using the
  page, it goes to Microsoft and back by itself; if Microsoft has forgotten the person, a Refresh button shows.
- msal.js is @azure/msal-browser 5.23.0, bundled with esbuild.
