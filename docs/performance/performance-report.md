# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `ffe332338d9f`
- Recorded at: 2026-12-13T03:41:56.672Z
- Total smoke time: 23888 ms (-50 ms vs previous)
- Login: 2887 ms
- App ready: 2020 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 62, max end-to-end 87.7 ms, max derived network wait 11 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 13.900000000023283 ms | 1531 ms | 1544.9000000000233 ms |
| `freshman-simulator` | 55.40000000002328 ms | 610 ms | 665.4000000000233 ms |
| `student-overview` | 51.300000000046566 ms | 539 ms | 590.3000000000466 ms |
| `subject-balance` | 43.09999999997672 ms | 385 ms | 428.0999999999767 ms |
| `report-generator` | 18.699999999953434 ms | 381 ms | 399.69999999995343 ms |
| `cohort-growth` | 12.599999999976717 ms | 335 ms | 347.5999999999767 ms |
| `teacher-analysis` | 30.100000000034925 ms | 293 ms | 323.1000000000349 ms |
| `progress-analysis` | 41.70000000001164 ms | 256 ms | 297.70000000001164 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ffe332338d9f` | 23888 ms | 2887 ms | 2020 ms | 0 | 62 | 0 | 0 |
| `5e3a2ed562d9` | 23938 ms | 2866 ms | 2274 ms | 0 | 59 | 0 | 0 |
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

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
