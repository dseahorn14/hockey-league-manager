# Hockey League Manager

A responsive web application for a recreational hockey league. League members can view their dashboards, profiles, schedules, standings, and statistics using the existing Supabase PostgreSQL database.

## Stack

React, Vite, JavaScript, React Router with hash-based routes, Lucide React, Supabase JavaScript, Vitest, and GitHub Actions.

## Local development

Use Node.js 24 and npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Set these values in the Git-ignored `.env.local` file before signing in.

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | The existing Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | The project's publishable key or legacy anon key |

Vite includes these public settings in the browser bundle. Use a publishable key exclusively. On a restricted cloud network, allow HTTPS to the configured Supabase project hostname. No local database or schema setup is required.

## Authentication and roles

Sign in with an existing Supabase account using email and password. The commissioner controls the account mappings, and an authenticated account without league access sees an authorization screen with a logout option.

The app reads the signed-in user's `user_account` mapping. Commissioner privileges derive from that mapping. Active team and captain assignments and approved free agent registrations come from the current season. A captain is also a rostered player, and a commissioner can have player roles. Linked players without either assignment can still view general pages and their profile.

## Features

- Persistent authentication, protected routes, and role-aware navigation.
- Responsive desktop sidebar and mobile drawer, with persisted light and dark themes.
- Rostered player and captain dashboard with the next game, opponent, rink, personal attendance, and standing when available.
- Free agent dashboard with position-matched openings and confirmed personal assignments, with up to five records per preview.
- Commissioner dashboard with active teams, upcoming games, pending requests and registrations, and the next five league games.
- Profile with current free agent registration status.
- Season schedule with team, rink, game-type, and status filters, final scores, and authorized player box scores.
- Official regular-season standings with season summaries and team highlights.
- Searchable, sortable, paginated skater and goalie statistics by season or career, and season team statistics that include postseason games.
- Denver time for game display and season selection. When no season is active, the latest season remains available for browsing.

## Phase 2.1

Historical Schedule, Standings, and team highlighting match team-season IDs from separate team and roster reads. This avoids the Supabase relationship ambiguity caused by both the ordinary membership foreign key and the composite captain membership foreign key connecting the same tables.

Schedule opens to upcoming games for the current season and completed games for past seasons. Filtered counts show how many of the visible season games are displayed. Completed games show separate skater and goalie box scores, with goalie offense included once in team totals. Standings display signed goal differentials. Individual-season player reports show visible active teams, former rosters when applicable, or approved free agent status. Career reports span multiple seasons. Team statistics explain their abbreviations and rank by the selected sort order. Duplicate substitute previews display individual request numbers.

## Phase 3 player operations

- Schedule starts with the season’s usual status filter and shows dates oldest first. Use **Date order** to reverse the list.
- My Team shows the active roster, captain, regular-season standing, and team games. Available historical memberships can be browsed by season.
- Use **Manage attendance** on Home or **Details & attendance** on My Team and Schedule to change your own response before a current team game starts. Active roster summaries distinguish **In**, **Out**, and **No Response**, and show confirmed substitutes visible to your account. The database manages requests triggered by attendance.
- Substitute Hub shows available openings, your confirmed assignments, and your team’s visible requests. Opening filters include position, Mountain Time date, requesting team, and rink. Claim and cancellation require confirmation. Opening cards show free agent priority based on the recorded approval time.
- Unrostered linked players can apply for the active season from Substitute Hub. Review your application there, on My Profile, or on Home when applicable. A rejected application remains closed.

### Manual verification

Use provisioned test accounts and league-approved test fixtures. The automated tests mock Supabase and perform zero live writes.

