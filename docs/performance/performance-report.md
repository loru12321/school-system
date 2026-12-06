# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `0c64b0ae04e4`
- Recorded at: 2026-12-06T08:53:23.001Z
- Total smoke time: 22339 ms (+3475 ms vs previous)
- Login: 2682 ms
- App ready: 2012 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 56, max end-to-end 47.4 ms, max derived network wait 6.1 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 8.200000000011642 ms | 1525 ms | 1533.2000000000116 ms |
| `freshman-simulator` | 57.29999999998836 ms | 590 ms | 647.2999999999884 ms |
| `student-overview` | 33.5 ms | 530 ms | 563.5 ms |
| `report-generator` | 15.700000000011642 ms | 331 ms | 346.70000000001164 ms |
| `subject-balance` | 34.70000000001164 ms | 304 ms | 338.70000000001164 ms |
| `cohort-growth` | 19.5 ms | 260 ms | 279.5 ms |
| `progress-analysis` | 40.79999999998836 ms | 233 ms | 273.79999999998836 ms |
| `exam-arranger` | 1.3999999999650754 ms | 245 ms | 246.39999999996508 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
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
| `33a620116296` | 21583 ms | 5026 ms | 2 ms | 0 | 66 | 0 | 0 |
| `ad5de2fcd0a1` | 23660 ms | 6168 ms | 2 ms | 0 | 56 | 0 | 0 |
| `d8377d317cd2` | 21885 ms | 6285 ms | 2 ms | 0 | 61 | 0 | 0 |
| `b30c3b11ce02` | 25388 ms | 8350 ms | 4 ms | 0 | 58 | 0 | 0 |

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
