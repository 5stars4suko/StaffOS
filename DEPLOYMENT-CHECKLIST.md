# Deployment acceptance checklist

Use a separate test Discord application/server before enabling StaffOS on a production community.

- [ ] Enable Server Members Intent. Install application and bot with necessary permissions. Keep token in hosting secrets.
- [ ] Confirm startup and five slash commands; run /setup as owner, add roles, set manager ranks/departments, enable modules, finish and sync roster.
- [ ] Confirm a regular member cannot open management records; confirm a manager cannot view peers, managers above them, other departments or their own review.
- [ ] Configure quotas for a test role. Open a native support ticket as a nonstaff member, claim and resolve as test staff; verify single credit.
- [ ] Configure an opening and application questions; submit, schedule interview, score, accept/deny. Test closed applicant DMs.
- [ ] Confirm safe applicant role assignment and trial record; confirm elevated role assignment is refused.
- [ ] Assign a task, submit evidence, verify; attempt duplicate approval. Test return and reassignment.
- [ ] Request and approve inactivity; confirm updated quota targets.
- [ ] Add a strike, revoke it, record evaluation, check personal history and confidential report access.
- [ ] Create training, answer correctly/incorrectly, verify completed status.
- [ ] Test direct role changes and offboarding in test guild. Ensure unrelated Discord roles are kept.
- [ ] Set a private reports channel, snapshot previous week and review /manage reports. Inspect daily/weekly automated report behavior at scheduled UTC time.
- [ ] Restart service and ensure saved records survive.
- [ ] Inspect logs; use least privilege and remove unnecessary scopes/permissions.

## 1.2.0 additional checks

- [ ] Verify Smart Setup detects the intended roles and private report destination without auto-granting manager access. Confirm practice mode leaves real records unchanged.
- [ ] Create a repeating assignment, verify a cycle, pause and resume; confirm no duplicate tasks.
- [ ] If dashboard is enabled, verify the HTTPS domain and exact OAuth2 callback, log in as owner/manager/regular member, test server isolation, role revocation, and shared Discord/web records.
- [ ] If official hub is enabled, verify /dev only registers in that server; unlisted users and other guilds cannot invoke it. Review the preview and apply in a test hub first.
- [ ] Confirm all public and private channel permissions with a regular member and trusted staff. Verify rerunning does not duplicate resources, and unrelated resources remain unchanged.

## 1.2.1 hub design acceptance

- [ ] Preview and apply /dev hub-setup on a test hub with the same persistent database. Verify legacy channel IDs, messages and role membership survive.
- [ ] Verify emoji names, bot avatar, channel links and Add StaffOS invite on desktop and mobile.
- [ ] Confirm Beta Tester access to beta feedback only, not private staff or development channels. Confirm public guides are read-only.
- [ ] Confirm reapply updates owned channel settings and does not duplicate guides or delete unrelated resources.

## 1.3.0 hub checks

- [ ] Enable Community and confirm setup refuses without it.
- [ ] Verify Suggestions, Showcase and Bug Reports are forums, with tags, list/gallery layouts, starter posts and normal members able to post and reply.
- [ ] Verify old chats remain read-only in Discussion Archive and their history survives.
- [ ] Move a guide and the live status panel via /dev panel; check previous bot messages become relocation notices, saved IDs survive restarts, and /dev hub-setup respects destinations.
- [ ] Observe the live status panel for several minutes. Confirm a single message updates, heartbeat history survives restart, and stale timestamps are treated as unknown.

## 1.4.0 dashboard checks

- [ ] Visit the dashboard URL and confirm the StaffOS logo is visible on login, favicon and sidebar.
- [ ] On desktop and mobile, check navigation, server switching, refresh, staff profiles and assignment forms.
- [ ] Configure OAuth with the exact HTTPS callback URL. Verify owner and manager scopes and confirm data changes appear in Discord.
- [ ] Confirm /health returns dashboardReady: true. If false, check Dashboard OAuth credentials and PORT.
- [ ] Replace src/web/brand-logo.webp with the original logo if the exact bitmap is available, then redeploy.
