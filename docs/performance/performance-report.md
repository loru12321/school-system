# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `dd2b835df155`
- Recorded at: 2026-12-24T09:00:52.092Z
- Total smoke time: 19424 ms (-2228 ms vs previous)
- Login: 2595 ms
- App ready: 2006 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 62, max end-to-end 39.7 ms, max derived network wait 3.5 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 10 ms | 1018 ms | 1028 ms |
| `student-overview` | 18.40000000000873 ms | 490 ms | 508.40000000000873 ms |
| `freshman-simulator` | 26.70000000001164 ms | 388 ms | 414.70000000001164 ms |
| `report-generator` | 11.69999999999709 ms | 273 ms | 284.6999999999971 ms |
| `cohort-growth` | 9.39999999999418 ms | 259 ms | 268.3999999999942 ms |
| `exam-arranger` | 11.200000000011642 ms | 217 ms | 228.20000000001164 ms |
| `subject-balance` | 24 ms | 198 ms | 222 ms |
| `correlation-analysis` | 11.19999999999709 ms | 165 ms | 176.1999999999971 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dd2b835df155` | 19424 ms | 2595 ms | 2006 ms | 0 | 62 | 0 | 0 |
| `a473b6ccfd96` | 21652 ms | 2780 ms | 2013 ms | 0 | 52 | 0 | 0 |
| `ad053d06cb92` | 21789 ms | 2761 ms | 2009 ms | 0 | 53 | 0 | 0 |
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

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
