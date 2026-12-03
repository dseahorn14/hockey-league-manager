# Hockey League Manager

Hockey League Manager supports recreational hockey league scheduling, attendance, substitute coverage, and score and statistics reporting. The deployed application uses simulated league data for academic evaluation. Evaluator login credentials are provided separately.

**Live website** [Hockey League Manager](https://dseahorn14.github.io/hockey-league-manager/)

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

| Account type | Typical workflow |
| --- | --- |
| Rostered player | Open **My Team**, expand an upcoming game, and set your attendance. Use **Substitute Hub** to find eligible openings. |
| Captain | Open **Captain Dashboard** to review your team's attendance, approve substitute requests, and record scores and team statistics for authorized games. |
| Approved free agent | Filter **Substitute Hub** by position or game day, confirm an eligible claim, and review **My confirmed assignments**. |
| Linked player without a current team or approval | Browse league reports and submit a free-agent application for the active season when eligible. |
| Commissioner | Open **Commissioner Dashboard** to review applications, manage teams and schedules, enter scores and statistics, and inspect league reports. |
| Signed-in account without a league mapping | Contact the commissioner for access. League screens require a linked account. |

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
- Denver time for game display and season selection. Between seasons, browsing defaults to the most recently completed season when one exists. If the catalog contains only future seasons, browsing starts with the earliest one. Neither case grants current-season permissions.

## Phase 2.1

Historical Schedule, Standings, and team highlighting match team-season IDs from separate team and roster reads. This avoids the Supabase relationship ambiguity caused by both the ordinary membership foreign key and the composite captain membership foreign key connecting the same tables.

Schedule opens to upcoming games for current and future seasons and completed games for past seasons. Filtered counts show how many of the visible season games are displayed. Completed games show separate skater and goalie box scores, with goalie offense included once in team totals. Standings display signed goal differentials. Individual-season player reports show visible active teams, former rosters when applicable, or approved free agent status. Career reports span multiple seasons. Team statistics explain their abbreviations and rank by the selected sort order. Duplicate substitute previews display individual request numbers.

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

The Overview shows active teams, distinct active roster members on those teams, free-agent applications, upcoming games, and open substitute requests. Its review shortcuts open the corresponding queues for the overview season. Free agents and Substitute requests can also be browsed by season. Phase 4.3 adds the player, roster, team, season, scheduling, and reporting sections.

Reviewing a free-agent application uses `review_free_agent_registration(p_season_id, p_player_id, p_decision)`, with `Approved` and `Rejected` as decision values. Substitute approvals share the captain confirmation flow and call `authorize_substitute_request(p_request_id)`. After successful mutations, the queues refresh from Supabase. Substitute Hub groups filtered openings by Mountain Time date.

### Manual checks for Phase 4.2

1. Open `#/commissioner` with a commissioner account and verify current-season counts, both review shortcuts, and the season selector. Verify that a captain, rostered player, and free agent cannot access the route.
2. Use designated test applications to verify the pending queue, approval, and rejection. Check confirmation, success and error messages, and movement into the correct collapsed status section.
3. Check league-wide substitute requests from both sides of a fixture. With an authorized test request, confirm approval and verify it moves from Pending to Open. Review replacement names and collapsed history where visible.
4. In Substitute Hub, choose filters that leave openings on several dates. Confirm group counts match the visible cards and dates with no matches disappear. Check both themes at desktop and phone widths.

## Phase 4.3 league administration

Commissioners can search, filter, sort, and page through the player directory, reveal authorized email addresses, and create or edit player records. Player records do not create Supabase login accounts. Commissioners can inspect active and inactive rosters, add eligible members, change roster membership status, assign captains, create teams and seasons, edit shared team identities, and register teams with eligible captains.

Scheduling accepts Mountain Time, displays existing rink and team bookings, and previews the timestamp before confirmation. Postseason suggestions require exactly 10 active teams, 45 completed noncanceled regular-season games, one game per distinct opponent pair, and unique official ranks 1–10. My Team restores the awaiting-matchup card when a postseason game is canceled and no replacement exists. The frontend checks duplicate postseason assignments before submission.

Commissioners can enter scores and statistics for either participating team. Current captains can enter and correct scores for their team's authorized games, and can record player statistics for their own team. Participation is saved one player at a time. Failed saves keep the entered values. The reconciliation compares visible player-goal totals, including goalie goals, with each official score.

Reports call the authorized SQL reporting RPCs. Purely descriptive demand figures use the simulated dataset. Fulfillment divides total filled requests by total noncanceled requests using the reporting view's counts. Expired-request processing is a manual league-wide action.

### Administrative RPCs

| Operation | Existing Supabase RPCs |
| --- | --- |
| Player records and email | `create_player`, `update_player`, `get_player_email` |
| Rosters and captain assignments | `add_roster_member`, `set_roster_member_status`, `assign_team_captain` |
| Teams and seasons | `create_team`, `update_team`, `create_season`, `register_team_season` |
| Scheduling and cancellation | `schedule_game`, `cancel_game` |
| Score and participant statistics | `record_game_score`, `record_player_statistics` |
| Commissioner's reports | `get_game_score_validation`, `get_substitute_demand_analysis`, `process_expired_requests` |

### Manual checks for Phase 4.3

Use authorized test fixtures. All automated mutation tests are mocked.

1. **Players and rosters.** With a commissioner account, verify email visibility, create and edit a designated player, and check duplicate-email and position-change restrictions. Add a player, reassign a captain, and deactivate and reactivate a non-captain. Use a historical season to confirm its roster is read-only.
2. **Teams and seasons.** Create a test season, check the date validation, then create and register a team with an eligible captain. Confirm the initial captain membership appears and shared team colors remain readable in both themes.
3. **Scheduling.** Preview a Saturday time in Mountain Time, test an overlapping slot, and check the standings prerequisites for postseason suggestions. Schedule or cancel only designated fixtures and verify affected substitution and attendance data.
4. **Scores and statistics.** Try an authorized test game as a captain and commissioner. Check pre-end restrictions and postseason ties, save and correct a final score, and record individual skater, goalie, and confirmed substitute statistics. Check discrepancy and eligibility errors. Verify the captain cannot edit the opposing team's player statistics.
5. **Reports.** Compare report totals with the underlying RPC output for a test season, review discrepancy navigation, and check season and time-category filters. Run expired-request processing only when changing eligible requests is approved.
6. **Dates and access.** Check evening registration and approval dates against Supabase. Date-only values retain their stored calendar day. If the stored day is already ahead of Mountain Time, confirm the database session's time zone and how its date was written. Verify administrative routes are inaccessible to noncommissioners, and check narrow and desktop layouts in both themes.

## Phase 5.2 verification and known limitations

1. After an authorized season, roster, captain, or registration change, verify the account and season selectors reflect the new state. Return focus to another signed-in tab and check that changes appear there as well. Select a historical or future season before refreshing and confirm the selection is retained. Check that future schedules default to **Upcoming** and an offseason has browsing access with no current-season actions.
2. Compare a complete 45-game regular season against an incomplete season, a duplicate matchup, and a canceled fixture. Only the completed round robin with unique official ranks should produce suggestions. Verify that a canceled postseason game restores the current team's placeholder and that a replacement removes it.
3. Use a designated game to save its first score and then its first appearance. Check reconciliation against the saved goals. Leave a second player's edits unsaved and confirm those values survive a save and refresh. Check that a roster join after the game's Denver date is excluded, that an eligible confirmed substitute can be selected, and that an existing former member's appearance remains editable.
4. In **Substitute Hub**, check a visible opening that overlaps a game for your rostered team, an opening involving your team directly, and free-agent priority. The claim RPC makes the final eligibility decision.
5. In both themes, check desktop and phone layouts. On a narrow screen, open navigation with the keyboard, cycle Tab and Shift+Tab, then press Escape and verify focus returns to the trigger. Check empty administrative reports and core statistics when optional affiliation data is unavailable.

The existing statistics RPC and trigger allow corrections to saved participation after roster changes. For a first roster appearance, the RPC requires a currently active membership with a `joined_date` on or before the game's Mountain Time date. Substitute eligibility relies on the filled request, matching position, and the absent member's joining date. The backend also checks overlapping participation and position limits. Memberships lack an effective end date or complete status history, so the app cannot reconstruct who was rostered on a past game date or add a new appearance for a former member under the current contract. To support this, add effective-dated membership history and update an authorized eligibility and recording contract in a future database change.

Statistics reconciliation reflects the participation rows visible to your role. A failed reload after a successful save marks the totals stale and offers a refresh retry. Save percentages come from ratios in the Supabase statistics views. Team win percentages are already expressed on a 0–100 scale.

The deployed scheduling RPC and database constraints still need verification for concurrent postseason booking. If the database lacks an atomic duplicate check, serialize postseason bookings by participating team and season in the scheduling transaction and rerun eligibility checks there.

## Security architecture

The current Supabase session scopes database reads through existing grants and row-level security. Route guards control the interface. Player queries use explicit public columns, and the profile reads the user's own authentication email from the session. Phase 3 writes through four existing RPC functions using the signed-in session: `set_player_availability`, `claim_substitute`, `cancel_my_substitute`, and `submit_free_agent_registration`. The RPCs and RLS enforce authorization and eligibility. Attendance summaries are scoped to upcoming games for the player's current team.

The backend requires Supabase Auth, account mappings, PostgreSQL tables for seasons, teams, rosters, games, participation, attendance, registrations, and substitute requests, and the published views and RPCs used by the frontend. Views and reporting RPCs expose schedule, standings, and aggregate statistics through the existing access model. The final reproducible database SQL script will be supplied separately as part of the academic submission.

## Tests and build

```sh
npm test
npm run build
npm run preview
```

Vitest covers roles, route protection, navigation, unlinked accounts, season selection, theme persistence, dashboard request states, schedule and reporting filters, game scores, standings and statistics sorting, database pagination, historical membership queries, box scores, season affiliations, duplicate substitute requests, and Phase 3 mutations, permissions, and refresh behavior. Phase 4.3 tests also cover commissioner mutations, captain game and team authorization, scheduling and time conversion, score and statistics entry, partial saves, reporting, and expiration processing. The tests mock the Supabase integration and can run without credentials. Use commissioner-provisioned test accounts to verify the live role-specific pages.

## GitHub Pages

1. In the repository's **Settings → Secrets and variables → Actions**, add repository secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
3. Push to `main` or run **Test and deploy to GitHub Pages** from the Actions tab.
4. Open the deployment URL reported in the workflow. The production base is `/hockey-league-manager/`, and page routes use the URL hash.

## Known limitations and later phases

Report rows and game details depend on the records visible to the signed-in user's database policies. Historical team filters depend on visible roster memberships. The database validates all claims. When RLS hides roster information needed to identify the requesting side, the Hub shows the visible matchup and marks the requesting side unavailable. When calling the reporting views, the app checks percentage scale against accompanying totals and renders unavailable statistics as dashes.

The administration UI excludes deletion, roster transfers, rescheduling, and automatic postseason scheduling. Database RLS and RPC checks remain authoritative for mutations and roster, scheduling, and participation eligibility.

## AI Development Process

OpenAI Codex helped translate the Phase 1–3 requirements into separate data, session, route, and presentation modules. The implementation was developed iteratively around the database contract, with automated checks for authorization and UI states and a production build to check the GitHub Pages configuration.