1. As a rostered player, browse a historical team season, then return to the current season. Check roster counts, captain and player labels, and the standings. Confirm that completed and historical games have no attendance controls.
2. On an authorized upcoming test game, change your own response. Verify that Home, Schedule, and My Team show the updated response and that the roster summary distinguishes No Response. For an Out test more than 24 hours before start, verify the resulting request status. Use an authorized game within 24 hours to check the different confirmation message.
3. As an approved free agent, check position filtering and the priority deadline. With a test opening that is approved and eligible, claim it, confirm it moves to **My confirmed assignments**, and check cancellation messaging against the 24-hour cutoff.
4. As an unrostered linked player with an eligible season and no application, submit once and verify Pending status across Substitute Hub, My Profile, and Home. Verify a rejected application offers no reapplication.
5. Check that the captain can see team request statuses, the commissioner still sees the existing dashboard, and an unlinked account cannot open player routes.

## Phase 3.1 player experience

My Team uses a scorecard and responsive roster grid that separate skaters from goalies. Collapsed game cards show the full date and start time in Mountain Time. The five most recent current-season results and all visible historical results display oldest first. Historical team views stay read-only.

Attendance separates confirmed In, expected roster attendance, and confirmed substitutes. The Substitute Hub places registration above requests for eligible players, labels the requesting team and opponent separately, and puts upcoming assignments and team requests ahead of collapsible history. Names and requesting teams are shown when visible under existing permissions.

### Manual checks for Phase 3.1

1. Open My Team with a rostered test account at desktop and phone widths in both themes. Check roster counts and captain/player labels, date visibility before expanding, and chronological order. Select a historical season and check that all completed games remain available and the upcoming section disappears.
2. Open attendance on an authorized upcoming game. Check the saved response, the separate counts for confirmed and expected attendance, the player labels, and any visible replacement names.
3. In Substitute Hub, check the priority label before and after the exclusive window with existing requests. Expand both history lists and confirm cancellation is offered only on your upcoming assignments. Confirm that registration is visible near the top for eligible or pending applicants and compact for approved players. Use the existing pending application for a read-only status check.

## Phase 3.2 player experience

My Team uses single-row roster cards with inline captain and player markers. Game cards show the date, Mountain Time, and rink on separate lines. Current-season teams with no postseason game record show an awaiting-matchup card at the end of Upcoming team games. Final regular-season standings determine the matchup. Historical teams never show the card.

Substitute cards use the requesting team's color when visible and list the opponent below the heading. Confirmed assignments on the earliest upcoming Mountain Time date appear together under Next game day. Later assignments use compact cards, and past assignments appear in a collapsed list with a count. Confirmed and Completed are display labels for personal assignments.

### Manual checks for Phase 3.2

1. At desktop and phone widths in both themes, confirm roster cards stay compact when the captain is also the signed-in player. Check that collapsed My Team, Schedule, and Substitute Hub cards keep the time and time-zone abbreviation on the same line.
2. On a current-season team awaiting its postseason matchup, confirm the placeholder appears last and offers no controls. Compare with a team that already has a postseason game and browse a historical season to confirm the card is absent.
3. In Substitute Hub, check that assignments on the next Mountain Time day are shown together in time order. Confirm later assignments are separate, the past list starts collapsed with the correct count, and cancellation remains available only for eligible upcoming assignments.

## Phase 4.1 Captain Dashboard

The Captain Dashboard is available to active current-season captains. It prioritizes pending substitute approvals, then offers expandable upcoming attendance, Open and Filled request groups, and collapsed history. Attendance is read-only on this dashboard. Expected attendance combines In with No Response. Unfilled spots are calculated separately against 15 skater spots and one goalie spot after counting expected roster attendance and confirmed substitutes.

Approval uses `authorize_substitute_request(p_request_id)`. The existing database policy and RPC determine authorization and start the 12-hour free-agent priority period. After approval the dashboard reloads and shows the status returned by Supabase.

Game management lists completed games with scores and flags games with missing scores once completed or once their scheduled one-hour slot has elapsed. Score and player-stat entry are planned for Phase 4.3.

### Manual checks for Phase 4.1

