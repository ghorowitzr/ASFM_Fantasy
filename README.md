# ASFM League — Fantasy Football History

A self-contained history site for the ASFM fantasy football league, covering every season from **2014 to 2025**. Built to preserve twelve years of the league's records before the platform it lived on shut down.

🔗 **Live site:** deployed on Vercel · 📊 **12 seasons** · **18 managers**

## What's inside

- **Hall of Fame & leaderboard** — all-time titles, win/loss records, points, and finishes for every manager
- **Manager profiles** — per-manager history, team logos, head-to-head records, and career arcs
- **Head-to-head grid** and a **"Who Owns Who"** dominance view
- **Draft analytics** — *Value Over Draft Expectation (VODE)* steals, normalized to a common 1-PPR scale so half-PPR and full-PPR eras compare fairly
- **Trade analytics** — biggest lopsided trades ("Mistakes") and an all-time Trade Master ranking
- **Records book** — highest-scoring seasons, weekly top-scorer crowns, championship droughts, average finish, and finish trajectories
- **Season pages** — standings, playoff brackets, newspaper-style recaps, and roster/matchup popups for every week and playoff game

## How it works

The site is a static single-page app — vanilla JavaScript with hash routing, no backend. All data is baked into `data.js` at build time and rendered client-side.

```
tools/build_site.py   # reads the scraped league JSON, computes aggregates, writes data.js
league-history-site/  # the deployed site
  index.html          # entry point
  app.js              # rendering + routing for every page
  data.js             # generated league data (window.LEAGUE)
  styles.css          # dark theme, animations, trophy case
```

To rebuild after updating the source data:

```bash
python3 tools/build_site.py
```

## Notes on the analytics

- **VODE** measures how much a draft pick outperformed its slot. Expected value for a pick is the average production of the 40 same-position players drafted closest to that slot across league history.
- **PPR normalization** — 2017 and 2023 used half-PPR scoring and 2016 was standard; all point totals feeding VODE are adjusted to a common 1-PPR scale so pass-catchers from different eras are comparable.

## Deploying

Pushing to `master` triggers an automatic Vercel redeploy. The included `publish` script commits and pushes in one step:

```bash
./publish "your message"
```
