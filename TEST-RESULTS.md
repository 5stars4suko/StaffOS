# StaffOS 2.2.0 verification

56/56 automated tests pass; syntax checks pass. New tests verify allowlist parsing and exact user identity, live member lookup, no config-only access to confidential data, delegated audit logs, denial after guild departure, sticky configuration, mocked OAuth guild switching and revoke, and actual mocked Discord settings interactions. No real Discord or Railway deployment was tested.

--- Previous test history ---

# StaffOS 2.1.0 verification

- 50/50 automated tests passed (37 previous tests + 13 new focused and interaction tests), plus npm run check.
- Verified with the fake Discord gateway and in-process fixtures: slash command authorization, configuration and replacement, status/removal, permission and channel validation, cooldown/coalescing, suppressing mentions and bot events, safe deletion, restart restoration, guild isolation, cleanup failures and persistence in the JSON-backed interaction harness.
- Verified Discord-order ranks, tie ordering, custom-named existing roles, immutable preview, owner-only reviewed rank synchronization, unchanged manager flags/quotas/responsibilities, stale scans, and full panel visibility with 25 tracked roles. Existing API and route tests remain green.
- New gateway intent, actual Discord channel send/delete, live Discord role positions and command registration, PostgreSQL and Railway were not live tested. This environment still uses mock Discord.js; no real bot token was used.
- Known tradeoff: a hard process crash between Discord message publish and DB write can leave an extra message. Normal failure paths clean up the newly posted message where possible; pending cleanup is retried and blocks further duplicates. A single bot replica is required. Stickies follow human messages only, and may wait up to the cooldown. The independently deployed website UI is unchanged.

--- Previous 2.0.0 audit and test history follows ---

# Testing and audit report

## Verified environment

- Node v26.15.1 for local syntax, unit and mocked integration tests. Deployment minimum remains Node 22.15+ (Dockerfile node:22-bookworm-slim).
- Baseline 1.5.0: 29/29 tests passed before modifications.
- Final 2.0.0: 37/37 tests passed; 0 skipped, 0 failures. npm run check passed.
- Tests do not require a live Discord token or external service. Fake Discord.js gateway/client is substituted through Node module hooks; web tests exercise the actual HTTP request handler using mocked Discord OAuth responses. JSON store tests exercise real file persistence and rollback.

| Area | Verification | Result |
|---|---|---|
| Fresh installation and existing upgrade | Mock owner setup, actual JSON persistence, additive hydration | Passed |
| Auto Setup | Read-only scan, role/channel heuristics, manager false, stale/changed scan rejected, valid channels protected | Passed |
| Role boundaries | Owner/manager/staff/member, department/rank, self-review exclusion, forged actions, hub allowlist | Passed |
| Discord UI | Legacy component budgets plus V2 recursive component/text budgets, action IDs, sections, fallback; mocked private and public publishing | Passed |
| Tasks | Assignment, evidence, return/approval rules, duplicate credit blocked, history, recurring cycles, invalid interval handling, overdue reminders | Passed |
| Recruitment | Opening, application, scheduling, evaluation, decision, role-scoped records in mock flow | Passed |
| Quotas & leave | UTC weeks, deduplicated credits/days, leave-adjustment, snapshots, promotion streak | Passed |
| Support / training / discipline | Mock ticket claim/resolve, training, confidential report boundary, existing tests | Passed |
| Web authentication | Mock OAuth state + PKCE, cookies, server isolation, CSRF, access revocation, request reference replay and conflict, logo/health/readiness endpoints | Passed |
| Developer hub | Existing tests for provisioning/archives, collisions, panel relocation, authorization and heartbeat status | Passed |
| Data | JSON DB isolation, serialized writes, rollback, restart/retained existing values | Passed |

## Not live-verified

