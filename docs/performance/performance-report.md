# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `0dd2ffbb32ca`
- Recorded at: 2026-12-24T12:42:15.622Z
- Total smoke time: 23142 ms (+2897 ms vs previous)
- Login: 2737 ms
- App ready: 2265 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 60, max end-to-end 46.4 ms, max derived network wait 5.9 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 9.39999999999418 ms | 1647 ms | 1656.3999999999942 ms |
| `student-overview` | 51.5 ms | 505 ms | 556.5 ms |
| `freshman-simulator` | 66.19999999998254 ms | 363 ms | 429.19999999998254 ms |
| `report-generator` | 35.10000000000582 ms | 373 ms | 408.1000000000058 ms |
| `subject-balance` | 42.29999999998836 ms | 365 ms | 407.29999999998836 ms |
| `progress-analysis` | 135 ms | 217 ms | 352 ms |
| `cohort-growth` | 18.39999999999418 ms | 287 ms | 305.3999999999942 ms |
| `exam-arranger` | 19.10000000000582 ms | 243 ms | 262.1000000000058 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `0dd2ffbb32ca` | 23142 ms | 2737 ms | 2265 ms | 0 | 60 | 0 | 0 |
| `27050fb522c5` | 20245 ms | 2333 ms | 2031 ms | 0 | 60 | 0 | 0 |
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

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