1. Open the dashboard as a current captain in both themes at desktop and phone widths. Check next-game emphasis, attendance counts and position labels, and any visible substitute replacement names.
2. With an authorized test request, open and dismiss the approval confirmation first. If the test request may be changed, confirm approval and verify that it leaves Pending, appears under Open, and shows the priority deadline. Check that Filled and historical requests have no approval action.
3. Check the game management lists and verify direct access to `#/captain` is denied for ordinary players, free agents, and historical-only captains. Verify existing My Team and Substitute Hub controls continue to work.

## Phase 4.2 Commissioner Dashboard

The Overview shows active teams, distinct active roster members on those teams, free-agent applications, upcoming games, and open substitute requests. Its review shortcuts open the corresponding queues for the overview season. Free agents and Substitute requests can also be browsed by season. Players and rosters, teams and seasons, scheduling, and reports are planned sections.

Reviewing a free-agent application uses `review_free_agent_registration(p_season_id, p_player_id, p_decision)`, with `Approved` and `Rejected` as decision values. Substitute approvals share the captain confirmation flow and call `authorize_substitute_request(p_request_id)`. After successful mutations, the queues refresh from Supabase. Substitute Hub groups filtered openings by Mountain Time date.

### Manual checks for Phase 4.2

1. Open `#/commissioner` with a commissioner account and verify current-season counts, both review shortcuts, and the season selector. Verify that a captain, rostered player, and free agent cannot access the route.
2. In Fall 2026, verify Adam Morgan's existing application is visible as Pending. Use designated test applications for approval and rejection. Check confirmation, success and error messages, and movement into the correct collapsed status section.
3. Check league-wide substitute requests from both sides of a fixture. With an authorized test request, confirm approval and verify it moves from Pending to Open. Review replacement names and collapsed history where visible.
4. In Substitute Hub, choose filters that leave openings on several dates. Confirm group counts match the visible cards and dates with no matches disappear. Check both themes at desktop and phone widths.

## Security architecture

The current Supabase session scopes database reads through existing grants and row-level security. Route guards control the interface. Player queries use explicit public columns, and the profile reads the user's own authentication email from the session. Phase 3 writes through four existing RPC functions using the signed-in session: `set_player_availability`, `claim_substitute`, `cancel_my_substitute`, and `submit_free_agent_registration`. The RPCs and RLS enforce authorization and eligibility. Attendance summaries are scoped to upcoming games for the player's current team.

## Tests and build

```sh
npm test
npm run build
npm run preview
```

Vitest covers roles, route protection, navigation, unlinked accounts, season selection, theme persistence, dashboard request states, schedule and reporting filters, game scores, standings and statistics sorting, database pagination, historical membership queries, box scores, season affiliations, duplicate substitute requests, and Phase 3 mutations, permissions, and refresh behavior. The tests mock the Supabase integration and can run without credentials. Use commissioner-provisioned test accounts to verify the live role-specific pages.

## GitHub Pages

1. In the repository's **Settings → Secrets and variables → Actions**, add repository secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
3. Push to `main` or run **Test and deploy to GitHub Pages** from the Actions tab.
4. Open the deployment URL reported in the workflow. The production base is `/hockey-league-manager/`, and page routes use the URL hash.

## Known limitations and later phases

Report rows and game details depend on the records visible to the signed-in user's database policies. Historical team filters depend on visible roster memberships. The database validates all claims. When RLS hides roster information needed to identify the requesting side, the Hub shows the visible matchup and marks the requesting side unavailable. When calling the reporting views, the app checks percentage scale against accompanying totals and renders unavailable statistics as dashes.

Score and player statistics entry, roster administration, season management, scheduling, and reporting are planned for later phases.

## AI Development Process

OpenAI Codex helped translate the Phase 1–3 requirements into separate data, session, route, and presentation modules. The implementation was developed iteratively around the database contract, with automated checks for authorization and UI states and a production build to check the GitHub Pages configuration.
