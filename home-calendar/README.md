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
