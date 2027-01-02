# StaffOS 2.2.0

Verified developer settings access while a current server member; audit logging, no private record access unless normally authorized, and optional accompanying website 1.1.0. Existing database and environment remain compatible. 56 automated tests passed. Live Discord and Railway testing remains pending.

--- Previous release notes ---

# StaffOS 2.1.0

New: persistent per-channel sticky messages, safe reposting, and reviewed Discord hierarchy rank synchronization. Existing bot and separate website remain compatible.

All 50 automated tests and syntax checks passed. The real Discord gateway and Railway deployment were not tested with live credentials. Run the deployment checklist in a test server before production use.

Upgrade the existing bot service only. No new database or environment variables.

--- 2.0.0 release notes retained below ---

# StaffOS 2.0.0 — product overhaul

Release candidate for existing StaffOS deployments. Use a staging Discord guild before upgrading a production community.

## What changed

- **Discord UI:** Modern Components V2 containers, text displays, separators and section accessories on private panels and public recruitment/support panels. Electric purple branding, fewer decorative emoji, streamlined settings selector, and actionable Home metrics. Legacy embeds remain for large records, public hub guides and compatibility. Component IDs and command names remain intact.
- **Auto Setup:** Refreshes roles and channels, examines role hierarchy/name patterns, cached memberships and private/public visibility, displays cached member coverage and management candidates. It does not create roles, grant manager access or change Discord permissions. The reviewed scan is bound to a fingerprint; stale/forged or changed suggestions fail closed. Valid destinations and existing role settings are preserved.
- **Control Center:** One /staffos entry point; active staff, pending requests, applications, overdue tasks and staff reviews scoped to authorized managers. Existing advanced features remain accessible. Owner-only settings and actual configuration status are clearer.
- **Staff profiles:** Responsibilities, completed work, approved inactivity, training completion, quotas and promotion progress. Private notes, evaluations and discipline remain limited to authorized managers. Personal staff view and existing history are retained.
- **Task workflows:** Eligible staff-only reassignment; durable assignment, submission, review, revision and reassignment history. Reassigning does not discard prior evidence; only managers can inspect that history. Open overdue tasks trigger at most one grouped reminder per active staff member per UTC day when alerts are on. A failed DM is recorded as not delivered, not successful. Existing recurring task behavior, completion verification and quota deduplication remain.
- **Recruitment:** Existing custom openings, questions, interviews, evaluation and accept/deny workflows are preserved. Accepted applicant onboarding can recognize an already manually assigned configured role instead of treating that as a failed auto-assignment. Elevated roles remain manual-only.
- **Web dashboard:** Actual provided logo, black/white/electric-purple styling, simpler Home/navigation labels, real management inbox breakdown, clearer readiness and scan review, task history, selected-server persistence, and background refresh when not editing. Same database, permissions and data as Discord. Existing OAuth PKCE, state, secure cookies, CSRF and server isolation retained. Request references deduplicate browser retry submissions within one active session; conflicting references are refused.
- **Developer:** Existing official hub creation, panel relocation and heartbeat status preserved. /dev diagnostics provides allowlisted, hub-only readiness/storage information and recent sanitized error references. Hub guide instructions point at /staffos.
- **Security/reliability:** Early acknowledgment for modal submissions and selected non-modal actions; bounded in-process duplicate interaction detection; safer own-property record lookup; validation of public/report channel visibility and quota module status; private report delivery fails closed when privacy cannot be verified; serialized publishing avoids repeat public panels; additive database hydration; invalid recurring intervals pause instead of blocking maintenance; /ready endpoint.
- **Compatibility:** Existing command names, environment variables, JSON/PostgreSQL storage, and role assignments preserved. The optional STAFFOS_COMPONENTS_V2 variable defaults on; set false for new legacy-rendered responses if a deployment encounters a client/API compatibility issue. Existing V2 messages cannot be converted back to embeds.

## What's verified

37 automated tests passed plus syntax checks, including mocked Discord interactions, hub provisioning, permissions, fresh setup, stale scan rejection, V2 message limits, public panel in-place updates, retained task evidence, recurring and overdue behavior, quota calculations, JSON transaction persistence, and mocked Discord OAuth/HTTP security and retry handling. See TEST-RESULTS.md for the precise boundary.

## Stage before production

The local sandbox blocked npm registry connectivity. Real Discord.js package install, Discord REST/Gateway/component rendering, real OAuth, real PostgreSQL, Railway deployment and browser visual QA were not available. No live bot was logged in or deployed. This package is intended for deployment; production acceptance is not yet established. Complete DEPLOYMENT-CHECKLIST.md in a staging guild.

## Upgrade

Keep the same DATABASE_URL or DATA_FILE, Discord token, guild IDs, and OAuth variables. Back up data first, replace the source files in the deployment repository, and deploy one replica. There is no destructive schema migration. Follow MIGRATION.md for the rollback and backup procedure.
