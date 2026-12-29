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
