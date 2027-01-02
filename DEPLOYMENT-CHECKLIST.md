# StaffOS 2.2.0 acceptance

- Set STAFFOS_DEVELOPER_IDS with your own trusted account ID.
- Test /setup, /autosetup and /sticky in a test guild that you do not own but have joined.
- Verify owner audit records the actual developer ID.
- Confirm private staff records, actual Discord privileged role changes and ownership audit do not become accessible from configuration access alone.
- Leave the test guild: stale controls and web state/mutations must be denied.
- If desired deploy website 1.1.0 and verify Discord sign-in with developer account. Existing website domain and variables stay the same.

--- Prior checklist ---

# Additional 2.1.0 checks

- Update the existing bot Railway service; leave the independent website and current database alone.
- Confirm eight base commands registered. Server Members Intent remains required; Message Content intent is not required.
- In a test channel, verify bot View Channel, Send Messages and Read Message History. Run /sticky set as owner; have a member post; wait 15 seconds and verify the previous bot sticky disappears without deleting the member's message. Check /sticky status, restart bot, then remove it.
- Run /autosetup on an existing configuration; review and apply existing rank changes. Verify managers can supervise only the configured lower-ranked roles in their allowed department. Verify no Discord role is moved or assigned.
- Verify the existing separated website still signs in and loads bot data.

--- Previous 2.0.0 release checklist follows ---

# Deployment acceptance checklist

Use a separate test Discord application/server before enabling StaffOS on a production community.

- [ ] Enable Server Members Intent. Install application and bot with necessary permissions. Keep token in hosting secrets.
- [ ] Confirm startup and seven slash commands; run /setup as owner, add roles, set manager ranks/departments, enable modules, finish and sync roster.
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
- [ ] Verify src/web/brand-logo.png is served as the StaffOS mark.


## 2.0.0 live acceptance — required

- [ ] Back up and restore a staging copy of the existing database; verify retained history, roles and settings without running two active replicas.
- [ ] Install dependencies on Node 22.15+; npm run check, npm test, build Docker image and start canary deployment.
- [ ] Use /autosetup on a fresh and existing staging guild. Change a candidate role/channel between review and Apply; confirm stale scan is rejected. Verify management access is still owner-only until selected.
- [ ] Test V2 containers, section thumbnails/accessories, selects, error messages and modals in desktop and mobile Discord; test legacy fallback for long records and export files.
- [ ] Publish application/support panel twice and confirm the same bot-owned message is updated. Verify ordinary members have no access to staff private data.
- [ ] Reassign a submitted task; inspect preserved evidence as an authorized manager and verify daily overdue reminder behavior with alerts enabled and disabled.
- [ ] Test accepted applicant already manually holding the role; verify onboarding can be marked complete without another Discord role grant. Test elevated role refusal.
- [ ] Visit the dashboard in desktop and mobile browser. Test actual OAuth login, logout, session expiration, wrong origin/CSRF, role revocation, cross-guild access, server switch and retry request handling.
- [ ] Verify both Postgres and JSON persistence if the deployment supports both; confirm /ready reports Discord readiness and /health reports HTTP liveness.
- [ ] Verify /dev diagnostics is unavailable to ordinary administrators, non-allowlisted users and non-hub guilds.
- [ ] Record actual live acceptance outcomes before using in a production community.
