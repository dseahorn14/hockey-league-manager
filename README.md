# Hockey League Manager

A responsive web application for a recreational hockey league. Phase 1 gives league members a signed-in home dashboard and read-only profile backed by the existing Supabase PostgreSQL database.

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

## Phase 1 features

- Persistent authentication, protected routes, and role-aware navigation.
- Responsive desktop sidebar and mobile drawer, with persisted light and dark themes.
- Rostered player and captain dashboard with the next game, opponent, rink, personal attendance, and standing when available.
- Free agent dashboard with registration status, visible open requests, and upcoming confirmed assignments.
- Commissioner dashboard with active teams, upcoming games, and pending requests and registrations.
- Read-only profile and explicit later-phase pages for schedule, standings, statistics, team, substitutes, and management.
- Denver time for game display and season selection. When no season is active, the latest season remains available for browsing.

## Security architecture

The current Supabase session scopes database reads through existing grants and row-level security. Route guards control the interface. Player queries use explicit public columns, and the profile reads the user's own authentication email from the session. Phase 1 performs no league data writes and introduces no database migrations.

## Tests and build

```sh
npm test
npm run build
npm run preview
```

Vitest covers roles, route protection, navigation, unlinked accounts, season selection, theme persistence, and dashboard request states. The tests mock the Supabase integration and can run without credentials. Use commissioner-provisioned test accounts to verify the live role-specific pages.

## GitHub Pages

1. In the repository's **Settings → Secrets and variables → Actions**, add repository secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
3. Push to `main` or run **Test and deploy to GitHub Pages** from the Actions tab.
4. Open the deployment URL reported in the workflow. The production base is `/hockey-league-manager/`, and page routes use the URL hash.

## Known limitations and later phases

Schedule, standings, statistics, roster details, attendance editing, substitute actions, and administrative forms are reserved for later phases. Historical season selectors prepare browsing context for those pages. Dashboard values depend on the records visible to the current user's database policies. Substitute openings are visible open requests, with eligibility determined by the database when claiming is implemented.

The next development step is to verify Phase 1 with the provisioned accounts, including overlapping roles and an unlinked account, then confirm reporting view fields before building the full read-only browsing pages.

## AI Development Process

OpenAI Codex helped translate the Phase 1 requirements into separate data, session, route, and presentation modules. The implementation was developed iteratively around the database contract, with automated checks for authorization and UI states and a production build to check the GitHub Pages configuration.
