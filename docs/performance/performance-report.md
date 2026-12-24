# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `27050fb522c5`
- Recorded at: 2026-12-24T12:02:50.577Z
- Total smoke time: 20245 ms (+821 ms vs previous)
- Login: 2333 ms
- App ready: 2031 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 60, max end-to-end 30.8 ms, max derived network wait 7 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 11.799999999988358 ms | 1153 ms | 1164.7999999999884 ms |
| `student-overview` | 28.5 ms | 448 ms | 476.5 ms |
| `freshman-simulator` | 39.60000000000582 ms | 297 ms | 336.6000000000058 ms |
| `report-generator` | 12.39999999999418 ms | 278 ms | 290.3999999999942 ms |
| `cohort-growth` | 14 ms | 251 ms | 265 ms |
| `subject-balance` | 27.699999999982538 ms | 232 ms | 259.69999999998254 ms |
| `exam-arranger` | 1.6999999999825377 ms | 222 ms | 223.69999999998254 ms |
| `progress-analysis` | 40.39999999999418 ms | 163 ms | 203.39999999999418 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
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
| `322c68c146b4` | 25309 ms | 2773 ms | 2010 ms | 0 | 63 | 0 | 0 |

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
