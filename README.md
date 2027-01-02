# StaffOS 2.2.0 — Staff management workspace

Discord-native staff management for server owners. Built for Star Development / 5stars4suko.

This release adds verified, allowlisted developer configuration access while retaining persistent sticky messages and Discord hierarchy-based rank synchronization. The 2.0.0 control center, workflows, existing website API and stored data remain compatible. See RELEASE-NOTES.md, MIGRATION.md, TEST-RESULTS.md and DEPLOYMENT-CHECKLIST.md. Live Discord/Railway acceptance is required before production. No new token or destructive database migration is required.

## Start here — Railway (recommended)

1. In the [Discord Developer Portal](https://discord.com/developers/applications), create an application and bot. Keep the bot token private.
2. Under **Bot → Privileged Gateway Intents**, enable **Server Members Intent**. StaffOS does not require Message Content or Presence intents. If Discord denies the privileged intent, approve it through Discord before deploying.
3. In the application installation/OAuth2 settings, install the bot to a test server with the bot and applications.commands scopes. Grant **View Channels**, **Send Messages**, **Embed Links**, **Read Message History**, **View Audit Log** (moderation credits), **Manage Channels** (native tickets), and **Manage Roles** (only if you want StaffOS to assign/remove safe staff roles or manage ticket overrides). Do not grant Administrator. Move the bot's role above roles it should manage, but below ownership roles.
4. Extract this archive. Put the contents of the StaffOS folder into a new private Git repository (package.json and Dockerfile should be at the repository root). Do not commit .env or tokens.
5. Create a Railway project and deploy this repository as a service. Railway can build the included Dockerfile. Add a PostgreSQL service in the same project.
6. In the StaffOS service Variables panel, configure:

| Variable | Value |
|---|---|
| DISCORD_TOKEN | Bot token from Developer Portal |
| DATABASE_URL | Reference the PostgreSQL service's DATABASE_URL (Railway variable reference) |
| DISCORD_GUILD_ID | Optional test server ID: registers commands immediately in that server. Remove for global commands. |
| DATABASE_SSL | Optional, true only if required by database provider; default false |

7. Deploy **one replica**. Look for "StaffOS 2.2.0 ready" and the command registration message. A public URL is only needed if enabling the optional web dashboard. Keep the same persistent database when upgrading.
8. Join the server as its **actual Discord owner**, run /setup, and follow the checklist below.

Do not paste your token or database URL into Discord, support screenshots, or a public Git repository. Reset a token if exposed. Use a fresh app for testing rather than an existing application whose slash commands must be preserved; StaffOS replaces that application's global command list (or the configured test guild command list) at startup. If enabled, the official hub receives its own guild-scoped /dev command.

### Local use on Windows

Install Node.js 22 LTS (22.15+). In the extracted folder:

    Copy-Item .env.example .env
    npm install
    npm start

Edit .env before starting. For local single-process testing, leave DATABASE_URL empty and set DATA_FILE to a persistent path if desired. File mode writes ./data/staffos.json by default. For Railway, PostgreSQL is recommended; if using file mode, mount a persistent volume and point DATA_FILE to it. Never run multiple replicas on file mode.

## 8 commands

| Command | Who | Purpose |
|---|---|---|
| /setup | Server owner or verified allowlisted developer | Setup, roles, permissions, module switches, channels, rules, portable configuration |
| /manage | Owner and configured managers | Staff team, management inbox, workflows, performance reports |
| /staff | Members/staff | Personal profile, tasks, leave, training, strikes, history and support |
| /apply | Members | Browse open positions, submit applications, check status |
| /help | Everyone | Basic navigation and help |
| /staffos | Everyone | Open the right home panel for your access |
| /autosetup | Server owner or verified allowlisted developer | Scan real roles, Discord hierarchy and channels; review missing settings and rank changes |
| /sticky | Server owner or verified allowlisted developer | Set, remove or list sticky messages in chosen text or announcement channels |

Every workflow is accessible through menus, buttons and forms. Management has direct category buttons, filtered inbox and lists. Staff have direct task, leave, training, shift and history buttons. Record lists show visible summaries and page controls. Saving an action refreshes the relevant panel instead of opening a separate confirmation page. Staff and management views are ephemeral (private to the interaction user). The public panel is intentionally visible in the selected server channel.

## Developer access to server settings

Set STAFFOS_DEVELOPER_IDS in the bot Railway service to your Discord **user ID** (or a comma-separated list of trusted developer user IDs). If already configured for the official hub, keep the existing value. The configuration override works independently of STAFFOS_HUB_GUILD_ID.

An allowlisted developer who is a current member of a server where StaffOS is installed can open /setup, /staffos, /autosetup and /sticky without being that server's owner. They can configure staff roles/ranks, management access, quotas, enabled features, channels, rules, openings, public panels, roster sync and sticky messages. Each successful delegated mutation is recorded under the developer's real user ID in the owner's audit history. Membership is fetched directly from the guild before delegated writes. Leaving the guild or losing allowlist authorization removes the override; an unavailable membership lookup fails closed.

The override does **not** make the developer a Discord administrator or grant global access to staff profiles, private reports, applications, tickets, archived staff, tasks or the ownership audit. Ordinary management access remains based on the user's actual configured staff roles. However, configuration includes choosing manager roles, so only set the allowlist for highly trusted developers. The official /dev command remains hub-only and has its separate administrator gate.

For the separate website, deploy StaffOS-Website 1.1.0 to your existing website service. The API now includes verified developer access separately from actual ownership. The updated UI shows delegated settings and recruitment openings without displaying private records to configuration-only developers. A Discord OAuth login is still required, and newly joined servers may require signing out and back in. Existing website 1.0.0 works normally for owners and managers, but does not show the new delegated settings UI.

## Sticky messages

Run /sticky set and choose a text or announcement channel and enter a message (Markdown, up to 2000 characters). The bot posts it immediately. When a human posts in that channel, StaffOS moves the sticky to the bottom by publishing the replacement and deleting only the previous bot-authored sticky. Bursts are coalesced with a 15-second minimum repost interval. It ignores bot, webhook and system messages and suppresses mentions.

- /sticky set channel:#rules message:Read the rules before posting — creates or replaces the sticky in that channel.
- /sticky status — lists configured channels and any pending cleanup.
- /sticky remove channel:#rules — disables the sticky and removes the last bot message when possible.

One sticky per channel, up to 25 per server. Settings and message IDs are stored in the existing database. The bot requires View Channel, Send Messages and Read Message History in the selected channel, but does not require Manage Messages merely to delete its own message. GuildMessages is a non-privileged gateway intent; Message Content is not required. Stickies are not reposted while the bot is offline; after restart they resume on new human activity. Do not run multiple active bot replicas.

## Discord hierarchy ranks

Run /autosetup. StaffOS uses the real Discord role hierarchy: the higher a role is in Server Settings > Roles, the greater its rank number. New proposed ranks are visible in the scan. Existing tracked roles, including custom-named roles, have their old and proposed rank listed. Select **Apply & sync ranks** to explicitly adopt the reviewed ranks. **Apply reviewed matches** still keeps existing ranks. This can change which staff a configured manager can supervise, but it does not grant management flags, change departments, roles, permissions, goals, or responsibilities. StaffOS never moves or assigns a Discord role during Auto Setup. If you reorder roles, rerun Auto Setup. Manually adding staff roles also uses the real hierarchy.

## Existing 2.0 website and data

Deploy this ZIP to your **existing bot service**, not the separate website service. Keep the current Railway database and all existing environment variables including DASHBOARD_URL, Discord OAuth settings, and website's BOT_BACKEND_URL. No schema migration or new variable is required. The website API is backward compatible. To use the new delegated settings UI and hierarchy sync on the separately deployed website, upgrade that service to StaffOS-Website 1.1.0.

## Guided setup and Smart Setup (improved in 1.2.0)

Run /setup → **Start guided setup**. The five screens are Staff roles → Management roles → Features → Channels → Review & launch. Each screen saves changes immediately. You can leave and resume without losing settings. Existing servers can open **Guided setup** from Server settings. Optional channel destinations can be skipped.

In Role settings, choose **Set weekly quotas**, select a named metric, then enter its target. 0 removes the quota. No metric syntax is necessary; Advanced bulk edit remains optional. Management and trial status can be toggled from the role detail panel.

## Your first 10 minutes — setup checklist

- /setup → **Add staff roles**: select existing Discord roles (up to 25).
- **Choose managers**: explicitly select supervising roles from the configured roles. Selecting a new list replaces the prior manager selection, and Use owner only clears manager access. Individual roles can also be toggled.
- **Role settings**: Auto Setup derives ranks from Discord; review and synchronize them as needed. Configure department, manager access, trial status and role responsibilities. Department "*" can supervise lower-ranked roles across departments.
- Role settings → **Set weekly quotas**: select a named metric, enter its weekly target, and save. Zero removes the target. Optional advanced bulk edit accepts the old metric=number format.
- Role settings → **Staffing target**: optional minimum number of active staff in that role. Daily management alerts highlight unfilled targets.
- **Modules**: turn off what your server does not use. Voice tracking is off by default.
- **Channels**: choose a private management text channel for aggregate reports, category for native tickets, and a text channel for a public application/support panel. You can skip these if not needed.
- **Rules & handbook**: customize promotion weeks, strike limit, trial days, UTC report time, onboarding and interview questions.
- **Permission check**: correct missing permissions for enabled features.
- **Finish setup**: sync your Discord roster. If it fails, enable Server Members Intent and use /staffos → Manage staff → Sync roster.
- **Post public panel** after activation if you configured a public channel.
- Create your first opening via /staffos → Staff applications → Create a position.

## How each system works

### Hierarchy and ownership

Only the actual guild owner can change settings or see the global audit history. Managers use explicit StaffOS configuration; a Discord Administrator permission alone does not bypass StaffOS. Managers oversee strictly lower ranks in their department (or lower ranks across departments for "*"). Nobody can review themselves. A staff member with several configured roles uses the highest StaffOS rank. Live Discord roles, bot role position and relevant permissions are checked during role transitions. Role assignment to roles with elevated Discord permissions is intentionally blocked; a human authorized in Discord must assign those roles manually. Offboarding removes configured staff roles (not unrelated roles), archives the staff record and preserves prior evidence. Managers can reassign open tasks.

### Automatic quotas

Weeks run from Monday 00:00 UTC through Sunday. Credits are tied to unique recorded events, not raw message volume. Approved leave reduces targets proportionally (rounded up); full-week leave is exempt. New staff targets are also adjusted for their initial join date. A weekly snapshot records the results and is retained; subsequent credits do not rewrite historical scores. Full-week approved leave pauses rather than breaks a promotion streak.

| Key | Metric / credit method |
|---|---|
| tickets | One verified native ticket resolution to its claiming staff member |
| moderation | Supported Discord audit log action (human kick, ban/unban, timeout) while the bot is online |
| applications | Final accepted/denied decision by an eligible staff reviewer |
| interviews | First scored applicant interview |
| tasks | Verified completed assigned task |
| days | Unique UTC days with tracked substantive activity |
| manual | Manually verified credits with an evidence note |
| voice | Opt-in voice attendance minutes sampled periodically, not content |
| shift | Voluntary clocked minutes, capped at 12 hours per shift |

Example quotas for a Moderator:

    tickets=10
    moderation=5
    days=4

Manual credits are intended for externally verified actions, including activities handled by unsupported moderation or ticket bots. Voice and shifts measure time, not quality or real work, and do not count toward active days. Clock-out credits are allocated to its current week; in-progress shifts are not credited. Voice attendance is approximate and only sampled while online.

### Recruitment and onboarding

Create position-specific openings with 1–5 questions (45 characters per question for Discord modal labels). Applicants submit answers privately. Reviewers can schedule an interview using a date/time and timezone, record a score (0–10), accept/deny with a reason, and send Discord DMs. If DMs are closed, staff can still review the stored decision. After acceptance, an authorized manager explicitly confirms role assignment; elevated roles must be assigned manually. Staff automatically gain a trial record if the selected role is configured as a trial role. The handbook, responsibilities and assigned lessons are available with /staff. Trial outcomes are pass/fail/extend and require a human review.

### Tasks, inactivity, evaluations, discipline

Managers assign tasks with due dates. Staff submit evidence; managers verify, return, cancel or reassign them. Credits occur only after verification. Staff request inactivity with first/last dates and a reason. Management approves or denies; approved dates reduce targets. Staff can see their own strike/evaluation history. Authorized management can add notes, issue/revoke strikes, and record scored evaluations. Confidential misconduct reports exclude the reporter and accused person from reviewing the same report; authorized management records resolutions. The owner sees records within the global scope but cannot review their own report or a report against themselves.

### Native tickets

Select a category in setup. Open tickets from the public panel or staff profile. StaffOS creates a text channel with explicit permission overwrites: requester, configured staff roles, and bot. Discord Administrators can inherently bypass channel overwrites. A staff member claims a ticket and resolves it with a written reason; the claimant receives one credit. The channel is retained, and the requester is made read-only on resolution where permission allows. Delete or archive closed channels manually. Only one open ticket per requester.

### Training academy

Managers create lessons for an in-scope role with a knowledge-check question and one or multiple accepted short answers separated by |. Staff read the lesson and submit an answer; passing is recorded. Incorrect attempts may be retried after one minute. This is a lightweight text knowledge-check system, not a general LMS or AI grader.

### Owner inbox and reports

Management inbox surfaces pending applications, leave requests, misconduct reports, submitted tasks, trial reviews, promotion recommendations and strike-threshold reviews in the user's permitted scope. The owner sets promotion streak and strike thresholds; recommendations never automatically promote, demote or punish. Periodic reports surface aggregate quota results and daily attention counts, including overdue tasks, unclaimed tickets, aging applications, trials and configured staffing targets. Detailed records remain behind /manage.

Monday UTC snapshots are created for the latest completed week after the configured hour, with catch-up for the latest completed week if the bot was briefly offline. Older missing weeks are not fabricated. The owner can manually snapshot the previous week. Reports only post to a text channel that denies @everyone View Channel. Review all other channel permissions yourself. Reports contain aggregate counts rather than sensitive member identities.

### Settings portability

Rules & handbook → Export configuration provides a JSON file containing portable rules, module switches and defaults (handbook/interview text included if it fits Discord's import field). Import into another server by pasting the JSON in the modal. Role IDs, channel IDs, individual staff data and server records are intentionally excluded; configure local roles and channels separately.

## Storage, security and operations

- PostgreSQL: StaffOS initializes staffos_guilds automatically. Transactions lock per-guild state before writes; records are JSONB with guild-keyed isolation. File mode serializes mutations and atomically replaces the JSON file.
- Deploy a single bot replica. The scheduler and voice sampling are designed for a single active worker. Database state is persistent, but Discord actions and messages are external side effects; occasional network/crash edge cases may need human reconciliation.
- The database includes private applications, notes, evidence, discipline, and activity. Limit database access, publish a privacy notice for your community, and set a reasonable retention policy. Audit history is capped at 5,000 entries per server; deduplication keys are pruned after 120 days. Other records persist until the owner maintains/deletes them through database administration. No message content or voice audio is monitored.
- Review backups regularly. Use provider backups or pg_dump for PostgreSQL; safely stop the bot before copying file-mode data. Never share a production backup publicly.
- Discord's permission model and role hierarchy remain authoritative.

## Known limitations and test status

- Source code has passed local syntax checks and automated unit tests, including a mocked Discord interaction workflow. The live Discord API, npm dependency installation, PostgreSQL service and Railway deployment were not run in the authoring environment (network access and credentials were unavailable). Deploy to a test guild first.
- This is a Discord-native release; the website/dashboard, cross-server management and external third-party bot integrations are later enhancements. The bot can serve independent guilds with isolated state, but does not share staff records across them.
- Moderation credits rely on supported native audit log entries. StaffOS cannot reliably attribute moderator actions performed by unrelated bots. It never reads their private data.
- Reports use stored roster/role history and current configured quota targets at capture time. Changing quota definitions mid-week affects the snapshot; schedule changes at week boundaries. Missing weeks while offline are not invented.
- StaffOS's automation rules are configurable presets (promotion, strikes, trial, leave and alerts), not arbitrary user-executable scripting.
- Public Discord permissions, bot installation, API behavior and token errors must be verified in your own Discord test server.

## Upgrading from 1.0.0

1. Back up your database or persistent file.
2. Extract this release into the existing StaffOS Git repository (replace the source and package files; preserve deployment secrets and database).
3. Redeploy the current Railway service. Keep DISCORD_TOKEN, DATABASE_URL and any existing variables unchanged.
4. Run /manage, /staff or /setup to see the redesigned panels. The old public application/support panel can still respond, but repost it via Settings → Channels → Post public panel if you want the new appearance.
5. Verify the test-server checklist before using new panels in production.

## Local validation

    npm test
    npm run check

Tests use a fake Discord transport; they do not contact Discord, use real credentials or modify a real server.

## Official hub designer

The official hub is separate from customer-server setup. To enable the developer command, configure these Railway or local environment variables:

| Variable | Value |
|---|---|
| STAFFOS_HUB_GUILD_ID | The official StaffOS Discord server ID |
| STAFFOS_DEVELOPER_IDS | Comma-separated trusted Discord **user IDs**, not role IDs |

Restart the bot. The developer must be the server owner or have Discord Administrator permission **and** be on the allowlist. The bot needs Manage Roles, Manage Channels, View Channel, Send Messages, Read Message History, Embed Links, Manage Messages, Use Application Commands, Manage Threads, Create Public Threads, Create Private Threads and Send Messages in Threads. Enable Community in the hub server before setup so Discord allows native forums.

Run **/dev hub-setup**, review the preview, then choose **Apply hub design**. There are six categories, nineteen active channels (sixteen text channels and three forums), five color-coordinated staff/tester roles, and thirteen guide panels. The actual Discord bot application ID is used to build the Add StaffOS button; its requested permissions do not include Administrator.

| Category | Content |
|---|---|
| ✦ START HERE | Welcome, rules, add StaffOS, quick start |
| ✦ STAFFOS UPDATES | Announcements, changelog, service status |
| ✦ COMMUNITY | General, suggestions forum, showcase gallery forum, private beta feedback |
| ✦ SUPPORT CENTER | Get help, bug reports forum, FAQ |
| ✦ STAFF HQ | Staff chat, support queue, moderation log |
| ✦ DEVELOPMENT | Dev chat, release testing |

Beta feedback is private to manually assigned Beta Testers and hub staff. Staff HQ is staff-only, and Development is developer-only (Discord owner/Administrator bypasses channel restrictions by design). Documentation and updates are read-only for regular members. Public support and feedback channels use short slowmode. Staff roles are not assigned automatically and do not receive server-wide elevated permission grants.

**Upgrading from 1.2.0:** retain your persistent database and environment variables. Re-run the same developer command. The saved channel, category, role, and guide message IDs are reused where still available; existing messages and role memberships are preserved. Four channels are added to a complete 1.2.0 hub. Announcements move into StaffOS Updates; tracked channel names, topics, slowmode, permission overwrites and role colors are refreshed, and existing guide embeds are edited in place. Unrelated roles/channels are not deleted or taken over. The tool refuses same-name untracked resources, including legacy category names. It does not forcibly reorder categories relative to unrelated channels.

The hub provides public support guidance, live service heartbeats and private staff areas. Private support tickets and automatic moderation logging are not configured by the hub designer. Run normal /setup separately if you want staff management and native tickets for the hub.

## Smart Setup and recurring assignments (1.2.x)

Use /setup -> Auto Setup to review automatically detected staff roles and matching channels. Suggestions only fill missing configuration; no automatic manager permissions are granted. Use /setup -> Launch checklist for the live checklist, and Learn StaffOS for guides and practice mode.

Assign work from /manage, then select one time, daily, weekly or every two weeks. Staff submit work for verification. Recurring schedules can be paused/resumed; missed periods are not backfilled, and the schedule pauses if the original manager loses scope or the staff member becomes inactive.

## Optional web dashboard (1.2.x)

The bot and browser share the same persistent database and authorization scopes. Configure:

| Variable | Value |
|---|---|
| DASHBOARD_URL | HTTPS public origin of the StaffOS service |
| DISCORD_CLIENT_ID | Discord application ID |
| DISCORD_CLIENT_SECRET | Discord OAuth2 client secret (keep private) |
| PORT | Railway supplied port, or 8080 for local use |

Generate a Railway public domain for the service, configure the exact DASHBOARD_URL plus /auth/callback as a Discord OAuth2 redirect, and restart. Use Open web dashboard in /manage. Local HTTP is allowed only for localhost testing. Discord membership and manager scope are checked on each request; sessions expire/re-login after restart. Keep a single bot replica. Real public deployment, Discord OAuth2, and rendering need deployment testing.


## 1.3.0 live status, forum migration and panel manager

### Upgrade

Keep your current database and Railway variables. Enable **Community** in Discord Server Settings for the official hub; Discord requires this feature for native forum channels. Grant the bot Manage Threads and its existing channel/role/message/thread permissions, then redeploy and run /dev hub-setup. Review the preview and select Apply hub design.

The designer creates Suggestions and Bug Reports as list-view forums and Showcase as a gallery-view forum. Forum guidelines and tags give members a structure for posts. On upgrade, the three prior text channels are retained in a read-only Discussion Archive category, preserving discussions and message IDs. Existing user-created forum tags are left alone on subsequent repairs. The new forum channels have new IDs; tracked links and generated guides are refreshed.

### Move panels

Run /dev panel, select one of the thirteen hub panels, choose its destination, and confirm. The bot creates or updates the panel in the selected channel and saves that location. The prior bot message becomes a relocation notice when possible; human messages and forum replies are never deleted. Forum destinations get a guide post; the live service status panel must be in a regular text channel. Beta feedback must stay private. Destination permissions are not changed by /dev panel, and subsequent /dev hub-setup runs honor saved destinations.

### Live uptime monitor

The status panel updates once per minute without posting repeated notifications. It tracks Discord gateway readiness and latency, current process uptime, database responsiveness, optional dashboard listener state, and the most recent check. Heartbeat availability measures successful minute slots across up to the latest 24 hours (or since monitoring began if newer); missed slots lower the displayed percentage but are not proof of actual service downtime. History is persisted in the existing database and capped at one day.

If the bot process stops or cannot reach Discord for more than three minutes, the timestamp becomes stale and service availability is unknown. The same process cannot edit a Discord message while it is fully down. Actual offline alerts require a separately hosted monitor; the included bot is not an independent monitor. Dashboard listener health is a local check, not an external reachability check. Real Discord permissions, forum operations, and Railway deployment must be verified after deployment.


## 1.4.0 - StaffOS web dashboard redesign

- StaffOS purple-and-black branding, with a vector version of the supplied interlocking white and purple logo. An original image can be dropped into src/web/brand-logo.webp to override the vector without code changes.
- Redesigned Discord login, responsive workspace, grouped navigation, live server selector, sync indicators, actionable inbox, summary metrics, quick actions, staff avatars, status labels, search results and management dialogs.
- Existing dashboard data, management roles and actions are preserved. Server changes discard stale responses. No sample data is included in the release.
- If PORT is set but Discord OAuth settings are incomplete, the web server shows a setup diagnostic instead of enabling an insecure login. The /manage welcome panel now includes the dashboard link when configured.

## Developer diagnostics

Use /dev diagnostics only in the configured official hub with a trusted developer user ID and Administrator (or actual hub owner). It reports gateway, storage, dashboard and recent sanitized references. The public /health endpoint remains a liveness probe; /ready reflects the Discord gateway readiness.