The dependency fetch from registry.npmjs.org failed with EACCES in the sandbox. No npm lockfile could be produced, and actual discord.js and pg imports were not exercised. No actual Discord bot token, production database, Discord OAuth credential, staging guild, production deployment or browser-rendered screenshot was used. Consequently, Discord desktop/mobile rendering, REST acceptance of V2 payloads, modal timing over real network conditions, role assignment/overwrites, live OAuth redirects and PostgreSQL transactions, Docker build, Railway runtime and dashboard visual/accessibility QA remain to be validated. The API payload design was checked against Discord's official Components V2 documentation; mocked validation is not equivalent to API acceptance.

## Audit and engineering findings

| Area reviewed | Finding | Action |
|---|---|---|
| src/ui.mjs + onboarding.mjs | Repeated rows/emoji, embed-only design and crowded setup; scan application re-scanned unreviewed suggestions | New V2 adapter, simplified settings and review fingerprint; legacy fallback for long details |
| src/index.mjs | Some slow interactions acknowledged after contextual reads, unsafe stale scan, arbitrary entity selector for task reassign, duplicated public-panel write paths | Early acknowledgment on selected safe paths; scoped options; shared serialized publisher; validated destinations and record lookup |
| src/domain.mjs + recurring.mjs | Existing quota semantics and transaction dedup were substantial; task history was lost on reassignment and no direct overdue reminders | Preserved quota engine; added history/reminders and invalid recurrence pause |
| src/store.mjs | JSON serialized writes and PostgreSQL row locks already existed; older records could lack additive properties; idle pool errors not handled | Additive hydration, unchanged storage schema, idle pool error reporting |
| src/web.mjs + web-actions.mjs | Good baseline OAuth, state/PKCE, live role checks, CSRF; repeat POST could reapply mutations; channel and scan validation differed from Discord | Session-scoped idempotency/reference conflict, mutation serialization, role/channel parity, sanitized transport error messages |
| src/web/ | Existing functional frontend but branding placeholder and less explicit readiness/inbox state | Exact matching local artwork, unified styling and labels, real data summary, refresh and server preference |
| src/hub*.mjs + status.mjs | Tracked hub migration/relocation relies on identifiable legacy embeds and stored IDs | Preserved behavior; updated guide copy, diagnostics, and version revision; retained legacy hub message format |
| Railway/Docker | Existing single replica guidance, no secrets in source, package registry unavailable here | Retained Docker build and variables; documented backup, staging, readiness and rollback. No fake lockfile.|

## Known limitations / next acceptance checks

- V2 rendering is applied to eligible panels rather than converting every embed. Long records or file exports are sent as separate private legacy responses if needed; hub guide/status messages stay compatible with the existing identity-tracking mechanism.
- Auto Setup is deterministic heuristic matching, not AI classification. It does not guarantee all staff roles are detected, create missing roles/channels, or change permissions. The member cache may be incomplete; launch/roster sync performs full detection.
- Existing interviews use text date/time/timezone and instructions plus Discord DMs; no native scheduled Discord events or calendar service was added.
- Dashboard remains owner/manager management-focused; personal staff and applicant submissions remain Discord-native. Dashboard session idempotency is in-memory, bounded and not a durable cross-replica exactly-once guarantee.
- Role changes are external Discord operations followed by local persistence, not a distributed transaction. Live Discord hierarchy and simultaneous role edits need acceptance testing. Privileged Discord role assignment intentionally remains manual.
- JSON mode is only safe in a single process; real PostgreSQL was not exercised. No automated dependency vulnerability scan was possible without installed packages.
- Daily reminders default to the existing Alerts preference; this introduces one grouped overdue message per staff member per UTC day. Bot DMs may fail when users have them disabled.
- Original requested full overhaul is implemented as a substantial compatibility-preserving iteration of the existing product rather than a full rewrite. Further live integration, visual QA and production deployment acceptance remain mandatory.

Docs consulted: https://docs.discord.com/developers/components/using-message-components and https://docs.discord.com/developers/components/reference; message flag, text-display total and component-count constraints.
