# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `e45ee8ce9510`
- Recorded at: 2026-12-13T08:23:59.182Z
- Total smoke time: 20004 ms (-3884 ms vs previous)
- Login: 2453 ms
- App ready: 2045 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 59, max end-to-end 46.1 ms, max derived network wait 4.6 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 10.69999999999709 ms | 1062 ms | 1072.699999999997 ms |
| `freshman-simulator` | 28.80000000000291 ms | 496 ms | 524.8000000000029 ms |
| `student-overview` | 27.89999999999418 ms | 459 ms | 486.8999999999942 ms |
| `cohort-growth` | 11.69999999999709 ms | 307 ms | 318.6999999999971 ms |
| `report-generator` | 11.900000000008731 ms | 283 ms | 294.90000000000873 ms |
| `exam-arranger` | 1.0999999999912689 ms | 221 ms | 222.09999999999127 ms |
| `subject-balance` | 25.19999999999709 ms | 178 ms | 203.1999999999971 ms |
| `correlation-analysis` | 15.400000000008731 ms | 179 ms | 194.40000000000873 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `e45ee8ce9510` | 20004 ms | 2453 ms | 2045 ms | 0 | 59 | 0 | 0 |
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

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
