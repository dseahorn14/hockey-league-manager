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
- Read-only profile.
- Season schedule with team, rink, game-type, and status filters, final scores, and authorized player box scores.
- Official regular-season standings with season summaries and team highlights.
- Searchable, sortable, paginated skater and goalie statistics by season or career, and season team statistics that include postseason games.
- Denver time for game display and season selection. When no season is active, the latest season remains available for browsing.

## Phase 2.1

Historical Schedule, Standings, and team highlighting match team-season IDs from separate team and roster reads. This avoids the Supabase relationship ambiguity caused by both the ordinary membership foreign key and the composite captain membership foreign key connecting the same tables.

Schedule opens to upcoming games for the current season and completed games for past seasons. Filtered counts show how many of the visible season games are displayed. Completed games show separate skater and goalie box scores, with goalie offense included once in team totals. Standings display signed goal differentials. Individual-season player reports show visible active teams, former rosters when applicable, or approved free agent status. Career reports span multiple seasons. Team statistics explain their abbreviations and rank by the selected sort order. Duplicate substitute previews display individual request numbers.

## Security architecture

The current Supabase session scopes database reads through existing grants and row-level security. Route guards control the interface. Player queries use explicit public columns, and the profile reads the user's own authentication email from the session. Phases 1 and 2 use read-only league queries. Game details show player participation while keeping attendance totals out of the league reporting pages.

## Tests and build

```sh
npm test
npm run build
npm run preview
```

Vitest covers roles, route protection, navigation, unlinked accounts, season selection, theme persistence, dashboard request states, schedule and reporting filters, game scores, standings and statistics sorting, database pagination, historical membership queries, box scores, season affiliations, and duplicate substitute requests. The tests mock the Supabase integration and can run without credentials. Use commissioner-provisioned test accounts to verify the live role-specific pages.

## GitHub Pages

1. In the repository's **Settings → Secrets and variables → Actions**, add repository secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
3. Push to `main` or run **Test and deploy to GitHub Pages** from the Actions tab.
4. Open the deployment URL reported in the workflow. The production base is `/hockey-league-manager/`, and page routes use the URL hash.

## Known limitations and later phases

Report rows and game details depend on the records visible to the signed-in user's database policies. Historical team filters depend on visible roster memberships. The home page shows position-matched substitute openings, with eligibility evaluated by the database when claiming becomes available. When calling the reporting views, the app checks percentage scale against accompanying totals and renders unavailable statistics as dashes.

Phase 3 is planned to add My Team, attendance responses, substitute claiming and cancellation, and free agent registration. Operational captain and commissioner forms remain later work.

## AI Development Process

OpenAI Codex helped translate the Phase 1 and 2 requirements into separate data, session, route, and presentation modules. The implementation was developed iteratively around the database contract, with automated checks for authorization and UI states and a production build to check the GitHub Pages configuration.
