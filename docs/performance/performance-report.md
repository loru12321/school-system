# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `4df96915386f`
- Recorded at: 2026-12-06T08:34:34.716Z
- Total smoke time: 18864 ms (-1712 ms vs previous)
- Login: 1680 ms
- App ready: 2008 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 62, max end-to-end 43.3 ms, max derived network wait 4.2 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 9.60000000000582 ms | 1061 ms | 1070.6000000000058 ms |
| `student-overview` | 28.10000000000582 ms | 460 ms | 488.1000000000058 ms |
| `freshman-simulator` | 24.39999999999418 ms | 432 ms | 456.3999999999942 ms |
| `cohort-growth` | 9.89999999999418 ms | 276 ms | 285.8999999999942 ms |
| `report-generator` | 15.099999999976717 ms | 256 ms | 271.0999999999767 ms |
| `exam-arranger` | 16.89999999999418 ms | 220 ms | 236.89999999999418 ms |
| `correlation-analysis` | 22.89999999999418 ms | 183 ms | 205.89999999999418 ms |
| `subject-balance` | 21.800000000017462 ms | 182 ms | 203.80000000001746 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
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
| `33a620116296` | 21583 ms | 5026 ms | 2 ms | 0 | 66 | 0 | 0 |
| `ad5de2fcd0a1` | 23660 ms | 6168 ms | 2 ms | 0 | 56 | 0 | 0 |
| `d8377d317cd2` | 21885 ms | 6285 ms | 2 ms | 0 | 61 | 0 | 0 |
| `b30c3b11ce02` | 25388 ms | 8350 ms | 4 ms | 0 | 58 | 0 | 0 |
| `ccac6beb8719` | 21746 ms | 6312 ms | 2 ms | 0 | 58 | 0 | 0 |

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
