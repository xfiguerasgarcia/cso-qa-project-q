# Project Q

Local MVP for Project Q, an internal quality health web app.

## Run Locally

```bash
node server.mjs
```

Then open:

```text
http://localhost:3000
```

### Diagnosing a slow load or error

Start the app with **Start Project Q.command** and leave that Terminal window open. It now reports when each health-card or dashboard request starts, completes, or fails, including its elapsed time. The same output is saved to `logs/project-q.log` inside the Project Q folder. If a page hangs, copy the most recent `started` line and any following `failed` line when reporting it.

This version has no external package dependency. It uses:

- `public/data/game_projects.csv` for game names, IDs, icons, and Jira project keys.
- `public/data/kpi_thresholds.csv` for KPI rating thresholds.
- `public/data/ai_examples.csv` for static first-version one-liners.
- `public/assets/icons/` for game icons.

## Jira Configuration

The app defaults to demo data unless live Jira values are configured through `.env.local`.

```bash
PROJECT_Q_DATA_SOURCE=auto
PROJECT_Q_CACHE_MINUTES=60
JIRA_BASE_URL=https://scopely.atlassian.net
JIRA_AUTH_MODE=basic
JIRA_EMAIL=xavi.figueras@scopely.com
JIRA_TOKEN=
JIRA_OPEN_BUGS_JQL_TEMPLATE=project = {projectKey} and issuetype = Bug and status != closed and status != Done
JIRA_OPEN_BUGS_DEV_JQL_TEMPLATE=project = {projectKey} and issuetype = Bug and status != closed and status != Done and status != Archived and fixVersion IN unreleasedVersions()
JIRA_OPEN_BUGS_LIVE_JQL_TEMPLATE=project = {projectKey} and issuetype = Bug and status != closed and status != Done and status != Archived and fixVersion IN releasedVersions()
JIRA_OPEN_BUGS_2_DEV_JQL_TEMPLATE=project = {projectKey} and issuetype = Bug and status != closed and status != Done and status != Archived and fixVersion IN unreleasedVersions()
JIRA_OPEN_BUGS_2_LIVE_JQL_TEMPLATE=project = {projectKey} and issuetype = Bug and status != closed and status != Done and status != Archived and fixVersion IN releasedVersions()
```

The local `.env.local` file is intentionally gitignored. Add the Jira token there or provide it as a shell environment variable before starting the server.

Game-specific JQL templates use the game ID from `game_projects.csv`. For example, Stumble Guys has ID `2`, so its DEV/LIVE overrides are `JIRA_OPEN_BUGS_2_DEV_JQL_TEMPLATE` and `JIRA_OPEN_BUGS_2_LIVE_JQL_TEMPLATE`. The project clause is always enforced from `game_projects.csv`, so Stumble Guys queries use `SPACE`.

### Project Reader source selection

Project Q can use the adjacent local Project Reader module for game-specific Jira interpretation. Reader owns source access, DEV/LIVE classification, issue eligibility, priority facts, release dimensions, lifecycle facts, and cycle-time facts. Project Q owns KPI formulas, ratings, and presentation.

```bash
# Set any supported game to reader. In Reader mode, a panel is either based on
# Reader facts or shown as explicitly unavailable; it never falls back to a
# legacy Jira query.
STUMBLE_GUYS_ISSUE_SOURCE=reader
DICE_WITH_BUDDIES_ISSUE_SOURCE=reader
SCRABBLE_GO_ISSUE_SOURCE=reader
SCRABBLE_2_ISSUE_SOURCE=reader
WHEEL_OF_FORTUNE_ISSUE_SOURCE=reader

# Set a game to legacy for a complete rollback to its original Project Q/Jira
# behavior, including all of that game's health cards and dashboards.
SCRABBLE_2_ISSUE_SOURCE=legacy
WHEEL_OF_FORTUNE_ISSUE_SOURCE=legacy
```

The adapter imports Project Reader directly from the sibling repository. Reader uses the shared source configuration in `.env.local`; Project Q supplies only factual request parameters. Reader source failures and unsupported facts are returned as clear unavailable states rather than silently mixing data from legacy Jira queries.

## Confluence Configuration

Confluence access is also server-side and uses separate environment settings:

```bash
CONFLUENCE_BASE_URL=https://scopely.atlassian.net/
CONFLUENCE_EMAIL=
CONFLUENCE_TOKEN=
```

When the Confluence email or token is empty, the local app inherits the corresponding Jira value. Set either variable explicitly when Confluence needs a different account or token. The configured account must have permission to view the requested Confluence page; API credentials do not bypass Confluence space or page restrictions.

## Current Scope

- Home page with game project cards.
- Game health summary page.
- DEV / LIVE toggle.
- Total Open Bugs KPI.
- CSV threshold calculation.
- Static AI one-liners by KPI rating.
- Manual refresh and 60-minute in-memory cache.
- Total Open Bugs dashboard.
- Settings page for appearance and refresh behavior.
