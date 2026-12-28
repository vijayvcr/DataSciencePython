# Shuttlewise

Badminton match analytics: log singles and doubles, score a live match, and review win rate, form, head-to-head records, and how points end.

## Run locally

```bash
cd apps/badminton-analytics
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local development uses an embedded Postgres database and a simulated signed-in viewer.

## What it stores

Each viewer gets a private match log: players, games, and optional rally tags. Sample matches load on the first visit so the charts are populated. Clear them from the overview when you start recording your own results.

Scoring follows the usual rally-point rules: first to 21, win by 2, and a 30-point cap.
