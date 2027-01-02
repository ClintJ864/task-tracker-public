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

## Live Google and Outlook (view only)
- Google: switch on the Google Calendar API in the Firebase project's Google Cloud console. Then Settings > Connect.
  Google's pass lasts an hour and a browser can't renew it alone, so the page keeps the last events and offers Refresh.
- Outlook: needs its own app registration (personal accounts, single-page application, redirect URI = this page's
  address, permission Calendars.Read only). Put its client ID in calendar-config.js. Do not reuse an app that has
  write permissions: the page refuses a sign-in that carries any.
- Events and sign-ins stay on the connected device. They are not copied into the family calendar.
- msal.js is @azure/msal-browser 5.23.0 and firebase.js is firebase 10.12.2, both bundled with esbuild.
