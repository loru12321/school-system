# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `a473b6ccfd96`
- Recorded at: 2026-12-24T05:52:04.757Z
- Total smoke time: 21652 ms (-137 ms vs previous)
- Login: 2780 ms
- App ready: 2013 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 52, max end-to-end 46.8 ms, max derived network wait 6.6 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 10.70000000006985 ms | 1349 ms | 1359.7000000000698 ms |
| `freshman-simulator` | 38.09999999997672 ms | 568 ms | 606.0999999999767 ms |
| `student-overview` | 51.59999999997672 ms | 509 ms | 560.5999999999767 ms |
| `report-generator` | 14.400000000023283 ms | 335 ms | 349.4000000000233 ms |
| `subject-balance` | 38.09999999997672 ms | 272 ms | 310.0999999999767 ms |
| `cohort-growth` | 19.599999999976717 ms | 275 ms | 294.5999999999767 ms |
| `exam-arranger` | 18.099999999976717 ms | 235 ms | 253.09999999997672 ms |
| `correlation-analysis` | 15.199999999953434 ms | 222 ms | 237.19999999995343 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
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
| `76a9f63a0af8` | 24635 ms | 6562 ms | 3 ms | 0 | 62 | 0 | 0 |

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
