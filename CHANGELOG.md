# StaffOS Roadmap & Release Notes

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

- Optional browser dashboard.
- Vendor-specific ticket/moderation integrations where APIs allow verified tracking.
- Cross-server organization/team accounts and shared management.
- Expanded analytics, customizable automation rules, and configurable retention tooling.

## Validation

- Unit: UTC dates, numeric/date validation, hierarchy scopes, duplicate credits, quota proration, leave exemption, historical snapshots, trial state, inbox filtering, Discord payload limits and persistent file store.
- Mock integration: setup, manager authorization, quota settings, roster activation, unauthorized strike rejection, task assignment/verification/deduplication, applications/interviews/acceptance, leave approval, training, native ticket claim/resolution and confidential report review.
- Live API, production PostgreSQL and hosting still require deployment testing.
