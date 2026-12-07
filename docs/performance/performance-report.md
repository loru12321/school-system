# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `947dd847b1bd`
- Recorded at: 2026-12-07T02:43:36.784Z
- Total smoke time: 21338 ms (-1621 ms vs previous)
- Login: 2453 ms
- App ready: 2011 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 63, max end-to-end 65.3 ms, max derived network wait 6.2 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 11.60000000000582 ms | 1276 ms | 1287.6000000000058 ms |
| `student-overview` | 39.29999999998836 ms | 497 ms | 536.2999999999884 ms |
| `freshman-simulator` | 52.29999999998836 ms | 481 ms | 533.2999999999884 ms |
| `report-generator` | 17.70000000001164 ms | 326 ms | 343.70000000001164 ms |
| `cohort-growth` | 12.900000000023283 ms | 324 ms | 336.9000000000233 ms |
| `subject-balance` | 28.099999999976717 ms | 246 ms | 274.0999999999767 ms |
| `exam-arranger` | 17.79999999998836 ms | 252 ms | 269.79999999998836 ms |
| `progress-analysis` | 42.80000000001746 ms | 202 ms | 244.80000000001746 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `947dd847b1bd` | 21338 ms | 2453 ms | 2011 ms | 0 | 63 | 0 | 0 |
| `4a04bacdefe3` | 22959 ms | 2605 ms | 2183 ms | 0 | 60 | 0 | 0 |
| `4dc74e445885` | 19658 ms | 2241 ms | 2010 ms | 0 | 63 | 0 | 0 |
| `a20c40844fd7` | 19572 ms | 2208 ms | 2007 ms | 0 | 60 | 0 | 0 |
| `0c64b0ae04e4` | 22339 ms | 2682 ms | 2012 ms | 0 | 56 | 0 | 0 |
| `4df96915386f` | 18864 ms | 1680 ms | 2008 ms | 0 | 62 | 0 | 0 |
| `8553eac08bfb` | 20576 ms | 2678 ms | 2010 ms | 0 | 64 | 0 | 0 |
| `322c68c146b4` | 25309 ms | 2773 ms | 2010 ms | 0 | 63 | 0 | 0 |
| `0bb3b1fb48d1` | 22893 ms | 7129 ms | 3 ms | 0 | 55 | 0 | 0 |
| `76a9f63a0af8` | 24635 ms | 6562 ms | 3 ms | 0 | 62 | 0 | 0 |
| `18a9dd30b0e2` | 26400 ms | 8640 ms | 6 ms | 0 | 57 | 0 | 0 |
| `21a9ced46dec` | 25495 ms | 6570 ms | 5 ms | 0 | 66 | 0 | 0 |
| `c9d1231914cb` | 22013 ms | 5735 ms | 3 ms | 0 | 62 | 0 | 0 |
| `28a19dc5a1c6` | 22454 ms | 6313 ms | 2 ms | 0 | 58 | 0 | 0 |
| `426fc29b16be` | 22725 ms | 7129 ms | 2 ms | 0 | 60 | 0 | 0 |

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
