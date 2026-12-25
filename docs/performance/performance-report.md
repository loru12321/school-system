# Performance Trend Report

This report is generated from browser smoke-test performance samples. It is meant to show which commit first made module switching, deep checks, or long tasks noticeably slower.

## Latest Run

- Commit: `77f658d9e86b`
- Recorded at: 2026-12-25T13:52:14.725Z
- Total smoke time: 18966 ms (-4176 ms vs previous)
- Login: 2371 ms
- App ready: 2007 ms
- Native long tasks: 0, max 0 ms
- Scheduled task samples: 64, max end-to-end 26.7 ms, max derived network wait 4.5 ms
- Budget failures: 0
- Errors: 0

## Slowest Modules In Latest Run

| Module | Switch | Deep check | Total |
| --- | --- | --- | --- |
| `grade-scheduler` | 9.599999999976717 ms | 971 ms | 980.5999999999767 ms |
| `student-overview` | 25.20000000001164 ms | 444 ms | 469.20000000001164 ms |
| `freshman-simulator` | 24.5 ms | 404 ms | 428.5 ms |
| `cohort-growth` | 12.200000000011642 ms | 259 ms | 271.20000000001164 ms |
| `report-generator` | 11.599999999976717 ms | 252 ms | 263.5999999999767 ms |
| `exam-arranger` | 14.399999999965075 ms | 223 ms | 237.39999999996508 ms |
| `subject-balance` | 21.600000000034925 ms | 166 ms | 187.60000000003492 ms |
| `indicator` | 31 ms | 150 ms | 181 ms |

## Recent Runs

| Commit | Total | Login | App ready | Native long tasks | Scheduled tasks | Budget failures | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `77f658d9e86b` | 18966 ms | 2371 ms | 2007 ms | 0 | 64 | 0 | 0 |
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

## Data Files

- `latest-smoke.json`: full raw smoke output from the most recent performance workflow run.
- `performance-history.json`: compact cross-commit trend history.
- `performance-report.md`: human-readable trend report.
