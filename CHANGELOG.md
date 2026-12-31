# StaffOS Roadmap & Release Notes

## 2.0.0 — Compatibility-preserving product overhaul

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



## 1.5.0 - Discord usability and Auto Setup

- One /staffos command opens the appropriate owner, manager or staff home.
- /setup shows a readiness checklist; staff roles are the only launch requirement, and optional settings are clearly distinguished.
- /autosetup scans roles and channel destinations, lists matches and missing settings, and applies explicitly approved suggestions without granting manager permissions or creating channels.
- Task, weekly goals and staff applications have purpose-specific entry panels. Eligible staff appear directly in the assignment picker.
- Simple staff home shows assigned work first. Advanced tools, historical records, and all existing management functionality remain available.
- Existing database, settings, dashboard and permissions are preserved.


## 1.4.0 - Dashboard refresh

- Redesigned the web login, navigation, overview, roster and management forms in StaffOS colors.
- Added branded logo and favicon, mobile layout, permission-aware navigation and clearer connection states.
- Added safe diagnostic page for incomplete OAuth settings and a dashboard link before setup.
- Existing stored data and bot commands are preserved.


## 1.3.0 - Hub live services and forums

- Live service status panel refreshes every minute with bot connection, gateway latency, process uptime, storage, optional dashboard listener health, last heartbeat and up-to-24-hour heartbeat availability. Missed samples lower availability; stale status is explicitly unknown. Independent offline notifications require monitoring outside the bot process.
- New developer-only /dev panel lets authorized developers select and move any of the thirteen hub panels to a text channel or forum (status requires text). Tracked panel location persists, and the old bot message becomes a relocation notice rather than deleting user history.
- Native Suggestions, Showcase and Bug Reports forums have posting guidelines, tags, list/gallery layouts and discussion permissions. Existing tracked text channels migrate to a read-only Discussion Archive category. Community server feature is required before applying; no channels are deleted.
- 27 automated tests passed; live Discord forum provisioning and Railway deployment remain unverified.


## 1.2.1 - Branded official hub

- Redesigned six official-hub categories and nineteen text channels using a consistent purple identity, emoji channel labels, and clearer channel topics.
- Thirteen branded guide embeds covering onboarding, installation, quick setup, announcements, updates, support, reports, feedback and FAQs. Actual link buttons navigate to the configured hub channels; the Add StaffOS invite is generated from the bot application ID with limited requested permissions.
- Dedicated add-staffos, quick-start, showcase and private beta-feedback channels; support/feedback slowmode and refreshed role colors.
- Existing 1.2.0 hub upgrades in place using saved IDs: preserve messages and role membership, move announcements into updates, refresh tracked guides, and add only missing resources. Existing unrelated roles and channels remain untouched.
- 25 automated tests passed, including legacy-hub migration, navigation, beta privacy and rerun checks. Live Discord API and rendering remain unverified.


## 1.2.0 - Owner experience + official hub

- Smart Setup previews detected staff roles and relevant channels without granting manager access.
- Staff Control Center provides intent-based actions, live checklist, plain-language help and safe practice mode.
- Starter/full feature presets, named quota examples, recurring assignments with pause/resume and safer public panel republishing.
- Optional Discord OAuth2 web dashboard and scoped server-side management API connected to existing persistent records.
- Developer-only /dev hub-setup registered exclusively in the configured hub; explicit user allowlist, administrator gate, expiring confirmation, five roles, six categories, fifteen channels, starter guides, private overrides and idempotent repair.
- No reset; optional application, dashboard and hub variables are documented.
- 23 automated tests passed, including mock hub provisioning and in-process HTTP/OAuth tests; real Discord API, browser interaction, Railway and production PostgreSQL still require deployment acceptance testing.

## 1.1.0 — Interactive panel overhaul

- Five-step setup wizard with progress, current selections, a launch summary and feature/channel setup.
- Management center with direct category buttons, live counts, scope-aware buttons and filtered inbox.
- Personal staff dashboard with progress bars, task and training counts, quick leave forms and shift tools.
- User-readable paginated lists with record summaries, filters, refresh buttons, status indicators and better navigation.
- Quota editor uses a named metric selector and numeric target modal; advanced bulk editing remains available.
- Management access uses only configured roles and supports owner-only mode. Role trial and manager toggles are one click.
- Task assignment and manual credits use direct selection flows. Saved actions return to an updated relevant panel with confirmation.
- New branded public panel, improved error recovery, and green/amber/red status accents.
- Deduplicated inbox recommendations and excluded misconduct reports against the reviewing user.
- Compatible with the existing 1.0.0 database schema; no new variables.
- 16 automated tests passed (unit tests and mocked Discord interactions). Live Discord/Railway/production PostgreSQL remain unverified in this environment.


## 1.0.0 — Cumulative release

The following milestones describe the implemented feature groups included in this single release. They are not claims that older standalone versions were separately distributed.

| Milestone | Included features |
|---|---|
| 0.1.0 Alpha | Five slash commands, owner setup, role hierarchy, scope checks, modules, permission check, private menus, guild-isolated persistent data |
| 0.2.0 Alpha | Quota metrics, unique action credits, staff profiles, UTC weeks, native tickets, optional voice attendance, voluntary shifts and verified manual credits |
| 0.3.0 Alpha | Public openings/applications, reviewer tools, interviews, scores, decisions, onboarding, trial roles and training lessons |
| 0.4.0 Alpha | Promotion and strike thresholds, evaluations, internal notes, role transitions, offboarding, archived staff and misconduct reports |
| 0.5.0 Alpha | Tasks and verification, reassignment, inactivity requests, owner/manager inbox, staff history |
| 0.6.0 Beta | Immutable weekly snapshots, leave-adjusted quota targets, scheduled reports, configurable alerts and minimum staffing targets, portable configuration |
| 1.0.0 | Integrated menus, error messages, guardrails, logging, deployment files, local tests and documentation |

## Later roadmap

- Expanded browser dashboard analytics and staff self-service.
- Vendor-specific ticket/moderation integrations where APIs allow verified tracking.
- Cross-server organization/team accounts and shared management.
- Expanded analytics, customizable automation rules, and configurable retention tooling.

## Validation

- Unit: UTC dates, numeric/date validation, hierarchy scopes, duplicate credits, quota proration, leave exemption, historical snapshots, trial state, inbox filtering, Discord payload limits and persistent file store.
- Mock integration: setup, manager authorization, quota settings, roster activation, unauthorized strike rejection, task assignment/verification/deduplication, applications/interviews/acceptance, leave approval, training, native ticket claim/resolution and confidential report review.
- Live API, production PostgreSQL and hosting still require deployment testing.
