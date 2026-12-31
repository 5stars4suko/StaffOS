# StaffOS 1.2.0 - Owner experience, web dashboard & official hub

Discord-native staff management for server owners. Built for Star Development / 5stars4suko.

This release includes all StaffOS 1.0.0 and 1.1.0 workflows plus Smart Setup, a guided owner control center, recurring assignments, the optional browser dashboard, and a developer-only official hub builder. Existing configuration and staff records remain compatible. No database reset or new bot token is required; new environment variables are optional.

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

7. Deploy **one replica**. Look for "StaffOS 1.2.0 ready" and the command registration message. A public URL is only needed if enabling the optional web dashboard. Keep the same persistent database when upgrading.
8. Join the server as its **actual Discord owner**, run /setup, and follow the checklist below.

Do not paste your token or database URL into Discord, support screenshots, or a public Git repository. Reset a token if exposed. Use a fresh app for testing rather than an existing application whose slash commands must be preserved; StaffOS replaces that application's global command list (or the configured test guild command list) at startup. If enabled, the official hub receives its own guild-scoped /dev command.

### Local use on Windows

Install Node.js 22 LTS (22.15+). In the extracted folder:

    Copy-Item .env.example .env
    npm install
    npm start

Edit .env before starting. For local single-process testing, leave DATABASE_URL empty and set DATA_FILE to a persistent path if desired. File mode writes ./data/staffos.json by default. For Railway, PostgreSQL is recommended; if using file mode, mount a persistent volume and point DATA_FILE to it. Never run multiple replicas on file mode.

## 5 commands

| Command | Who | Purpose |
|---|---|---|
| /setup | Actual server owner | Setup, roles, permissions, module switches, channels, rules, portable configuration |
| /manage | Owner and configured managers | Staff team, management inbox, workflows, performance reports |
| /staff | Members/staff | Personal profile, tasks, leave, training, strikes, history and support |
| /apply | Members | Browse open positions, submit applications, check status |
| /help | Everyone | Basic navigation and help |

Every workflow is accessible through menus, buttons and forms. Management has direct category buttons, filtered inbox and lists. Staff have direct task, leave, training, shift and history buttons. Record lists show visible summaries and page controls. Saving an action refreshes the relevant panel instead of opening a separate confirmation page. Staff and management views are ephemeral (private to the interaction user). The public panel is intentionally visible in the selected server channel.

## Guided setup and Smart Setup (improved in 1.2.0)

Run /setup → **Start guided setup**. The five screens are Staff roles → Management roles → Features → Channels → Review & launch. Each screen saves changes immediately. You can leave and resume without losing settings. Existing servers can open **Guided setup** from Server settings. Optional channel destinations can be skipped.

In Role settings, choose **Set weekly quotas**, select a named metric, then enter its target. 0 removes the quota. No metric syntax is necessary; Advanced bulk edit remains optional. Management and trial status can be toggled from the role detail panel.

## Your first 10 minutes — setup checklist

- /setup → **Add staff roles**: select existing Discord roles (up to 25).
- **Choose managers**: explicitly select supervising roles from the configured roles. Selecting a new list replaces the prior manager selection, and Use owner only clears manager access. Individual roles can also be toggled.
- **Role settings**: set rank (higher is senior), department, manager access, trial status and role responsibilities. Example: Helper rank 10, Moderator rank 20, Admin rank 30 with manager enabled, Head Admin rank 40; department General or Moderation. Department "*" can supervise lower-ranked roles across departments.
- Role settings → **Set weekly quotas**: select a named metric, enter its weekly target, and save. Zero removes the target. Optional advanced bulk edit accepts the old metric=number format.
- Role settings → **Staffing target**: optional minimum number of active staff in that role. Daily management alerts highlight unfilled targets.
- **Modules**: turn off what your server does not use. Voice tracking is off by default.
- **Channels**: choose a private management text channel for aggregate reports, category for native tickets, and a text channel for a public application/support panel. You can skip these if not needed.
- **Rules & handbook**: customize promotion weeks, strike limit, trial days, UTC report time, onboarding and interview questions.
- **Permission check**: correct missing permissions for enabled features.
- **Finish setup**: sync your Discord roster. If it fails, enable Server Members Intent and use /manage → Staff team → Sync roster.
- **Post public panel** after activation if you configured a public channel.
- Create your first opening via /manage → Applications & interviews → Manage openings → Create opening.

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
