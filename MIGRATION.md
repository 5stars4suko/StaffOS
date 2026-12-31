# StaffOS 2.0.0 upgrade and migration

## Compatibility contract

The database continues to use the existing PostgreSQL table staffos_guilds (guild_id TEXT primary key, state JSONB, updated_at), or the existing single-process JSON state file selected by DATA_FILE. No SQL ALTER, table rename, record deletion, role deletion, or schema reset is required. The schema marker stays at 1. Version 2 adds optional task history, recurringTasks and taskReminders fields and hydrates missing known defaults when reading/writing older records. Existing module choices, settings, staff roles, audit history, notes, applicants, training, assignments, and unknown keys are not replaced. Previously missing defaults are filled additively; they are not reconstructed past activity. Existing tasks cannot reconstruct evidence already discarded in older releases.

## Before upgrade

1. Back up your project repository/source and current deployment revision. Export the actual persistent database using Railway PostgreSQL backup/snapshot facilities, or copy the existing JSON state file while the bot is stopped. Confirm that the backup can be restored. Do not put backups or secrets inside the source repository.
2. Record the existing Railway variables privately. Keep DISCORD_TOKEN, DATABASE_URL or DATA_FILE, optional DISCORD_GUILD_ID, dashboard OAuth variables and developer hub variables unchanged.
3. Stop or disable the existing replica before running a second one. Only one StaffOS bot replica should be active. JSON storage requires a persistent volume; PostgreSQL is recommended for Railway.
4. In a staging guild, extract this ZIP at the repository root (package.json, Dockerfile and src/ at the root). Install dependencies with Node 22.15+ and run npm run check and npm test. Then use a separate bot token/application and test database for live tests.

## Upgrade Railway

1. Commit this source to your existing private repository. Do not commit .env, data, node_modules or tokens.
2. Keep the existing PostgreSQL attachment/connection variable or persistent /data volume. Do not provision an empty replacement database unintentionally.
3. Start a single deployment; verify the logs report StaffOS 2.0.0 ready, expected DB mode and command registration.
4. Check /health for the optional dashboard listener and /ready for Discord gateway readiness. A 200 /health is liveness, not proof of Discord readiness.
5. Run /setup, review existing roles/settings, and /staffos. Run Auto Setup only if needed. Any old Apply Matches component generated before 2.0.0 must be refreshed with /autosetup.
6. Republish your public application/support panel from /setup > Application and support channel > Publish panel. The tracked existing bot-owned message is updated rather than intentionally duplicated.
7. Verify staff roster, quota ledger, tasks, applications, manager scopes and hub panel IDs. Review the live acceptance checklist.

## Rollback

If live Discord or client behavior has a V2 issue, first set STAFFOS_COMPONENTS_V2=false and redeploy. New replies/panels will use legacy embeds. Discord does not allow the V2 message flag to be removed from existing messages, so old V2 messages must be refreshed or replaced; this release retains V2 when editing already modern messages. An older StaffOS release cannot reliably edit those V2 public messages.

For a full rollback, stop 2.0.0, restore the prior code deployment plus the verified pre-upgrade database backup, then restart exactly one replica. Restoring a pre-upgrade backup discards changes made since it was taken; decide whether those changes require manual export/reconciliation first. Do not run old and new versions simultaneously. Never restore an old database over a live writable deployment.

## Operational notes

- Overdue task reminders follow the existing Alerts setting; turn alerts off if you do not want daily reminders. Daily means UTC calendar date, and a delivery failure is not retried until a later UTC day.
- Auto Setup name and role hierarchy matching is heuristic; check candidates before applying. Membership counts from the cache are labelled as such, not claimed to be a complete roster for larger guilds.
- Dashboard sessions remain in memory and require login after restart; one replica is required. Existing login cookies and tokens are not exported or stored in guild state.
- Keep the bot's role above only the roles you intentionally want it to manage. Elevated staff roles must be assigned manually by an authorized human.
