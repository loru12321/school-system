const { requireSmokePassword } = require('./smoke-credentials');
const { selectSmokeLoginCohort } = require('./select-smoke-login-cohort');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const url = process.env.SMOKE_URL || 'https://schoolsystem.com.cn/?verify=calc-snapshot';
const minimumRawDataRows = Math.max(1, Number(process.env.CALC_SNAPSHOT_MIN_RAW_DATA || 2000));
const minimumSchoolCount = Math.max(1, Number(process.env.CALC_SNAPSHOT_MIN_SCHOOLS || 14));
const minimumCountyTeacherRankRows = Math.max(1, Number(process.env.CALC_SNAPSHOT_MIN_COUNTY_TEACHER_RANK_ROWS || 80));
const user = process.env.SMOKE_USER || 'admin';
const pass = requireSmokePassword();
const snapshotCohortYear = String(process.env.SMOKE_COHORT_YEAR || '2022').trim();
const traceEnabled = /^(1|true|yes)$/i.test(String(process.env.CALC_SNAPSHOT_TRACE || ''));
const startedAt = Date.now();

function trace(message) {
    if (!traceEnabled) return;
    const elapsed = String(((Date.now() - startedAt) / 1000).toFixed(1)).padStart(6, ' ');
    console.log(`[calc-snapshot ${elapsed}s] ${message}`);
}

function isExecutionContextDestroyed(error) {
    const message = String(error?.message || error || '');
    return message.includes('Execution context was destroyed')
        || message.includes('Cannot find context with specified id');
}

async function waitForPageStability(page, timeout = 15000) {
    await page.waitForLoadState('domcontentloaded', { timeout }).catch(() => {});
    await page.waitForTimeout(300);
}

async function withNavigationRetry(page, task, attempts = 3) {
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            return await task(attempt);
        } catch (error) {
            lastError = error;
            if (!isExecutionContextDestroyed(error) || attempt >= attempts) throw error;
            await waitForPageStability(page);
        }
    }
    throw lastError;
}

async function readLoginState(page) {
    return withNavigationRetry(page, () => page.evaluate(() => {
        const overlay = document.getElementById('login-overlay');
        const app = document.getElementById('app');
        const mask = document.getElementById('mode-mask');
        const input = document.getElementById('entry-cohort-year');
        const selector = document.getElementById('cohort-selector');
        return {
            overlayHidden: !overlay || getComputedStyle(overlay).display === 'none',
            appVisible: !!app && getComputedStyle(app).display !== 'none' && !app.classList.contains('hidden'),
            maskVisible: !!mask && getComputedStyle(mask).display !== 'none',
            authState: String(document.body?.dataset?.authState || '').trim(),
            sessionUserPresent: !!String(sessionStorage.getItem('CURRENT_USER') || '').trim(),
            bootPending: !!window.__BOOT_AUTH_PENDING_HANDOFF__,
            inputValue: String(input?.value || '').trim(),
            currentCohortId: String(window.CURRENT_COHORT_ID || localStorage.getItem('CURRENT_COHORT_ID') || '').trim(),
            examId: String(localStorage.getItem('CURRENT_EXAM_ID') || '').trim(),
            rawDataLen: Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0,
            schoolCount: window.SCHOOLS ? Object.keys(window.SCHOOLS).length : 0,
            knownCohorts: selector
                ? Array.from(selector.options || []).map((option) => String(option.value || '').trim()).filter(Boolean)
                : []
        };
    }), 4);
}

function isLoggedInShellReady(state) {
    return (
        state.overlayHidden && (state.appVisible || state.maskVisible || state.authState === 'logged_in' || state.sessionUserPresent)
    ) || (
        (state.authState === 'logged_in' || state.sessionUserPresent || state.bootPending)
        && (state.appVisible || state.maskVisible)
    );
}

async function ensureLoginWindowVisible(page) {
    const loginUser = page.locator('#login-user');
    if (await loginUser.isVisible().catch(() => false)) return;

    const openers = [
        page.locator('[data-login-open="school"]').first(),
        page.locator('.login-stage-nav-links a[data-nav="modal"]').first(),
        page.locator('.login-stage-primary-action').first(),
        page.locator('button[data-ui-call="Auth.openLoginPortalModal"][data-ui-args=\'["school"]\'], button[onclick="window.Auth?.openLoginPortalModal(\'school\')"]').first()
    ];

    for (const opener of openers) {
        if (!(await opener.count().catch(() => 0))) continue;
        await opener.click({ force: true }).catch(() => {});
        if (await loginUser.isVisible().catch(() => false)) return;
    }

    await page.evaluate(() => {
        if (window.Auth && typeof window.Auth.openLoginPortalModal === 'function') {
            window.Auth.openLoginPortalModal('school');
        }
    }).catch(() => {});
    await page.waitForSelector('#login-user', { state: 'visible', timeout: 30000 });
}

async function waitForLoggedInShell(page) {
    await withNavigationRetry(page, () => page.waitForFunction(() => {
        const overlay = document.getElementById('login-overlay');
        const app = document.getElementById('app');
        const mask = document.getElementById('mode-mask');
        const overlayHidden = !overlay || getComputedStyle(overlay).display === 'none';
        const appVisible = !!app && getComputedStyle(app).display !== 'none' && !app.classList.contains('hidden');
        const maskVisible = !!mask && getComputedStyle(mask).display !== 'none';
        const authState = String(document.body?.dataset?.authState || '').trim();
        const sessionUser = String(sessionStorage.getItem('CURRENT_USER') || '').trim();
        const bootPending = !!window.__BOOT_AUTH_PENDING_HANDOFF__;
        return (
            overlayHidden && (appVisible || maskVisible || authState === 'logged_in' || !!sessionUser)
        ) || (
            (authState === 'logged_in' || !!sessionUser || bootPending)
            && (appVisible || maskVisible)
        );
    }, null, { timeout: 180000 }), 4);
}

async function ensureCohortEntered(page) {
    const attemptDataRecovery = async () => {
        try {
            return await page.evaluate(async () => {
                const before = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
                if (before > 0) return { action: 'already-ready', before, after: before };
                const db = (typeof window.COHORT_DB === 'object' && window.COHORT_DB)
                    || (typeof window.CohortDB !== 'undefined' && typeof window.CohortDB.ensure === 'function' ? window.CohortDB.ensure() : null);
                const cohortId = String(window.CURRENT_COHORT_ID || localStorage.getItem('CURRENT_COHORT_ID') || '').trim();
                const examId = String(
                    (typeof window.__resolveSmokeRuntimeExamId === 'function' ? window.__resolveSmokeRuntimeExamId(cohortId) : '')
                    || window.CURRENT_EXAM_ID
                    || localStorage.getItem('CURRENT_EXAM_ID')
                    || db?.currentExamId
                    || Object.keys(db?.exams || {})[0]
                    || ''
                ).trim();
                if (examId && typeof window.CohortDB !== 'undefined' && typeof window.CohortDB.applyExamToWorkspace === 'function') {
                    try {
                        window.CohortDB.applyExamToWorkspace(examId, { renderTables: false });
                    } catch (_) {}
                }
                let after = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
                if (after === 0 && cohortId && (!window.CloudManager || typeof window.CloudManager.fetchCohortExamsToLocal !== 'function')) {
                    try {
                        if (window.SystemRuntimeLoader && typeof window.SystemRuntimeLoader.load === 'function') {
                            await Promise.race([
                                Promise.resolve(window.SystemRuntimeLoader.load('cloud-workspace')),
                                new Promise((resolve) => setTimeout(resolve, 12000))
                            ]);
                        } else if (typeof window.loadOptionalRuntime === 'function') {
                            await Promise.race([
                                Promise.resolve(window.loadOptionalRuntime('cloud-workspace', './assets/js/cloud-workspace-runtime.js')),
                                new Promise((resolve) => setTimeout(resolve, 12000))
                            ]);
                        }
                    } catch (_) {}
                }
                if (after === 0 && cohortId && window.CloudManager && typeof window.CloudManager.fetchCohortExamsToLocal === 'function') {
                    try {
                        await Promise.race([
                            Promise.resolve(window.CloudManager.fetchCohortExamsToLocal(cohortId, {
                                background: false,
                                latestOnly: true,
                                minCount: 1,
                                refreshSelectors: false
                            })),
                            new Promise((resolve) => setTimeout(resolve, 75000))
                        ]);
                        if (typeof window.tryAutoRestoreWorkspaceExam === 'function') {
                            window.tryAutoRestoreWorkspaceExam({ cohortId });
                        }
                    } catch (_) {}
                }
                after = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
                if (after === 0 && typeof window.loadCloudData === 'function') {
                    try {
                        await Promise.race([
                            Promise.resolve(window.loadCloudData()),
                            new Promise((resolve) => setTimeout(resolve, 20000))
                        ]);
                    } catch (_) {}
                    after = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
                }
                for (let index = 0; index < 20 && after === 0; index += 1) {
                    await new Promise((resolve) => setTimeout(resolve, 250));
                    after = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
                }
                return { action: 'recover-workspace-data', before, after, cohortId, examId };
            });
        } catch (error) {
            return { action: 'recover-workspace-data-failed', before: 0, after: 0, error: error?.message || String(error) };
        }
    };

    const waitForExpectedCohort = (candidate) => page.waitForFunction((expectedCohortId) => {
        const mask = document.getElementById('mode-mask');
        const app = document.getElementById('app');
        const overlay = document.getElementById('login-overlay');
        const overlayHidden = !overlay || getComputedStyle(overlay).display === 'none';
        const appVisible = !!app && getComputedStyle(app).display !== 'none' && !app.classList.contains('hidden');
        const cohortId = String(window.CURRENT_COHORT_ID || localStorage.getItem('CURRENT_COHORT_ID') || '').trim();
        const examId = String(window.CURRENT_EXAM_ID || localStorage.getItem('CURRENT_EXAM_ID') || '').trim();
        const rawDataLen = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
        const expected = String(expectedCohortId || '').trim();
        const examCohort = (examId.match(/(\d{4})/) || [])[1] || '';
        const maskHidden = !mask || getComputedStyle(mask).display === 'none';
        return overlayHidden && appVisible && maskHidden
            && cohortId === expected
            && (!examCohort || examCohort === expected)
            && !!examId
            && rawDataLen > 0;
    }, candidate, { timeout: 60000 });

    const switchToExpectedCohort = async (candidate) => {
        if (!candidate) return;
        // 登录后 Auth.init 会异步恢复“上次会话的届别”（可能不是 SMOKE_COHORT_YEAR），期间持有跨届锁；
        // 若此时切届，恢复完成后会把锁改回原届别，切届被静默挡掉。必须等恢复落定再切。
        // 注意标志在 Auth.init 走到调度点之前是 undefined（CI 慢机器上常见），不能把 undefined 当“没有恢复”。
        await page.waitForFunction(() => {
            const pending = window.__SESSION_COHORT_RESTORE_PENDING__;
            const rows = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
            return pending === false || (pending !== true && rows > 0);
        }, null, { timeout: 150000 }).catch(() => {});
        await withNavigationRetry(page, async () => {
            await page.evaluate(async (year) => {
                const manager = window.CohortManager;
                if (typeof window.lockRuntimeCohortId === 'function') window.lockRuntimeCohortId(year);
                if (manager && typeof manager.addCohort === 'function') {
                    await manager.addCohort({ year, startGrade: 6 }, {
                        skipConfirm: true,
                        fastEnter: true,
                        requireCloudData: false
                    });
                    return;
                }
                const input = document.getElementById('entry-cohort-year');
                if (input) input.value = year;
                if (typeof window.enterCohortFromMask === 'function') {
                    await window.enterCohortFromMask();
                } else {
                    document.querySelector('button[onclick="enterCohortFromMask()"]')?.click();
                }
            }, candidate);
            await waitForPageStability(page, 10000);
            try {
                await waitForExpectedCohort(candidate);
            } catch (error) {
                const recovery = await attemptDataRecovery();
                trace(`switch recovery ${JSON.stringify(recovery)}`);
                try {
                    await waitForExpectedCohort(candidate);
                } catch (retryError) {
                    const debugState = await readLoginState(page).catch(() => null);
                    throw new Error(`${retryError.message}; recovery=${JSON.stringify(recovery)}; state=${JSON.stringify(debugState)}; firstError=${error.message}`);
                }
            }
        }, 4);
    };

    let state = await readLoginState(page);
    if (!state.maskVisible) {
        if (snapshotCohortYear && state.currentCohortId !== snapshotCohortYear) {
            await switchToExpectedCohort(snapshotCohortYear);
        }
        return readLoginState(page);
    }

    if (!state.overlayHidden && (state.authState === 'logged_in' || state.sessionUserPresent || state.bootPending)) {
        await withNavigationRetry(page, () => page.waitForFunction(() => {
            const overlay = document.getElementById('login-overlay');
            return !overlay || getComputedStyle(overlay).display === 'none';
        }, null, { timeout: 30000 }), 2).catch(() => {});
        await waitForPageStability(page, 5000);
        state = await readLoginState(page);
        if (!state.maskVisible) {
            if (snapshotCohortYear && state.currentCohortId !== snapshotCohortYear) {
                await switchToExpectedCohort(snapshotCohortYear);
            }
            return readLoginState(page);
        }
    }

    await withNavigationRetry(page, () => page.waitForFunction(() => {
        const mask = document.getElementById('mode-mask');
        const app = document.getElementById('app');
        const examId = String(localStorage.getItem('CURRENT_EXAM_ID') || '').trim();
        const rawDataLen = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
        const appVisible = !!app && getComputedStyle(app).display !== 'none' && !app.classList.contains('hidden');
        return (!mask || getComputedStyle(mask).display === 'none')
            || (!!examId && rawDataLen > 0)
            || (appVisible && !!examId && rawDataLen > 0);
    }, null, { timeout: 15000 }), 1).catch(() => {});

    state = await readLoginState(page);
    if (!state.maskVisible) {
        if (snapshotCohortYear && state.currentCohortId !== snapshotCohortYear) {
            await switchToExpectedCohort(snapshotCohortYear);
        }
        return readLoginState(page);
    }

    const candidate = String(
        snapshotCohortYear
        || state.inputValue
        || state.currentCohortId
        || state.knownCohorts[0]
        || '2022'
    ).trim();

    if (!candidate) return state;

    await withNavigationRetry(page, async () => {
        await page.waitForFunction(() => {
            const mask = document.getElementById('mode-mask');
            if (!mask || getComputedStyle(mask).display === 'none') return true;
            let cohortManagerReady = false;
            try {
                cohortManagerReady = !!window.CohortManager
                    && typeof window.CohortManager.addCohort === 'function';
            } catch (_) {
                cohortManagerReady = false;
            }
            return (
                (typeof window.enterCohortFromMask === 'function' && cohortManagerReady)
                || !!document.querySelector('button[onclick="enterCohortFromMask()"]')
            );
        }, null, { timeout: 30000 });

        const input = page.locator('#entry-cohort-year');
        if (await input.count()) await input.fill(candidate);

        await page.evaluate(async () => {
            let cohortManagerReady = false;
            try {
                cohortManagerReady = !!window.CohortManager
                    && typeof window.CohortManager.addCohort === 'function';
            } catch (_) {
                cohortManagerReady = false;
            }
            if (typeof window.enterCohortFromMask === 'function' && cohortManagerReady) {
                await window.enterCohortFromMask();
                return;
            }
            document.querySelector('button[onclick="enterCohortFromMask()"]')?.click();
        });

        await waitForPageStability(page, 10000);
        const waitForMaskEntry = () => page.waitForFunction((expectedCohortId) => {
            const mask = document.getElementById('mode-mask');
            const app = document.getElementById('app');
            const overlay = document.getElementById('login-overlay');
            const overlayHidden = !overlay || getComputedStyle(overlay).display === 'none';
            const appVisible = !!app && getComputedStyle(app).display !== 'none' && !app.classList.contains('hidden');
            const cohortId = String(window.CURRENT_COHORT_ID || localStorage.getItem('CURRENT_COHORT_ID') || '').trim();
            const examId = String(localStorage.getItem('CURRENT_EXAM_ID') || '').trim();
            const rawDataLen = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
            const readyWorkspace = !!cohortId && !!examId && rawDataLen > 0;
            const maskHidden = !mask || getComputedStyle(mask).display === 'none';
            const normalizedExpected = String(expectedCohortId || '').trim();
            return overlayHidden && (
                (maskHidden && appVisible && !!cohortId && normalizedExpected && cohortId === normalizedExpected)
                || (appVisible && readyWorkspace && !!cohortId && normalizedExpected && cohortId === normalizedExpected)
            );
        }, candidate, { timeout: 60000 });
        try {
            await waitForMaskEntry();
        } catch (error) {
            const recovery = await attemptDataRecovery();
            trace(`mask recovery ${JSON.stringify(recovery)}`);
            try {
                await waitForMaskEntry();
            } catch (retryError) {
                const debugState = await readLoginState(page).catch(() => null);
                throw new Error(`${retryError.message}; recovery=${JSON.stringify(recovery)}; state=${JSON.stringify(debugState)}; firstError=${error.message}`);
            }
        }
    }, 4);

    return readLoginState(page);
}

async function login(page) {
    trace(`goto ${url}`);
    await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
    trace('waiting for shell entry');
    await withNavigationRetry(page, () => page.waitForFunction(() => {
        return document.getElementById('login-overlay')
            || document.getElementById('app')
            || document.getElementById('mode-mask');
    }, null, { timeout: 90000 }), 4);
    trace('shell entry found; checking modules/session');
    await page.waitForFunction(() => {
        const overlay = document.getElementById('login-overlay');
        const loginFormReady = !!document.getElementById('login-user')
            || !!document.querySelector('[data-login-open="school"]')
            || !!document.querySelector('.login-stage-primary-action');
        const appReady = window.__APP_MODULES_LOADED__ === true || !!sessionStorage.getItem('CURRENT_USER');
        return appReady || (!!overlay && loginFormReady);
    }, null, { timeout: 10000 }).catch(() => {});
    await waitForPageStability(page, 10000);

    let ready = await readLoginState(page);
    trace(`initial login state ${JSON.stringify(ready)}`);
    if (!isLoggedInShellReady(ready)) {
        trace('opening login modal');
        await ensureLoginWindowVisible(page);
        await page.fill('#login-user', user);
        await page.fill('#login-pass', pass);
        await selectSmokeLoginCohort(page, snapshotCohortYear);
        const submit = page.locator('#login-submit-button').first();
        if (await submit.count().catch(() => 0)) {
            await submit.click({ force: true });
        } else {
            await page.click('#login-submit-button', { force: true });
        }
    }

    try {
        trace('waiting for logged-in shell');
        await waitForLoggedInShell(page);
    } catch (error) {
        ready = await readLoginState(page).catch(() => null);
        throw new Error(`Login shell did not become ready: ${error.message}; state=${JSON.stringify(ready)}`);
    }

    trace('ensuring cohort is entered');
    await ensureCohortEntered(page);
    trace('waiting for RAW_DATA and SCHOOLS');
    await page.waitForFunction(() => {
        const rawDataLen = Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0;
        const schools = window.SCHOOLS ? Object.keys(window.SCHOOLS).length : 0;
        return rawDataLen > 0 && schools > 0;
    }, null, { timeout: 180000 });
    await page.waitForTimeout(1000);
    const finalState = await readLoginState(page).catch(() => null);
    trace(`login ready ${JSON.stringify(finalState)}`);
}

async function main() {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    if (traceEnabled) {
        page.on('console', (message) => {
            const text = message.text();
            if (text.includes('[calc-snapshot-page]')) trace(text);
        });
    }
    await login(page);

    trace('starting browser snapshot evaluate');
    const snapshot = await page.evaluate(async () => {
        const snapshotStep = (name) => console.log(`[calc-snapshot-page] ${name}`);
        snapshotStep('evaluate:start');
        const loadRuntimeSkill = async (skillId) => {
            if (!window.SystemRuntimeLoader || typeof window.SystemRuntimeLoader.load !== 'function') return false;
            try {
                await window.SystemRuntimeLoader.load(skillId);
                return true;
            } catch (_) {
                return false;
            }
        };
        const boundedSwitchTab = async (moduleId, timeout = 5000) => {
            if (typeof window.switchTab !== 'function') return false;
            try {
                await Promise.race([
                    Promise.resolve(window.switchTab(moduleId)),
                    new Promise((resolve) => setTimeout(() => resolve(false), timeout))
                ]);
            } catch (_) {
                return false;
            }
            return true;
        };
        await loadRuntimeSkill('county-analysis');
        snapshotStep('runtime:county-analysis');
        await boundedSwitchTab('county-analysis');
        await window.CountyAnalysisRuntime?.ensureTeacherContextForCountyAnalysis?.(true);
        window.renderCountyAnalysis?.('county-teacher-portrait');
        const getTeacherRoot = () => document.querySelector('#county-teacher-portrait .county-analysis-root')
            || document.getElementById('county-analysis-root')
            || document.querySelector('#county-analysis .county-analysis-root');
        const deadline = Date.now() + 10000;
        while (
            Date.now() < deadline
            && (!getTeacherRoot() || !getTeacherRoot().querySelector('.county-teacher-own-row'))
        ) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            window.renderCountyAnalysis?.('county-teacher-portrait');
        }
        snapshotStep('render:county-teacher');
        await loadRuntimeSkill('student-compare');
        snapshotStep('runtime:student-compare');
        await boundedSwitchTab('student-details');
        window.renderStudentDetails?.();
        const studentDeadline = Date.now() + 10000;
        while (
            Date.now() < studentDeadline
            && !Array.from(document.querySelectorAll('#student-details thead th')).some((th) => th.innerText.trim() === '五科总分')
        ) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            window.renderStudentDetails?.();
        }
        snapshotStep('render:student-details');
        await loadRuntimeSkill('teaching-management');
        await loadRuntimeSkill('teacher-analysis');
        snapshotStep('runtime:teaching-management/teacher-analysis');
        const ensureTeacherMapForArchiveExam = async () => {
            const archiveMeta = (typeof window.readArchiveMeta === 'function' ? window.readArchiveMeta() : window.ARCHIVE_META) || {};
            const year = String(archiveMeta.year || '').trim();
            const term = String(archiveMeta.term || '').trim();
            if (!year || !term) return { ok: false, reason: 'archive-meta-missing' };
            const termId = typeof window.buildTeacherTermId === 'function'
                ? window.buildTeacherTermId(archiveMeta)
                : `${year}_${term}${archiveMeta.grade ? '_' + archiveMeta.grade : ''}`;
            if (!termId) return { ok: false, reason: 'term-id-missing' };
            const teacherArea = document.getElementById('dm-teacher-area');
            const previousTeacherAreaDisplay = teacherArea ? teacherArea.style.display : '';
            try {
                if (teacherArea) teacherArea.style.display = 'none';
                if (typeof window.syncTeacherTermStorage === 'function') {
                    window.syncTeacherTermStorage(termId);
                } else {
                    window.CURRENT_TEACHER_TERM_ID = termId;
                    localStorage.setItem('CURRENT_TEACHER_TERM_ID', termId);
                }
                const termSelect = document.getElementById('dm-teacher-term-select');
                if (termSelect) termSelect.value = termId;
                const localResolved = typeof window.resolveTeacherHistoryEntry === 'function'
                    ? window.resolveTeacherHistoryEntry(termId)
                    : null;
                if (localResolved?.map && Object.keys(localResolved.map).length > 0) {
                    if (typeof window.setTeacherMap === 'function') window.setTeacherMap(JSON.parse(JSON.stringify(localResolved.map || {})));
                    if (typeof window.setTeacherSchoolMap === 'function') window.setTeacherSchoolMap(JSON.parse(JSON.stringify(localResolved.schoolMap || {})));
                    return { ok: true, source: 'local', termId, count: Object.keys(localResolved.map || {}).length };
                }
                if (window.CloudManager && typeof window.CloudManager.loadTeachers === 'function') {
                    const ok = await Promise.race([
                        Promise.resolve(window.CloudManager.loadTeachers({ background: true, toast: false, blocking: false, force: true })),
                        new Promise((resolve) => setTimeout(() => resolve(false), 30000))
                    ]);
                    return {
                        ok: !!ok && Object.keys(window.TEACHER_MAP || {}).length > 0,
                        source: ok ? 'cloud' : 'cloud-miss',
                        termId,
                        count: Object.keys(window.TEACHER_MAP || {}).length
                    };
                }
                return { ok: false, reason: 'cloud-manager-missing', termId };
            } finally {
                if (teacherArea) teacherArea.style.display = previousTeacherAreaDisplay;
            }
        };
        const teacherMapRestore = await ensureTeacherMapForArchiveExam();
        snapshotStep(`teacher-map-restore:${teacherMapRestore.source || teacherMapRestore.reason || 'unknown'}:${teacherMapRestore.count || 0}`);
        await boundedSwitchTab('teacher-analysis');
        window.TeachingManagementModulesRuntime?.relocateTeacherBlocks?.();
        await boundedSwitchTab('teacher-township-ranking');
        window.TeachingManagementModulesRuntime?.relocateTeacherBlocks?.();
        window.analyzeTeachers?.();
        window.calculateTeacherTownshipRanking?.();
        window.renderTeacherTownshipRanking?.();
        const teacherRankDeadline = Date.now() + 10000;
        while (
            Date.now() < teacherRankDeadline
            && !document.querySelector('#teacher-township-ranking-container tbody tr')
        ) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            window.calculateTeacherTownshipRanking?.();
            window.renderTeacherTownshipRanking?.();
        }
        snapshotStep('render:teacher-township-ranking');
        await boundedSwitchTab('county-teacher-portrait');
        await window.CountyAnalysisRuntime?.ensureTeacherContextForCountyAnalysis?.(true);
        window.renderCountyAnalysis?.('county-teacher-portrait');
        const countyTeacherDeadline = Date.now() + 10000;
        while (
            Date.now() < countyTeacherDeadline
            && (getTeacherRoot()?.querySelectorAll('.county-teacher-rank-table tbody tr').length || 0) < 80
        ) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            window.renderCountyAnalysis?.('county-teacher-portrait');
        }
        snapshotStep('render:county-teacher-with-teacher-map');
        await window.ensureTeacherCompareRuntimeLoaded?.().catch(() => {});
        await loadRuntimeSkill('progress-analysis');
        await loadRuntimeSkill('town-submodule-compare');
        snapshotStep('runtime:progress-analysis/town-submodule-compare');
        // Wait until the compare-selectors probe functions are actually on window before
        // sampling compareSchoolAliasDefaultPolicy. resolveCompareSchoolOption ships in the
        // DEFERRED_APP_MODULES bundle (compare-selectors-runtime.js), which auto-loads at boot
        // and fires `school:deferred-vendors-ready` when done; progressResolveSchoolOption /
        // resolveTownSubmoduleDefaultSchool come from the demand skills loaded just above — the
        // skill-load promise can resolve before the injected <script> executes and registers the
        // globals. Poll (re-triggering the demand loads) until all three exist, so the probe never
        // races the loads. Prevents the flaky `available:false` assertion.
        const compareSelectorProbeReady = () => (
            typeof window.resolveCompareSchoolOption === 'function'
            && typeof window.progressResolveSchoolOption === 'function'
            && typeof window.resolveTownSubmoduleDefaultSchool === 'function'
        );
        const compareSelectorDeadline = Date.now() + 15000;
        while (Date.now() < compareSelectorDeadline && !compareSelectorProbeReady()) {
            // resolveCompareSchoolOption rides the deferred app-module bundle (auto-loading at
            // boot) — just wait for it below. Re-trigger the two demand skills in case their
            // first load resolved before the script executed.
            if (typeof window.progressResolveSchoolOption !== 'function') await loadRuntimeSkill('progress-analysis');
            if (typeof window.resolveTownSubmoduleDefaultSchool !== 'function') await loadRuntimeSkill('town-submodule-compare');
            if (compareSelectorProbeReady()) break;
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
        snapshotStep(`compare-selector-probe-ready:${compareSelectorProbeReady()}`);

        const toNumber = (value, fallback = 0) => {
            const number = Number(value);
            return Number.isFinite(number) ? number : fallback;
        };
        const parseFirstNumber = (value) => {
            const match = String(value ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
            return match ? Number(match[0]) : null;
        };
        const nearlyEqual = (left, right, tolerance = 0.02) => (
            Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= tolerance
        );
        const buildTownshipSchoolMatcher = () => {
            const allSchoolNames = Object.keys(window.SCHOOLS || {});
            const hasHelper = typeof window.getTownshipManagedSchoolNames === 'function';
            const townshipSet = new Set(
                hasHelper
                    ? window.getTownshipManagedSchoolNames(allSchoolNames).map((name) => String(name || '').trim())
                    : allSchoolNames.map((name) => String(name || '').trim())
            );
            const schoolEligibilityCache = new Map();
            return (schoolName) => {
                const normalizedName = String(schoolName || '').trim();
                if (schoolEligibilityCache.has(normalizedName)) return schoolEligibilityCache.get(normalizedName);
                let matched = true;
                if (!hasHelper) return true;
                if (typeof window.isTownshipManagedSchool === 'function') {
                    matched = window.isTownshipManagedSchool(normalizedName, allSchoolNames);
                } else {
                    matched = townshipSet.has(normalizedName);
                }
                schoolEligibilityCache.set(normalizedName, matched);
                return matched;
            };
        };
        const isTownshipSchoolName = buildTownshipSchoolMatcher();
        const teacherTownshipSubjects = typeof window.getTeacherAnalysisDisplaySubjects === 'function'
            ? window.getTeacherAnalysisDisplaySubjects()
            : (window.SUBJECTS || []);
        const buildIndependentTeacherTownshipRows = () => {
            const rows = [];
            teacherTownshipSubjects.forEach((subject) => {
                const rankingData = [];
                Object.keys(window.TEACHER_STATS || {}).forEach((teacherName) => {
                    const data = window.TEACHER_STATS?.[teacherName]?.[subject];
                    if (!data) return;
                    rankingData.push({
                        subject,
                        name: teacherName,
                        type: 'teacher',
                        avg: toNumber(data.avg),
                        excellentRate: toNumber(data.excellentRate),
                        passRate: toNumber(data.passRate),
                        studentCount: toNumber(data.studentCount)
                    });
                });
                Object.keys(window.SCHOOLS || {}).forEach((schoolName) => {
                    const metrics = window.SCHOOLS?.[schoolName]?.metrics?.[subject];
                    if (!metrics || window.sameAppSchoolName(schoolName, window.MY_SCHOOL) || !isTownshipSchoolName(schoolName)) return;
                    rankingData.push({
                        subject,
                        name: schoolName,
                        type: 'school',
                        avg: toNumber(metrics.avg),
                        excellentRate: toNumber(metrics.excRate),
                        passRate: toNumber(metrics.passRate),
                        studentCount: toNumber(metrics.count)
                    });
                });
                // 九年级政治是中考整理表的独立展示项，不存在于正式 SCHOOLS.metrics。
                // 同步逻辑提前加载该参考后，渲染表会追加它的各校行；快照的独立口径
                // 必须使用同一来源，不能把它误判为多出的正式学科数据。
                if (subject === '政治') {
                    const referenceSchools = window.Grade9PoliticsReferenceRuntime?.getSummary?.()?.referenceSchools || [];
                    referenceSchools.forEach((school) => {
                        const name = String(school?.name || '').trim();
                        const metrics = school?.metrics || {};
                        if (!name || window.sameAppSchoolName(name, window.MY_SCHOOL) || !isTownshipSchoolName(name)) return;
                        if (rankingData.some((item) => item.type === 'school' && window.sameAppSchoolName(item.name, name))) return;
                        rankingData.push({
                            subject,
                            name,
                            type: 'school',
                            avg: toNumber(metrics.avg),
                            excellentRate: toNumber(metrics.excRate),
                            passRate: toNumber(metrics.passRate),
                            studentCount: toNumber(metrics.count)
                        });
                    });
                }
                rankingData.sort((left, right) => right.avg - left.avg);
                rankingData.forEach((item, index) => { item.rankAvg = index + 1; });
                rankingData.sort((left, right) => right.excellentRate - left.excellentRate);
                rankingData.forEach((item, index) => { item.rankExc = index + 1; });
                rankingData.sort((left, right) => right.passRate - left.passRate);
                rankingData.forEach((item, index) => { item.rankPass = index + 1; });
                rankingData.sort((left, right) => right.avg - left.avg);
                rows.push(...rankingData);
            });
            return rows;
        };
        const readTeacherTownshipDomRows = () => {
            const container = document.getElementById('teacher-township-ranking-container');
            return Array.from(container?.querySelectorAll('.analysis-anchor-panel') || []).flatMap((panel) => {
                const heading = String(panel.querySelector('.analysis-section-head > span')?.textContent || '').trim();
                const subject = heading
                    .replace(/\s*教师乡镇排名\s*$/, '')
                    .trim()
                    // 发布前快照先跑线上旧版；部署后跑新版，二者都要能归一为“政治”。
                    .replace(/（(?:中考整理表参考|二模参考|参考二模数据)）$/, '')
                    .trim();
                return Array.from(panel.querySelectorAll('tbody tr')).map((row) => {
                    const cells = Array.from(row.cells || []);
                    return {
                        subject,
                        name: String(cells[0]?.textContent || '').trim(),
                        type: String(cells[1]?.textContent || '').includes('教师') ? 'teacher' : 'school',
                        avg: parseFirstNumber(cells[2]?.textContent),
                        avgComparison: parseFirstNumber(cells[3]?.textContent),
                        rankAvg: parseFirstNumber(cells[4]?.textContent),
                        excellentPercent: parseFirstNumber(cells[5]?.textContent),
                        excellentComparison: parseFirstNumber(cells[6]?.textContent),
                        rankExc: parseFirstNumber(cells[7]?.textContent),
                        passPercent: parseFirstNumber(cells[8]?.textContent),
                        passComparison: parseFirstNumber(cells[9]?.textContent),
                        rankPass: parseFirstNumber(cells[10]?.textContent)
                    };
                });
            });
        };
        const expectedTownshipRows = buildIndependentTeacherTownshipRows();
        let renderedTownshipRows = readTeacherTownshipDomRows();
        let renderedTownshipRowMap = new Map(renderedTownshipRows.map((row) => [`${row.subject}::${row.type}::${row.name}`, row]));
        // Grade-9 politics reference hydration may atomically replace this
        // object while the snapshot is running. Always use the current object
        // that the immediately preceding ranking render used, not a stale
        // reference captured before that refresh.
        const getTownshipAverages = () => window.TEACHER_TOWNSHIP_AVERAGES || {};
        const calcBenchmarkDelta = (value, benchmark) => {
            if (!Number.isFinite(value) || !Number.isFinite(benchmark) || Math.abs(benchmark) < 1e-9) return null;
            return ((value - benchmark) / benchmark) * 100;
        };
        const compareTownshipRow = (expected) => {
            const rendered = renderedTownshipRowMap.get(`${expected.subject}::${expected.type}::${expected.name}`);
            if (!rendered) return { key: `${expected.subject}::${expected.type}::${expected.name}`, reason: 'missing-rendered-row' };
            const townshipAverages = getTownshipAverages();
            const avgBenchmark = toNumber(townshipAverages?.[expected.subject]?.avg, NaN);
            const excBenchmark = toNumber(townshipAverages?.[expected.subject]?.excRate, NaN);
            const passBenchmark = toNumber(townshipAverages?.[expected.subject]?.passRate, NaN);
            const expectedAvgComparison = calcBenchmarkDelta(expected.avg, avgBenchmark);
            const expectedExcComparison = calcBenchmarkDelta(expected.excellentRate, excBenchmark);
            const expectedPassComparison = calcBenchmarkDelta(expected.passRate, passBenchmark);
            const mismatches = [];
            if (!nearlyEqual(rendered.avg, Number(expected.avg.toFixed(2)))) mismatches.push('avg');
            if (rendered.rankAvg !== expected.rankAvg) mismatches.push('rankAvg');
            if (!nearlyEqual(rendered.excellentPercent, Number((expected.excellentRate * 100).toFixed(2)))) mismatches.push('excellentPercent');
            if (rendered.rankExc !== expected.rankExc) mismatches.push('rankExc');
            if (!nearlyEqual(rendered.passPercent, Number((expected.passRate * 100).toFixed(2)))) mismatches.push('passPercent');
            if (rendered.rankPass !== expected.rankPass) mismatches.push('rankPass');
            if (expectedAvgComparison !== null && !nearlyEqual(rendered.avgComparison, Number(expectedAvgComparison.toFixed(2)))) mismatches.push('avgComparison');
            if (expectedExcComparison !== null && !nearlyEqual(rendered.excellentComparison, Number(expectedExcComparison.toFixed(2)))) mismatches.push('excellentComparison');
            if (expectedPassComparison !== null && !nearlyEqual(rendered.passComparison, Number(expectedPassComparison.toFixed(2)))) mismatches.push('passComparison');
            return mismatches.length ? {
                key: `${expected.subject}::${expected.type}::${expected.name}`,
                mismatches,
                rendered,
                expected: {
                    ...expected,
                    avgComparison: expectedAvgComparison === null ? null : Number(expectedAvgComparison.toFixed(2)),
                    excellentComparison: expectedExcComparison === null ? null : Number(expectedExcComparison.toFixed(2)),
                    passComparison: expectedPassComparison === null ? null : Number(expectedPassComparison.toFixed(2))
                }
            } : null;
        };
        let teacherTownshipValueMismatches = expectedTownshipRows
            .filter((row) => row.type === 'teacher')
            .map(compareTownshipRow)
            .filter(Boolean);
        snapshotStep('check:teacher-township-independent');
        const townshipAverageChecks = teacherTownshipSubjects.map((subject) => {
            let count = 0;
            let total = 0;
            (window.RAW_DATA || []).forEach((row) => {
                const schoolName = String(row?.school || '').trim();
                const score = toNumber(row?.scores?.[subject], NaN);
                if (!Number.isFinite(score) || (schoolName && !isTownshipSchoolName(schoolName))) return;
                count += 1;
                total += score;
            });
            const avg = count ? total / count : 0;
            const renderedAverage = getTownshipAverages()?.[subject] || {};
            return {
                subject,
                rawCount: count,
                renderedCount: toNumber(renderedAverage.count),
                avg,
                renderedAvg: toNumber(renderedAverage.avg),
                countMatches: count === toNumber(renderedAverage.count),
                avgMatches: nearlyEqual(toNumber(renderedAverage.avg), avg, 0.0001)
            };
        });
        const townshipAverageMismatches = townshipAverageChecks.filter((item) => !item.countMatches || !item.avgMatches);
        snapshotStep('check:teacher-township-averages');
        await boundedSwitchTab('marginal-push');
        if (typeof window.updateMpSchoolSelect === 'function') window.updateMpSchoolSelect();
        const marginalResult = (() => {
            const schoolSelect = document.getElementById('mpSchoolSelect');
            const subjectSelect = document.getElementById('mpSubjectSelect');
            const gapInput = document.getElementById('mpGap');
            const typeSelect = document.getElementById('mpType');
            const schools = Array.from(schoolSelect?.options || []).map((option) => option.value).filter(Boolean);
            let result = null;
            for (const school of schools) {
                schoolSelect.value = school;
                window.updateMpClassSelect?.();
                if (subjectSelect) subjectSelect.value = 'ALL';
                if (typeSelect) typeSelect.value = 'both';
                for (const gap of [5, 10, 20, 999]) {
                    if (gapInput) gapInput.value = String(gap);
                    result = typeof window.generateMarginalTickets === 'function'
                        ? window.generateMarginalTickets()
                        : null;
                    if (Number(result?.count || 0) > 0) return result;
                }
            }
            return result;
        })();
        const marginalRows = typeof MP_DATA_CACHE !== 'undefined' && Array.isArray(MP_DATA_CACHE)
            ? MP_DATA_CACHE
            : (Array.isArray(window.MP_DATA_CACHE) ? window.MP_DATA_CACHE : []);
        const marginalValues = marginalRows.flatMap((row) => [row.score, row.target, row.diff]);
        snapshotStep('check:marginal-push');
        await boundedSwitchTab('seat-adjustment');
        if (typeof window.updateSeatAdjSelects === 'function') window.updateSeatAdjSelects();
        const seatAdjustmentResult = (() => {
            const schoolSelect = document.getElementById('seatAdjSchoolSelect');
            const classSelect = document.getElementById('seatAdjClassSelect');
            const groupsInput = document.getElementById('seatAdjGroups');
            const colsInput = document.getElementById('seatAdjCols');
            const strategySelect = document.getElementById('seatAdjStrategy');
            const schools = Array.from(schoolSelect?.options || []).map((option) => option.value).filter(Boolean);
            let result = null;
            for (const school of schools) {
                schoolSelect.value = school;
                window.updateSeatAdjSelects?.();
                const classes = Array.from(classSelect?.options || []).map((option) => option.value).filter(Boolean);
                for (const className of classes) {
                    classSelect.value = className;
                    window.updateConstraintWidgetsContext?.('adj');
                    if (groupsInput) groupsInput.value = '2';
                    if (colsInput) colsInput.value = '4';
                    if (strategySelect) strategySelect.value = 'conversion';
                    result = typeof window.generateSeatSuggestions === 'function'
                        ? window.generateSeatSuggestions()
                        : null;
                    if (Number(result?.count || 0) > 0) return result;
                }
            }
            return result;
        })();
        const seatAdjustmentDeskCount = document.querySelectorAll('#seat-adj-container .desk:not(.desk-empty)').length;
        snapshotStep('check:seat-adjustment');
        // Cohort volatility is meaningful only after the history archive is
        // hydrated. The entry path intentionally restores just the latest exam
        // first, so make this test's history prerequisite explicit instead of
        // racing a background prefetch.
        const cohortHistorySync = (window.CloudManager && typeof window.CloudManager.fetchCohortExamsToLocal === 'function')
            ? await Promise.race([
                Promise.resolve(window.CloudManager.fetchCohortExamsToLocal(window.CURRENT_COHORT_ID, {
                    force: true,
                    latestOnly: false,
                    minCount: 4,
                    refreshSelectors: false
                })),
                new Promise((resolve) => setTimeout(() => resolve({ success: false, timedOut: true }), 45000))
            ])
            : { success: false, unavailable: true };
        await boundedSwitchTab('cohort-growth');
        window.CohortGrowth?.updateScopeControls?.();
        const cohortGrowthScope = {
            school: document.getElementById('cgSchoolSelect')?.value || 'ALL',
            className: document.getElementById('cgClassSelect')?.value || 'ALL'
        };
        const cohortGrowthResult = typeof window.CohortGrowth?.compute === 'function'
            ? window.CohortGrowth.compute()
            : { volatility: [], growth: [] };
        const cohortGrowthAllResult = typeof window.CohortGrowth?.compute === 'function'
            ? window.CohortGrowth.compute({ school: 'ALL', className: 'ALL' })
            : { volatility: [], growth: [] };
        const cohortIdentityCounts = new Map();
        const cohortNameSchoolCounts = new Map();
        const cohortIdSchoolCounts = new Map();
        Object.values(window.COHORT_DB?.exams || {}).forEach((exam) => {
            (Array.isArray(exam?.data) ? exam.data : []).forEach((student) => {
                const key = typeof window.CohortGrowth?.getStudentKey === 'function'
                    ? window.CohortGrowth.getStudentKey(student)
                    : '';
                if (key) cohortIdentityCounts.set(key, Number(cohortIdentityCounts.get(key) || 0) + 1);
                const nameSchoolKey = `${String(student?.school || '').trim()}|${String(student?.name || '').trim()}`;
                if (nameSchoolKey !== '|') {
                    cohortNameSchoolCounts.set(nameSchoolKey, Number(cohortNameSchoolCounts.get(nameSchoolKey) || 0) + 1);
                }
                const studentId = String(student?.studentId || student?.id || student?.examNo || '').trim();
                const idSchoolKey = `${String(student?.school || '').trim()}|${studentId}`;
                if (studentId && studentId !== '-' && idSchoolKey !== '|') {
                    cohortIdSchoolCounts.set(idSchoolKey, Number(cohortIdSchoolCounts.get(idSchoolKey) || 0) + 1);
                }
            });
        });
        const cohortGrowthValues = [
            ...(cohortGrowthResult.volatility || []).flatMap((row) => [row.count, row.sigma]),
            ...(cohortGrowthResult.growth || []).flatMap((row) => [row.start, row.end, row.delta])
        ];
        snapshotStep('check:cohort-growth');
        await boundedSwitchTab('teacher-township-ranking');
        window.calculateTeacherTownshipRanking?.();
        window.renderTeacherTownshipRanking?.();
        renderedTownshipRows = readTeacherTownshipDomRows();
        renderedTownshipRowMap = new Map(renderedTownshipRows.map((row) => [`${row.subject}::${row.type}::${row.name}`, row]));
        teacherTownshipValueMismatches = expectedTownshipRows
            .filter((row) => row.type === 'teacher')
            .map(compareTownshipRow)
            .filter(Boolean);
        snapshotStep('check:teacher-township-rerender');

        // The performance runtime may release inactive county DOM while the
        // snapshot exercises later modules. Re-enter and render immediately
        // before reading the county rows so this assertion measures the live
        // calculation result instead of a legitimately reclaimed subtree.
        await boundedSwitchTab('county-teacher-portrait');
        await window.CountyAnalysisRuntime?.ensureTeacherContextForCountyAnalysis?.(true);
        window.renderCountyAnalysis?.('county-teacher-portrait');
        const finalCountyTeacherDeadline = Date.now() + 10000;
        while (
            Date.now() < finalCountyTeacherDeadline
            && (getTeacherRoot()?.querySelectorAll('.county-teacher-rank-table tbody tr').length || 0) < 80
        ) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            window.renderCountyAnalysis?.('county-teacher-portrait');
        }
        const teacherRoot = getTeacherRoot();
        const studentSection = document.getElementById('student-details');
        const teacherRankSection = document.getElementById('teacher-township-ranking-container');
        const teacherTownshipComparisonCells = teacherRankSection
            ? Array.from(teacherRankSection.querySelectorAll('td[data-label="与镇均比"]')).map((cell) => cell.textContent.trim()).filter(Boolean)
            : [];
        const teacherTownshipRenderDebug = teacherRankSection ? {
            htmlLength: teacherRankSection.innerHTML.length,
            tableCount: teacherRankSection.querySelectorAll('table').length,
            rowCount: teacherRankSection.querySelectorAll('tbody tr').length,
            labeledCellCount: teacherRankSection.querySelectorAll('td[data-label]').length,
            textSample: teacherRankSection.textContent.trim().slice(0, 200)
        } : { missing: true };
        const headers = studentSection
            ? Array.from(studentSection.querySelectorAll('thead th')).map((th) => th.innerText.trim()).filter(Boolean)
            : [];
        const policySubjects = ['语文', '数学', '英语', '历史', '地理', '生物', '政治', '物理', '化学'];
        const readFullScorePolicy = (grade) => Object.fromEntries(policySubjects.map((subject) => [
            subject,
            window.AnalyticsKernel?.getSubjectFullScore?.(subject, { grade }) ?? null
        ]));
        const subjectFullScorePolicy = Object.fromEntries([6, 7, 8, 9].map((grade) => [grade, readFullScorePolicy(grade)]));
        const currentSubjectFullScores = Object.fromEntries((window.SUBJECTS || []).map((subject) => [
            subject,
            window.AnalyticsKernel?.getSubjectFullScore?.(subject, { config: window.CONFIG }) ?? null
        ]));
        snapshotStep('policy:subject-full-score');
        const blankSubjectScorePolicy = (() => {
            if (typeof window.parseRows !== 'function'
                || typeof window.readRawData !== 'function'
                || typeof window.setRawData !== 'function'
                || typeof window.readSchools !== 'function'
                || typeof window.setSchools !== 'function'
                || typeof window.readSubjects !== 'function'
                || typeof window.setSubjects !== 'function'
                || typeof window.readConfigState !== 'function'
                || typeof window.setConfigState !== 'function') {
                return { available: false };
            }
            const previousRawData = window.readRawData();
            const previousSchools = window.readSchools();
            const previousSubjects = window.readSubjects();
            const previousConfig = window.readConfigState();
            try {
                window.setRawData([]);
                window.setSchools({});
                window.setSubjects([]);
                window.setConfigState({ ...(previousConfig || {}), name: '6年级', analysisSubs: 'auto', totalSubs: 'auto' });
                window.parseRows([
                    ['学校', '班级', '姓名', '语文', '数学', '英语'],
                    ['测试学校', '6.10班', '空白数学', 120, '', 118],
                    ['测试学校', '6.10班', '完整学生', 121, 119, 117],
                    ['', '', '', '', '', '']
                ], '测试学校');
                const rows = window.readRawData();
                const blankRow = rows.find((student) => String(student?.name || '') === '空白数学');
                const fullRow = rows.find((student) => String(student?.name || '') === '完整学生');
                return {
                    available: true,
                    rowCount: rows.length,
                    blankMath: blankRow?.scores?.数学,
                    blankSubjects: blankRow?.blankScoreSubjects || [],
                    blankAuditSubjects: typeof window.getStudentZeroScoreAuditSubjects === 'function'
                        ? window.getStudentZeroScoreAuditSubjects(blankRow, ['语文', '数学', '英语']).allSubjects
                        : [],
                    blankTotal: blankRow?.total,
                    blankClass: blankRow?.class,
                    fullMath: fullRow?.scores?.数学,
                    fullTotal: fullRow?.total,
                    generatedNameRows: rows.filter((student) => /^考生/.test(String(student?.name || ''))).length
                };
            } finally {
                window.setRawData(previousRawData);
                window.setSchools(previousSchools);
                window.setSubjects(previousSubjects);
                window.setConfigState(previousConfig);
            }
        })();
        snapshotStep('policy:blank-subject-score');
        const classSchoolIsolationPolicy = (() => {
            if (typeof window.calculateClassRanksOnly !== 'function'
                || typeof window.getClassSchoolMapForAllData !== 'function'
                || typeof window.readRawData !== 'function'
                || typeof window.setRawData !== 'function'
                || typeof window.readSchools !== 'function'
                || typeof window.setSchools !== 'function'
                || typeof window.readSubjects !== 'function'
                || typeof window.setSubjects !== 'function'
                || typeof window.readTeacherSchoolMap !== 'function'
                || typeof window.setTeacherSchoolMap !== 'function') {
                return { available: false };
            }
            const previousRawData = window.readRawData();
            const previousSchools = window.readSchools();
            const previousSubjects = window.readSubjects();
            const previousTeacherSchoolMap = window.readTeacherSchoolMap();
            const rows = [
                { school: '甲校', class: '9.1', name: '甲校高分', total: 120, scores: { 数学: 120 }, ranks: { total: {}, 数学: {} } },
                { school: '甲校', class: '9.1', name: '甲校低分', total: 90, scores: { 数学: 90 }, ranks: { total: {}, 数学: {} } },
                { school: '乙校', class: '9.1', name: '乙校高分', total: 150, scores: { 数学: 150 }, ranks: { total: {}, 数学: {} } }
            ];
            try {
                window.setRawData(rows);
                window.setSchools({
                    甲校: { name: '甲校', students: rows.filter((row) => row.school === '甲校'), metrics: {}, rankings: {} },
                    乙校: { name: '乙校', students: rows.filter((row) => row.school === '乙校'), metrics: {}, rankings: {} }
                });
                window.setSubjects(['数学']);
                window.setTeacherSchoolMap({});
                window.calculateClassRanksOnly();
                const inferredMap = window.getClassSchoolMapForAllData();
                const hasAmbiguousClassMap = Object.prototype.hasOwnProperty.call(inferredMap || {}, '9.1');
                window.setTeacherSchoolMap({ '9.1_数学': '乙校' });
                const explicitMap = window.getClassSchoolMapForAllData();
                return {
                    available: true,
                    aHighClassRank: rows[0].ranks?.total?.class,
                    aLowClassRank: rows[1].ranks?.total?.class,
                    bHighClassRank: rows[2].ranks?.total?.class,
                    aHighMathRank: rows[0].ranks?.数学?.class,
                    bHighMathRank: rows[2].ranks?.数学?.class,
                    ambiguousClassSchool: hasAmbiguousClassMap ? inferredMap['9.1'] : null,
                    explicitClassSchool: explicitMap?.['9.1'] || null
                };
            } finally {
                window.setRawData(previousRawData);
                window.setSchools(previousSchools);
                window.setSubjects(previousSubjects);
                window.setTeacherSchoolMap(previousTeacherSchoolMap);
            }
        })();
        snapshotStep('policy:class-school-isolation');
        const analyticsKernelSchoolAliasPolicy = (() => {
            if (!window.AnalyticsKernel || typeof window.AnalyticsKernel.buildSnapshot !== 'function'
                || typeof window.readRawData !== 'function'
                || typeof window.setRawData !== 'function'
                || typeof window.readSchools !== 'function'
                || typeof window.setSchools !== 'function'
                || typeof window.readSubjects !== 'function'
                || typeof window.setSubjects !== 'function'
                || typeof window.readTeacherMap !== 'function'
                || typeof window.setTeacherMap !== 'function'
                || typeof window.readTeacherSchoolMap !== 'function'
                || typeof window.setTeacherSchoolMap !== 'function') {
                return { available: false };
            }
            const previousRawData = window.readRawData();
            const previousSchools = window.readSchools();
            const previousSubjects = window.readSubjects();
            const previousTeacherMap = window.readTeacherMap();
            const previousTeacherSchoolMap = window.readTeacherSchoolMap();
            const previousSchool = typeof window.readCurrentSchool === 'function'
                ? window.readCurrentSchool()
                : String(window.MY_SCHOOL || '');
            const previousSameSchool = window.areSchoolNamesEquivalent;
            const rows = [
                { school: '甲校', class: '9.1', name: '甲一', scores: { 数学: 90 } },
                { school: '甲校别名', class: '9.1', name: '甲二', scores: { 数学: 80 } },
                { school: '乙校', class: '9.2', name: '乙一', scores: { 数学: 100 } }
            ];
            const normalizeAliasSchool = (value) => String(value || '').trim().replace(/别名/g, '');
            try {
                window.areSchoolNamesEquivalent = (left, right) => (
                    normalizeAliasSchool(left) === normalizeAliasSchool(right)
                    || (typeof previousSameSchool === 'function' && previousSameSchool(left, right))
                );
                if (typeof window.writeCurrentSchool === 'function') window.writeCurrentSchool('甲校别名');
                else window.MY_SCHOOL = '甲校别名';
                window.setRawData(rows);
                window.setSchools({});
                window.setSubjects(['数学']);
                window.setTeacherMap({
                    '9.1_数学': '甲校教师',
                    '9.2_数学': '乙校教师'
                });
                window.setTeacherSchoolMap({
                    '9.1_数学': '甲校',
                    '9.2_数学': '乙校'
                });
                window.AnalyticsKernel.invalidate?.();
                const snapshot = window.AnalyticsKernel.buildSnapshot({ force: true });
                const stats = snapshot.teacherStats || {};
                const local = stats['甲校教师']?.数学 || null;
                return {
                    available: true,
                    teacherSchoolName: snapshot.teacherSchoolName,
                    teacherNames: Object.keys(stats).sort(),
                    localStudentCount: Number(local?.studentCount || 0),
                    localAvg: Number(local?.avg || 0),
                    containsForeignTeacher: !!stats['乙校教师']
                };
            } finally {
                window.areSchoolNamesEquivalent = previousSameSchool;
                if (typeof window.writeCurrentSchool === 'function') window.writeCurrentSchool(previousSchool);
                else window.MY_SCHOOL = previousSchool;
                window.setRawData(previousRawData);
                window.setSchools(previousSchools);
                window.setSubjects(previousSubjects);
                window.setTeacherMap(previousTeacherMap);
                window.setTeacherSchoolMap(previousTeacherSchoolMap);
                window.AnalyticsKernel.invalidate?.();
            }
        })();
        snapshotStep('policy:analytics-kernel-school-alias');
        const teacherCompareSchoolIsolationPolicy = (() => {
            if (typeof window.buildTeacherStatsForExam !== 'function') return { available: false };
            const previousTeacherMap = typeof window.readTeacherMap === 'function'
                ? window.readTeacherMap()
                : (window.TEACHER_MAP || {});
            const previousTeacherSchoolMap = typeof window.readTeacherSchoolMap === 'function'
                ? window.readTeacherSchoolMap()
                : (window.TEACHER_SCHOOL_MAP || {});
            const applyTeacherMaps = (teacherMap, teacherSchoolMap) => {
                if (typeof window.setTeacherMap === 'function') window.setTeacherMap(teacherMap);
                else window.TEACHER_MAP = teacherMap;
                if (typeof window.setTeacherSchoolMap === 'function') window.setTeacherSchoolMap(teacherSchoolMap);
                else window.TEACHER_SCHOOL_MAP = teacherSchoolMap;
            };
            const rows = [
                { school: '甲校', class: '9.1', name: '甲一', scores: { 数学: 100 } },
                { school: '甲校', class: '9.1', name: '甲二', scores: { 数学: 80 } },
                { school: '甲校', class: '9.2', name: '甲三', scores: { 数学: 70 } },
                { school: '乙校', class: '9.1', name: '乙一', scores: { 数学: 95 } }
            ];
            try {
                applyTeacherMaps(
                    {
                        '9.1_数学': '乙校教师',
                        '9.2_数学': '甲校教师'
                    },
                    {
                        '9.1_数学': '乙校',
                        '9.2_数学': '甲校'
                    }
                );
                const stats = window.buildTeacherStatsForExam(rows, '甲校', '数学');
                const teacherNames = stats.map((item) => item.teacher).sort();
                const local = stats.find((item) => item.teacher === '甲校教师') || null;
                const foreign = stats.find((item) => item.teacher === '乙校教师') || null;
                return {
                    available: true,
                    teacherNames,
                    containsForeignTeacher: !!foreign,
                    localStudentCount: Number(local?.studentCount || 0),
                    foreignStudentCount: Number(foreign?.studentCount || 0)
                };
            } finally {
                applyTeacherMaps(previousTeacherMap, previousTeacherSchoolMap);
            }
        })();
        snapshotStep('policy:teacher-compare-school-isolation');
        const compareSchoolAliasDefaultPolicy = (() => {
            if (typeof window.resolveCompareSchoolOption !== 'function'
                || typeof window.progressResolveSchoolOption !== 'function'
                || typeof window.resolveTownSubmoduleDefaultSchool !== 'function') {
                return { available: false };
            }
            const previousSameSchool = window.areSchoolNamesEquivalent;
            const normalizeAliasSchool = (value) => String(value || '').trim().replace(/别名/g, '');
            try {
                window.areSchoolNamesEquivalent = (left, right) => (
                    normalizeAliasSchool(left) === normalizeAliasSchool(right)
                    || (typeof previousSameSchool === 'function' && previousSameSchool(left, right))
                );
                const schoolList = ['甲校', '乙校'];
                return {
                    available: true,
                    compareDefault: window.resolveCompareSchoolOption(schoolList, '甲校别名'),
                    progressDefault: window.progressResolveSchoolOption(schoolList, '甲校别名'),
                    townDefault: window.resolveTownSubmoduleDefaultSchool(schoolList, '甲校别名'),
                    townFallback: window.resolveTownSubmoduleDefaultSchool(schoolList, '')
                };
            } finally {
                window.areSchoolNamesEquivalent = previousSameSchool;
            }
        })();
        snapshotStep('policy:compare-school-alias-default');
        const countyAnalysisSchoolAliasPolicy = (() => {
            const runtime = window.CountyAnalysisRuntime || {};
            if (typeof runtime.resolveSchoolOption !== 'function'
                || typeof runtime.sameSchoolName !== 'function'
                || !window.CountySchoolHorizontalRenderer
                || typeof window.CountySchoolHorizontalRenderer.renderTotalTable !== 'function') {
                return { available: false };
            }
            const previousSameSchool = window.areSchoolNamesEquivalent;
            const normalizeAliasSchool = (value) => String(value || '').trim().replace(/别名/g, '');
            try {
                window.areSchoolNamesEquivalent = (left, right) => (
                    normalizeAliasSchool(left) === normalizeAliasSchool(right)
                    || (typeof previousSameSchool === 'function' && previousSameSchool(left, right))
                );
                const html = window.CountySchoolHorizontalRenderer.renderTotalTable({
                    buildCountyHorizontalTotalRows: () => [
                        { schoolName: '甲校', count: 2, avg: 85, excellentRate: 0.5, passRate: 1, ratedAvg: 50, ratedExc: 80, ratedPass: 50, score: 180, rankScore: 1 },
                        { schoolName: '乙校', count: 1, avg: 100, excellentRate: 1, passRate: 1, ratedAvg: 60, ratedExc: 80, ratedPass: 50, score: 190, rankScore: 2 }
                    ],
                    toNumber: Number,
                    escapeHtml: (value) => String(value ?? ''),
                    formatCountyRankDisplay: (value) => String(value),
                    formatNumber: (value) => String(value),
                    sameSchoolName: runtime.sameSchoolName
                }, '甲校别名');
                const highlightedRows = String(html).match(/<tr class="bg-highlight">[\s\S]*?<\/tr>/g) || [];
                return {
                    available: true,
                    resolvedSchool: runtime.resolveSchoolOption(['甲校', '乙校'], '甲校别名'),
                    sameSchool: runtime.sameSchoolName('甲校别名', '甲校'),
                    highlightedRows: highlightedRows.length,
                    highlightedSchool: highlightedRows[0]?.includes('甲校') ? '甲校' : '',
                    highlightsForeignSchool: !!highlightedRows[0]?.includes('乙校')
                };
            } finally {
                window.areSchoolNamesEquivalent = previousSameSchool;
            }
        })();
        snapshotStep('policy:county-analysis-school-alias');
        const studentAliasIdentityPolicy = (() => {
            if (typeof window.getCurrentBoundStudentFromUser !== 'function'
                || typeof window.pickSelfStudentFromCloudRows !== 'function'
                || typeof window.findStudentForJump !== 'function'
                || typeof window.buildClassTeacherStatsForClass !== 'function'
                || typeof window.setRawData !== 'function'
                || typeof window.setSchools !== 'function'
                || typeof window.setSubjects !== 'function'
                || typeof window.setTeacherMap !== 'function'
                || typeof window.setTeacherSchoolMap !== 'function') {
                return { available: false };
            }
            const previousRawData = typeof window.readRawData === 'function' ? window.readRawData() : (window.RAW_DATA || []);
            const previousSchools = typeof window.readSchools === 'function' ? window.readSchools() : (window.SCHOOLS || {});
            const previousSubjects = typeof window.readSubjects === 'function' ? window.readSubjects() : (window.SUBJECTS || []);
            const previousTeacherMap = typeof window.readTeacherMap === 'function' ? window.readTeacherMap() : (window.TEACHER_MAP || {});
            const previousTeacherSchoolMap = typeof window.readTeacherSchoolMap === 'function' ? window.readTeacherSchoolMap() : (window.TEACHER_SCHOOL_MAP || {});
            const previousThresholds = window.THRESHOLDS || {};
            const previousSchool = typeof window.readCurrentSchool === 'function'
                ? window.readCurrentSchool()
                : String(window.MY_SCHOOL || '');
            const previousSameSchool = window.areSchoolNamesEquivalent;
            const previousGetCurrentUser = window.getCurrentUser;
            const rows = [
                { school: '甲校', class: '9.1', name: '张三', total: 90, scores: { 数学: 90 } },
                { school: '乙校', class: '9.1', name: '张三', total: 60, scores: { 数学: 60 } }
            ];
            const normalizeAliasSchool = (value) => String(value || '').trim().replace(/别名/g, '');
            try {
                window.areSchoolNamesEquivalent = (left, right) => (
                    normalizeAliasSchool(left) === normalizeAliasSchool(right)
                    || (typeof previousSameSchool === 'function' && previousSameSchool(left, right))
                );
                window.getCurrentUser = () => ({ role: 'class_teacher', name: '王老师', school: '甲校别名', class: '9.1' });
                if (typeof window.writeCurrentSchool === 'function') window.writeCurrentSchool('甲校别名');
                else window.MY_SCHOOL = '甲校别名';
                window.setRawData(rows);
                window.setSchools({
                    甲校: { name: '甲校', students: [rows[0]], metrics: { 数学: { avg: 90, count: 1 } } },
                    乙校: { name: '乙校', students: [rows[1]], metrics: { 数学: { avg: 60, count: 1 } } }
                });
                window.setSubjects(['数学']);
                window.setTeacherMap({ '9.1_数学': '王老师' });
                window.setTeacherSchoolMap({ '9.1_数学': '甲校' });
                window.THRESHOLDS = { 数学: { exc: 85, pass: 60 } };
                const bound = window.getCurrentBoundStudentFromUser({
                    role: 'student',
                    name: '张三',
                    class: '9.1',
                    school: '甲校别名'
                });
                const picked = window.pickSelfStudentFromCloudRows([
                    { school: '乙校', class: '9.1', name: '张三', latestTotal: 60 },
                    { school: '甲校', class: '9.1', name: '张三', latestTotal: 90 }
                ], {
                    name: typeof window.normalizeCompareName === 'function' ? window.normalizeCompareName('张三') : '张三',
                    class: '9.1',
                    school: '甲校别名'
                });
                const jump = window.findStudentForJump('张三', '甲校别名', '9.1');
                const teacherStats = window.buildClassTeacherStatsForClass('9.1');
                return {
                    available: true,
                    boundSchool: bound?.school || '',
                    boundScore: Number(bound?.scores?.数学 || 0),
                    pickedSchool: picked?.student?.school || '',
                    pickedTotal: Number(picked?.student?.latestTotal || 0),
                    jumpSchool: jump?.school || '',
                    teacherStudentCount: Number(teacherStats?.王老师?.数学?.studentCount || 0),
                    teacherAvg: String(teacherStats?.王老师?.数学?.avg || '')
                };
            } finally {
                window.areSchoolNamesEquivalent = previousSameSchool;
                if (previousGetCurrentUser) window.getCurrentUser = previousGetCurrentUser;
                if (typeof window.writeCurrentSchool === 'function') window.writeCurrentSchool(previousSchool);
                else window.MY_SCHOOL = previousSchool;
                window.setRawData(previousRawData);
                window.setSchools(previousSchools);
                window.setSubjects(previousSubjects);
                window.setTeacherMap(previousTeacherMap);
                window.setTeacherSchoolMap(previousTeacherSchoolMap);
                window.THRESHOLDS = previousThresholds;
            }
        })();
        snapshotStep('policy:student-alias-identity');
        const appSchoolAliasHelperPolicy = (() => {
            if (typeof window.sameAppSchoolName !== 'function'
                || typeof window.getAppSchoolRecord !== 'function'
                || typeof window.filterRowsByAppSchool !== 'function'
                || typeof window.buildComparisonStudentRankContext !== 'function'
                || typeof window.setRawData !== 'function'
                || typeof window.setSchools !== 'function'
                || typeof window.setSubjects !== 'function') {
                return { available: false };
            }
            const previousRawData = typeof window.readRawData === 'function' ? window.readRawData() : (window.RAW_DATA || []);
            const previousSchools = typeof window.readSchools === 'function' ? window.readSchools() : (window.SCHOOLS || {});
            const previousSubjects = typeof window.readSubjects === 'function' ? window.readSubjects() : (window.SUBJECTS || []);
            const previousSameSchool = window.areSchoolNamesEquivalent;
            const rows = [
                { school: '甲校', class: '9.1', name: '甲一', total: 90, scores: { 数学: 90 } },
                { school: '甲校', class: '9.1', name: '甲二', total: 80, scores: { 数学: 80 } },
                { school: '乙校', class: '9.1', name: '乙一', total: 100, scores: { 数学: 100 } }
            ];
            const normalizeAliasSchool = (value) => String(value || '').trim().replace(/别名/g, '');
            try {
                window.areSchoolNamesEquivalent = (left, right) => (
                    normalizeAliasSchool(left) === normalizeAliasSchool(right)
                    || (typeof previousSameSchool === 'function' && previousSameSchool(left, right))
                );
                window.setRawData(rows);
                window.setSchools({
                    甲校: { name: '甲校', students: rows.filter((row) => row.school === '甲校') },
                    乙校: { name: '乙校', students: rows.filter((row) => row.school === '乙校') }
                });
                window.setSubjects(['数学']);
                const schoolRecord = window.getAppSchoolRecord('甲校别名');
                const filteredRows = window.filterRowsByAppSchool(rows, '甲校别名');
                const rankContext = window.buildComparisonStudentRankContext(rows, ['数学']);
                const targetKey = rankContext.keyOf(rows[0]);
                return {
                    available: true,
                    sameSchool: window.sameAppSchoolName('甲校别名', '甲校'),
                    resolvedStudentCount: Number(schoolRecord?.students?.length || 0),
                    filteredCount: filteredRows.length,
                    filteredForeignCount: filteredRows.filter((row) => row.school === '乙校').length,
                    aliasSchoolRank: rankContext.getSchoolRankMap('甲校别名').get(targetKey) || 0,
                    aliasClassRank: rankContext.getClassRankMap('甲校别名', '9.1').get(targetKey) || 0
                };
            } finally {
                window.areSchoolNamesEquivalent = previousSameSchool;
                window.setRawData(previousRawData);
                window.setSchools(previousSchools);
                window.setSubjects(previousSubjects);
            }
        })();
        snapshotStep('policy:app-school-alias-helper');
        const rankingDataServiceSchoolAliasPolicy = (() => {
            const service = window.RankingDataService;
            if (!service
                || typeof service.getRowsBySchoolClass !== 'function'
                || typeof service.getClassesForSchool !== 'function'
                || typeof service.findStudent !== 'function'
                || typeof service.getEquivalentSchoolLookupKeys !== 'function') {
                return { available: false };
            }
            const previousSameSchool = window.areSchoolNamesEquivalent;
            const rows = [
                { school: '甲校', class: '9.1', name: '甲一', id: 'A001', total: 90, scores: { 数学: 90 } },
                { school: '甲校', class: '9.2', name: '甲二', id: 'A002', total: 80, scores: { 数学: 80 } },
                { school: '乙校', class: '9.1', name: '乙一', id: 'B001', total: 100, scores: { 数学: 100 } }
            ];
            const normalizeAliasSchool = (value) => String(value || '').trim().replace(/别名/g, '');
            try {
                window.areSchoolNamesEquivalent = (left, right) => (
                    normalizeAliasSchool(left) === normalizeAliasSchool(right)
                    || (typeof previousSameSchool === 'function' && previousSameSchool(left, right))
                );
                const aliasRows = service.getRowsBySchoolClass(rows, '甲校别名', '9.1');
                const aliasClasses = service.getClassesForSchool(rows, '甲校别名');
                const found = service.findStudent(rows, { school: '甲校别名', className: '9.1', name: '甲一' });
                const index = service.getStudentIndex(rows);
                return {
                    available: true,
                    aliasRowCount: aliasRows.length,
                    aliasFirstName: aliasRows[0]?.name || '',
                    aliasForeignCount: aliasRows.filter((row) => row.school === '乙校').length,
                    aliasClasses,
                    foundSchool: found?.school || '',
                    lookupKeys: service.getEquivalentSchoolLookupKeys(index, '甲校别名')
                };
            } finally {
                window.areSchoolNamesEquivalent = previousSameSchool;
            }
        })();
        snapshotStep('policy:ranking-data-service-school-alias');
        const teacherAnalysisCoreSchoolAliasPolicy = (() => {
            if (typeof window.analyzeTeachers !== 'function'
                || typeof window.calculateTeacherTownshipRanking !== 'function'
                || typeof window.generateTeacherPairing !== 'function'
                || typeof window.setRawData !== 'function'
                || typeof window.setSchools !== 'function'
                || typeof window.setSubjects !== 'function'
                || typeof window.setTeacherMap !== 'function'
                || typeof window.setTeacherSchoolMap !== 'function') {
                return { available: false };
            }
            const previousRawData = typeof window.readRawData === 'function' ? window.readRawData() : (window.RAW_DATA || []);
            const previousSchools = typeof window.readSchools === 'function' ? window.readSchools() : (window.SCHOOLS || {});
            const previousSubjects = typeof window.readSubjects === 'function' ? window.readSubjects() : (window.SUBJECTS || []);
            const previousTeacherMap = typeof window.readTeacherMap === 'function' ? window.readTeacherMap() : (window.TEACHER_MAP || {});
            const previousTeacherSchoolMap = typeof window.readTeacherSchoolMap === 'function' ? window.readTeacherSchoolMap() : (window.TEACHER_SCHOOL_MAP || {});
            const previousStats = window.TEACHER_STATS || {};
            const previousSchool = typeof window.readCurrentSchool === 'function'
                ? window.readCurrentSchool()
                : String(window.MY_SCHOOL || '');
            const previousSameSchool = window.areSchoolNamesEquivalent;
            const previousListAvailableSchoolsForCompare = window.listAvailableSchoolsForCompare;
            const previousGetTownshipManagedSchoolNames = window.getTownshipManagedSchoolNames;
            const previousIsTownshipManagedSchool = window.isTownshipManagedSchool;
            let pairingContainer = document.getElementById('teacher-pairing-suggestions');
            let temporaryPairingContainer = null;
            if (!pairingContainer && document.body && typeof document.createElement === 'function') {
                temporaryPairingContainer = document.createElement('div');
                temporaryPairingContainer.id = 'teacher-pairing-suggestions';
                document.body.appendChild(temporaryPairingContainer);
                pairingContainer = temporaryPairingContainer;
            }
            const previousPairingHtml = pairingContainer ? pairingContainer.innerHTML : '';
            const schoolSelect = document.getElementById('mySchoolSelect');
            const previousSchoolSelectValue = schoolSelect ? schoolSelect.value : '';
            const normalizeAliasSchool = (value) => String(value || '').trim().replace(/别名/g, '');
            const rows = [
                { school: '甲校', class: '9.1', name: '甲一', total: 90, scores: { 数学: 90 } },
                { school: '甲校', class: '9.1', name: '甲二', total: 80, scores: { 数学: 80 } },
                { school: '乙校', class: '9.1', name: '乙一', total: 100, scores: { 数学: 100 } }
            ];
            try {
                window.areSchoolNamesEquivalent = (left, right) => (
                    normalizeAliasSchool(left) === normalizeAliasSchool(right)
                    || (typeof previousSameSchool === 'function' && previousSameSchool(left, right))
                );
                window.listAvailableSchoolsForCompare = () => ['甲校别名', '乙校'];
                window.getTownshipManagedSchoolNames = (names = []) => names.map((name) => String(name || '').trim()).filter(Boolean);
                window.isTownshipManagedSchool = (schoolName, names = []) => {
                    const normalizedSchool = normalizeAliasSchool(schoolName);
                    return (names || []).some((name) => normalizeAliasSchool(name) === normalizedSchool);
                };
                if (typeof window.writeCurrentSchool === 'function') window.writeCurrentSchool('甲校别名');
                else window.MY_SCHOOL = '甲校别名';
                if (schoolSelect) schoolSelect.value = '甲校别名';
                window.setRawData(rows);
                window.setSchools({
                    甲校: { metrics: { 数学: { avg: 85, excRate: 0.5, passRate: 0.8, count: 2 } } },
                    乙校: { metrics: { 数学: { avg: 100, excRate: 1, passRate: 1, count: 1 } } }
                });
                window.setSubjects(['数学']);
                window.setTeacherMap({ '9.1_数学': '甲校教师' });
                window.setTeacherSchoolMap({ '9.1_数学': '甲校' });
                window.TEACHER_STATS = {};
                window.analyzeTeachers({ render: false, force: true });
                const local = window.TEACHER_STATS?.['甲校教师']?.数学 || null;
                const foreign = window.TEACHER_STATS?.['乙校教师']?.数学 || null;
                window.calculateTeacherTownshipRanking({ force: true });
                const aliasRows = window.TOWNSHIP_RANKING_DATA?.数学 || [];
                window.TEACHER_STATS = {
                    基础老师: { 数学: { passRate: 0.9, excellentRate: 0.2 } },
                    培优老师: { 数学: { passRate: 0.7, excellentRate: 0.6 } }
                };
                if (pairingContainer) pairingContainer.innerHTML = '';
                window.generateTeacherPairing();
                const pairingCount = pairingContainer ? pairingContainer.querySelectorAll('.pairing-card').length : 0;
                if (typeof window.writeCurrentSchool === 'function') window.writeCurrentSchool('乙校');
                else window.MY_SCHOOL = '乙校';
                if (schoolSelect) schoolSelect.value = '乙校';
                window.TEACHER_STATS = {
                    甲校教师: { 数学: { avg: 85, avgValue: 85, excellentRate: 0.5, passRate: 1, studentCount: 2 } }
                };
                window.calculateTeacherTownshipRanking();
                const switchedRows = window.TOWNSHIP_RANKING_DATA?.数学 || [];
                return {
                    available: true,
                    localStudentCount: Number(local?.studentCount || 0),
                    localAvg: Number(local?.avg || 0),
                    containsForeignTeacher: !!foreign,
                    townshipExcludesCanonical: !aliasRows.some((row) => row.type === 'school' && row.name === '甲校'),
                    townshipIncludesOther: aliasRows.some((row) => row.type === 'school' && row.name === '乙校'),
                    switchedIncludesCanonical: switchedRows.some((row) => row.type === 'school' && row.name === '甲校'),
                    switchedExcludesNewSchool: !switchedRows.some((row) => row.type === 'school' && row.name === '乙校'),
                    pairingCount
                };
            } finally {
                window.areSchoolNamesEquivalent = previousSameSchool;
                if (previousListAvailableSchoolsForCompare) {
                    window.listAvailableSchoolsForCompare = previousListAvailableSchoolsForCompare;
                } else {
                    delete window.listAvailableSchoolsForCompare;
                }
                if (previousGetTownshipManagedSchoolNames) {
                    window.getTownshipManagedSchoolNames = previousGetTownshipManagedSchoolNames;
                } else {
                    delete window.getTownshipManagedSchoolNames;
                }
                if (previousIsTownshipManagedSchool) {
                    window.isTownshipManagedSchool = previousIsTownshipManagedSchool;
                } else {
                    delete window.isTownshipManagedSchool;
                }
                if (typeof window.writeCurrentSchool === 'function') window.writeCurrentSchool(previousSchool);
                else window.MY_SCHOOL = previousSchool;
                window.setRawData(previousRawData);
                window.setSchools(previousSchools);
                window.setSubjects(previousSubjects);
                window.setTeacherMap(previousTeacherMap);
                window.setTeacherSchoolMap(previousTeacherSchoolMap);
                window.TEACHER_STATS = previousStats;
                if (temporaryPairingContainer) temporaryPairingContainer.remove();
                else if (pairingContainer) pairingContainer.innerHTML = previousPairingHtml;
                if (schoolSelect) schoolSelect.value = previousSchoolSelectValue;
                window.calculateTeacherTownshipRanking({ force: true });
            }
        })();
        snapshotStep('policy:teacher-analysis-core-school-alias');
        const target = (window.RAW_DATA || []).find((student) => String(student?.name || '').trim() === '解洪旭');
        const standardSchoolNames = {
            oldCounty: '旧县中学',
            yinshan: '银山实验',
            jieshan: '接山中学'
        };
        const getSchoolStandardMetrics = (schoolName) => {
            const school = window.SCHOOLS?.[schoolName] || null;
            if (!school) return null;
            const totalMetrics = school.metrics?.total || null;
            return {
                count: Array.isArray(school.students) ? school.students.length : 0,
                // 均分/优秀率/及格率取自 metrics.total（学校对象本身没有 avg 字段）
                avg: Number(totalMetrics?.avg || 0),
                excRate: Number(totalMetrics?.excRate || 0),
                passRate: Number(totalMetrics?.passRate || 0),
                // 两率一分赋分总分（9年级满分 180），不是百分比
                ratedTotal: Number(school.score2Rate || 0)
            };
        };
        const oldCountyRows = (window.RAW_DATA || []).filter((student) => {
            const schoolName = String(student?.school || '').trim();
            return typeof window.sameAppSchoolName === 'function'
                ? window.sameAppSchoolName(schoolName, standardSchoolNames.oldCounty)
                : schoolName === standardSchoolNames.oldCounty;
        });
        const oldCountyGeneratedRow = oldCountyRows.find((student) => String(student?.name || '').trim() === '考生030');
        snapshotStep('evaluate:return');
        return {
            rawData: Array.isArray(window.RAW_DATA) ? window.RAW_DATA.length : 0,
            schoolCount: window.SCHOOLS ? Object.keys(window.SCHOOLS).length : 0,
            subjectCount: Array.isArray(window.SUBJECTS) ? window.SUBJECTS.length : 0,
            subjectFullScorePolicy,
            currentSubjectFullScores,
            currentSubjectFullScoreTotal: window.AnalyticsKernel?.getTotalFullScore?.(window.SUBJECTS || [], { config: window.CONFIG }) ?? null,
            blankSubjectScorePolicy,
            classSchoolIsolationPolicy,
            analyticsKernelSchoolAliasPolicy,
            teacherCompareSchoolIsolationPolicy,
            compareSchoolAliasDefaultPolicy,
            countyAnalysisSchoolAliasPolicy,
            studentAliasIdentityPolicy,
            appSchoolAliasHelperPolicy,
            rankingDataServiceSchoolAliasPolicy,
            teacherAnalysisCoreSchoolAliasPolicy,
            score2RatePositive: Object.values(window.SCHOOLS || {}).filter((school) => Number(school?.score2Rate) > 0).length,
            townshipSchoolNamesForSnapshot: typeof window.getTownshipManagedSchoolNames === 'function'
                ? window.getTownshipManagedSchoolNames(Object.keys(window.SCHOOLS || {}))
                : [],
            teacherMapKeys: Object.keys(window.TEACHER_MAP || {}).length,
            teacherSchoolMapKeys: Object.keys(window.TEACHER_SCHOOL_MAP || {}).length,
            cohortTeacherMapKeys: Object.keys(window.COHORT_DB?.exams?.[window.CURRENT_EXAM_ID || window.COHORT_DB?.currentExamId || '']?.teacherMap || {}).length,
            cohortTeachingHistoryKeys: Object.keys(window.COHORT_DB?.teachingHistory || {}).map(key => `${key}:${Object.keys((window.COHORT_DB?.teachingHistory || {})[key]?.map || (window.COHORT_DB?.teachingHistory || {})[key] || {}).length}`).slice(0, 8),
            localStorageTeacherTermId: localStorage.getItem('CURRENT_TEACHER_TERM_ID') || '',
            archiveTerm: (window.ARCHIVE_META && window.ARCHIVE_META.term) || '',
            archiveYear: (window.ARCHIVE_META && window.ARCHIVE_META.year) || '',
            teacherCurrentSchool: window.MY_SCHOOL || '',
            teacherTermId: window.CURRENT_TEACHER_TERM_ID || window.CURRENT_TERM_ID || '',
            teacherRows: Object.values(window.TEACHER_STATS || {}).reduce((sum, subjects) => sum + Object.keys(subjects || {}).length, 0),
            teacherPositive: Object.values(window.TEACHER_STATS || {}).flatMap((subjects) => Object.values(subjects || {}))
                .filter((row) => Number(row?.avgValue) > 0 || Number(row?.fairScore) > 0).length,
            countyTeacherRankRows: teacherRoot ? teacherRoot.querySelectorAll('.county-teacher-rank-table tbody tr').length : 0,
            countyOwnTeacherRows: teacherRoot ? teacherRoot.querySelectorAll('.county-teacher-own-row').length : 0,
            teacherTownshipAverageSubjects: Object.values(window.TEACHER_TOWNSHIP_AVERAGES || {}).filter((row) => Number(row?.count) > 0).length,
            teacherTownshipComparisonCells,
            teacherTownshipRenderDebug,
            teacherTownshipRenderedRows: renderedTownshipRows.length,
            teacherTownshipExpectedRows: expectedTownshipRows.length,
            teacherTownshipRenderedTeacherRows: renderedTownshipRows.filter((row) => row.type === 'teacher').length,
            teacherTownshipExpectedTeacherRows: expectedTownshipRows.filter((row) => row.type === 'teacher').length,
            teacherTownshipValueMismatches,
            teacherTownshipAverageChecks: townshipAverageChecks,
            teacherTownshipAverageMismatches: townshipAverageMismatches,
            marginalGeneratedCount: Number(marginalResult?.count || 0),
            marginalTicketCount: document.querySelectorAll('#mp-tickets-container .task-ticket').length,
            marginalFinite: marginalValues.every((value) => Number.isFinite(Number(value))),
            seatAdjustmentCount: Number(seatAdjustmentResult?.count || 0),
            seatAdjustmentDeskCount,
            seatAdjustmentFinite: seatAdjustmentResult?.finite === true,
            seatAdjustmentSample: seatAdjustmentResult ? {
                school: seatAdjustmentResult.schoolName || '',
                className: seatAdjustmentResult.className || '',
                strategy: seatAdjustmentResult.strategy || ''
            } : null,
            cohortExamCount: Object.keys(window.COHORT_DB?.exams || {}).length,
            cohortHistorySync: {
                success: cohortHistorySync?.success === true,
                timedOut: cohortHistorySync?.timedOut === true,
                count: Number(cohortHistorySync?.count || 0),
                updated: Number(cohortHistorySync?.updated || 0)
            },
            cohortGrowthScope,
            cohortVolatilityRows: Array.isArray(cohortGrowthResult.volatility) ? cohortGrowthResult.volatility.length : 0,
            cohortGrowthRows: Array.isArray(cohortGrowthResult.growth) ? cohortGrowthResult.growth.length : 0,
            cohortAllVolatilityRows: Array.isArray(cohortGrowthAllResult.volatility) ? cohortGrowthAllResult.volatility.length : 0,
            cohortAllGrowthRows: Array.isArray(cohortGrowthAllResult.growth) ? cohortGrowthAllResult.growth.length : 0,
            cohortIdentitySeriesAtLeast4: Array.from(cohortIdentityCounts.values()).filter((count) => count >= 4).length,
            cohortIdentitySeriesMax: Math.max(0, ...Array.from(cohortIdentityCounts.values())),
            cohortNameSchoolSeriesAtLeast4: Array.from(cohortNameSchoolCounts.values()).filter((count) => count >= 4).length,
            cohortNameSchoolSeriesMax: Math.max(0, ...Array.from(cohortNameSchoolCounts.values())),
            cohortIdSchoolSeriesAtLeast4: Array.from(cohortIdSchoolCounts.values()).filter((count) => count >= 4).length,
            cohortIdSchoolSeriesMax: Math.max(0, ...Array.from(cohortIdSchoolCounts.values())),
            cohortGrowthFinite: cohortGrowthValues.every((value) => Number.isFinite(Number(value))),
            headers,
            targetStudent: target ? {
                name: target.name,
                school: target.school,
                total: target.total,
                configuredTotal: (Array.isArray(window.CONFIG?.totalSubs) ? window.CONFIG.totalSubs : (window.SUBJECTS || []))
                    .reduce((sum, subject) => sum + Number(target.scores?.[subject] || 0), 0),
                town: target.townshipRank || target.ranks?.total?.township || 0,
                county: target.countyRank || target.ranks?.total?.county || 0
            } : null,
            currentExam: {
                examId: String(window.CURRENT_EXAM_ID || window.COHORT_DB?.currentExamId || ''),
                examMeta: window.COHORT_DB?.exams?.[window.CURRENT_EXAM_ID || window.COHORT_DB?.currentExamId || '']?.meta || null,
                oldCountyRawCount: oldCountyRows.length,
                oldCountyGeneratedRow: oldCountyGeneratedRow ? {
                    name: oldCountyGeneratedRow.name,
                    total: Number(oldCountyGeneratedRow.total || 0),
                    math: Number(oldCountyGeneratedRow.scores?.数学 || 0)
                } : null,
                totalPassLine: Number(window.THRESHOLDS?.total?.pass || 0),
                totalExcellentLine: Number(window.THRESHOLDS?.total?.exc || 0),
                oldCounty: getSchoolStandardMetrics(standardSchoolNames.oldCounty),
                yinshan: getSchoolStandardMetrics(standardSchoolNames.yinshan),
                jieshan: getSchoolStandardMetrics(standardSchoolNames.jieshan)
            }
        };
    });
    trace('browser snapshot evaluate finished');

    await browser.close();
    trace('browser closed; running assertions');

    assert.ok(
        snapshot.rawData >= minimumRawDataRows,
        `RAW_DATA count below protected baseline: ${snapshot.rawData} < ${minimumRawDataRows}`
    );
    assert.ok(snapshot.schoolCount >= minimumSchoolCount, `school count too low: ${snapshot.schoolCount} < ${minimumSchoolCount}`);
    assert.ok(snapshot.subjectCount >= 5, `subject count too low for current exam: ${snapshot.subjectCount}`);
    assert.deepStrictEqual(snapshot.subjectFullScorePolicy, {
        6: { '语文': 150, '数学': 150, '英语': 150, '历史': 50, '地理': 50, '生物': 50, '政治': 100, '物理': null, '化学': null },
        7: { '语文': 150, '数学': 150, '英语': 150, '历史': 50, '地理': 50, '生物': 50, '政治': 100, '物理': null, '化学': null },
        8: { '语文': 150, '数学': 150, '英语': 150, '历史': 50, '地理': 50, '生物': 50, '政治': 100, '物理': 100, '化学': 100 },
        9: { '语文': 150, '数学': 150, '英语': 150, '历史': null, '地理': null, '生物': null, '政治': 100, '物理': 90, '化学': 60 }
    }, 'subject full score policy changed');
    assert.ok(snapshot.currentSubjectFullScoreTotal >= 600 && snapshot.currentSubjectFullScoreTotal <= 700, `current 9th-grade full score total out of range: ${snapshot.currentSubjectFullScoreTotal}`);
    Object.entries(snapshot.currentSubjectFullScores).forEach(([subject, fullScore]) => {
        assert.strictEqual(fullScore, snapshot.subjectFullScorePolicy[9][subject], `current 9th-grade full score policy mismatch: ${subject}`);
    });
    assert.deepStrictEqual(snapshot.blankSubjectScorePolicy, {
        available: true,
        rowCount: 2,
        blankMath: 0,
        blankSubjects: ['数学'],
        blankAuditSubjects: ['数学'],
        blankTotal: 238,
        blankClass: '6.10',
        fullMath: 119,
        fullTotal: 357,
        generatedNameRows: 0
    }, 'blank subject score parsing policy changed');
    assert.deepStrictEqual(snapshot.classSchoolIsolationPolicy, {
        available: true,
        aHighClassRank: 1,
        aLowClassRank: 2,
        bHighClassRank: 1,
        aHighMathRank: 1,
        bHighMathRank: 1,
        ambiguousClassSchool: null,
        explicitClassSchool: '乙校'
    }, 'same class names across schools should stay school-scoped');
    assert.deepStrictEqual(snapshot.analyticsKernelSchoolAliasPolicy, {
        available: true,
        teacherSchoolName: '甲校',
        teacherNames: ['甲校教师'],
        localStudentCount: 2,
        localAvg: 85,
        containsForeignTeacher: false
    }, 'analytics kernel should resolve school aliases to available school keys without losing teacher stats');
    assert.deepStrictEqual(snapshot.teacherCompareSchoolIsolationPolicy, {
        available: true,
        teacherNames: ['甲校教师'],
        containsForeignTeacher: false,
        localStudentCount: 1,
        foreignStudentCount: 0
    }, 'teacher compare should ignore foreign explicit same-class assignment');
    assert.deepStrictEqual(snapshot.compareSchoolAliasDefaultPolicy, {
        available: true,
        compareDefault: '甲校',
        progressDefault: '甲校',
        townDefault: '甲校',
        townFallback: '甲校'
    }, 'compare selectors should resolve school aliases to canonical options');
    assert.deepStrictEqual(snapshot.countyAnalysisSchoolAliasPolicy, {
        available: true,
        resolvedSchool: '甲校',
        sameSchool: true,
        highlightedRows: 1,
        highlightedSchool: '甲校',
        highlightsForeignSchool: false
    }, 'county analysis should resolve and highlight school aliases consistently');
    assert.deepStrictEqual(snapshot.studentAliasIdentityPolicy, {
        available: true,
        boundSchool: '甲校',
        boundScore: 90,
        pickedSchool: '甲校',
        pickedTotal: 90,
        jumpSchool: '甲校',
        teacherStudentCount: 1,
        teacherAvg: '90.00'
    }, 'student identity, jump, and class-teacher stats should resolve school aliases without mixing foreign students');
    assert.deepStrictEqual(snapshot.appSchoolAliasHelperPolicy, {
        available: true,
        sameSchool: true,
        resolvedStudentCount: 2,
        filteredCount: 2,
        filteredForeignCount: 0,
        aliasSchoolRank: 1,
        aliasClassRank: 1
    }, 'app school alias helpers should keep filters and comparison ranks school-scoped');
    assert.deepStrictEqual(snapshot.rankingDataServiceSchoolAliasPolicy, {
        available: true,
        aliasRowCount: 1,
        aliasFirstName: '甲一',
        aliasForeignCount: 0,
        aliasClasses: ['9.1', '9.2'],
        foundSchool: '甲校',
        lookupKeys: ['甲校别名', '甲校']
    }, 'ranking data service should resolve school aliases for rows, classes, and student lookup without mixing foreign classes');
    assert.deepStrictEqual(snapshot.teacherAnalysisCoreSchoolAliasPolicy, {
        available: true,
        localStudentCount: 2,
        localAvg: 85,
        containsForeignTeacher: false,
        townshipExcludesCanonical: true,
        townshipIncludesOther: true,
        switchedIncludesCanonical: true,
        switchedExcludesNewSchool: true,
        pairingCount: 1
    }, 'teacher analysis core should treat equivalent school aliases consistently');
    assert.ok(
        (snapshot.townshipSchoolNamesForSnapshot || []).includes('旧县中学'),
        `township school names should include 旧县中学; township=${JSON.stringify(snapshot.townshipSchoolNamesForSnapshot)}`
    );
    assert.ok(
        snapshot.score2RatePositive >= minimumSchoolCount,
        `score2Rate positive schools too low: ${snapshot.score2RatePositive} < ${minimumSchoolCount}; township=${JSON.stringify(snapshot.townshipSchoolNamesForSnapshot)}`
    );
    assert.ok(
        snapshot.teacherRows >= 10,
        `teacher row count too low: ${snapshot.teacherRows}; diagnostics=${JSON.stringify({
            teacherMapKeys: snapshot.teacherMapKeys,
            teacherSchoolMapKeys: snapshot.teacherSchoolMapKeys,
            cohortTeacherMapKeys: snapshot.cohortTeacherMapKeys,
            cohortTeachingHistoryKeys: snapshot.cohortTeachingHistoryKeys,
            localStorageTeacherTermId: snapshot.localStorageTeacherTermId,
            archiveTerm: snapshot.archiveTerm,
            archiveYear: snapshot.archiveYear,
            teacherCurrentSchool: snapshot.teacherCurrentSchool,
            teacherTermId: snapshot.teacherTermId
        })}`
    );
    assert.strictEqual(snapshot.teacherPositive, snapshot.teacherRows, 'teacher rows should all contain positive calculated metrics');
    assert.ok(snapshot.countyTeacherRankRows >= minimumCountyTeacherRankRows, `county teacher rank rows too low: ${snapshot.countyTeacherRankRows} < ${minimumCountyTeacherRankRows}`);
    assert.strictEqual(snapshot.countyOwnTeacherRows, snapshot.teacherRows, 'county own teacher rows should match calculated teacher rows');
    assert.ok(snapshot.teacherTownshipAverageSubjects >= 5, `teacher township benchmarks missing: ${snapshot.teacherTownshipAverageSubjects}`);
    assert.ok(
        snapshot.teacherTownshipComparisonCells.length > 0,
        `teacher township comparison cells missing: ${JSON.stringify(snapshot.teacherTownshipRenderDebug)}`
    );
    assert.ok(
        snapshot.teacherTownshipComparisonCells.some((text) => text !== '+0.00%' && text !== '0.00%' && text !== '—'),
        'teacher township comparisons are all zero or empty'
    );
    assert.ok(snapshot.teacherTownshipExpectedRows > 0, 'teacher township expected rows missing');
    assert.strictEqual(
        snapshot.teacherTownshipRenderedRows,
        snapshot.teacherTownshipExpectedRows,
        'teacher township rendered row count does not match independent expected rows'
    );
    assert.strictEqual(
        snapshot.teacherTownshipRenderedTeacherRows,
        snapshot.teacherTownshipExpectedTeacherRows,
        'teacher township rendered teacher row count does not match independent expected rows'
    );
    assert.strictEqual(
        snapshot.teacherTownshipExpectedTeacherRows,
        snapshot.teacherRows,
        'teacher township expected teacher rows do not match teacher stats rows'
    );
    assert.deepStrictEqual(
        snapshot.teacherTownshipValueMismatches,
        [],
        'teacher township ranking table diverged from independent calculation'
    );
    assert.deepStrictEqual(
        snapshot.teacherTownshipAverageMismatches,
        [],
        'teacher township averages diverged from raw student scores'
    );
    assert.ok(snapshot.marginalGeneratedCount > 0, 'marginal task generation produced no rows');
    assert.ok(snapshot.marginalTicketCount > 0, 'marginal task ticket rendering failed');
    assert.ok(snapshot.marginalFinite, 'marginal task calculation produced non-finite values');
    assert.ok(snapshot.seatAdjustmentCount > 0, 'seat adjustment generation produced no seats');
    assert.strictEqual(snapshot.seatAdjustmentDeskCount, snapshot.seatAdjustmentCount, 'seat adjustment rendered seat count mismatch');
    assert.ok(snapshot.seatAdjustmentFinite, 'seat adjustment calculation produced non-finite values');
    assert.ok(snapshot.cohortExamCount >= 1, `cohort exam count too low: ${snapshot.cohortExamCount}`);
    // 下面两个期数门槛是从 cohort-growth-runtime.js 读出来的，这里把它锁住：
    // 源码改了阈值而测试不知道，就会重新变成假红（原来那次就是这么来的）。
    const cohortGrowthSource = fs.readFileSync(
        path.join(__dirname, '..', 'public/assets/js/cohort-growth-runtime.js'), 'utf8');
    assert.ok(/finiteP\.length\s*>=\s*2/.test(cohortGrowthSource),
        'cohort growth still expected to need 2 exams; update the snapshot gate if this changed');
    assert.ok(/finiteZ\.length\s*>=\s*4/.test(cohortGrowthSource),
        'cohort volatility still expected to need 4 exams; update the snapshot gate if this changed');

    // growth 和 volatility 的成行门槛不同，不能共用一个期数条件：
    // cohort-growth-runtime.js 里 growth 需要 finiteP.length >= 2（两期即可算首末差），
    // volatility 需要 finiteZ.length >= 4（少于四期算不出有意义的 σ）。
    // 原先两条都挂在 cohortExamCount >= 2 上，在恰好 2–3 期时 volatility 必然为空而假红
    // （本地常是 1 期所以整块跳过，CI 拉到 2–3 期就炸，表现为"偶发"）。
    if (snapshot.cohortExamCount >= 2) {
        assert.ok(snapshot.cohortGrowthRows > 0, 'cohort growth rows missing');
    }
    if (snapshot.cohortExamCount >= 4) {
        assert.ok(snapshot.cohortVolatilityRows > 0,
            `cohort volatility rows missing with ${snapshot.cohortExamCount} exams; diagnostics=${JSON.stringify({
                scope: snapshot.cohortGrowthScope,
                allVolatilityRows: snapshot.cohortAllVolatilityRows,
                allGrowthRows: snapshot.cohortAllGrowthRows,
                identitySeriesAtLeast4: snapshot.cohortIdentitySeriesAtLeast4,
                identitySeriesMax: snapshot.cohortIdentitySeriesMax,
                nameSchoolSeriesAtLeast4: snapshot.cohortNameSchoolSeriesAtLeast4,
                nameSchoolSeriesMax: snapshot.cohortNameSchoolSeriesMax,
                idSchoolSeriesAtLeast4: snapshot.cohortIdSchoolSeriesAtLeast4,
                idSchoolSeriesMax: snapshot.cohortIdSchoolSeriesMax
            })}`);
    }
    assert.ok(snapshot.cohortGrowthFinite, 'cohort growth calculation produced non-finite values');

    const totalIndex = snapshot.headers.indexOf('五科总分');
    assert.ok(totalIndex >= 0, '五科总分 header missing');
    assert.deepStrictEqual(snapshot.headers.slice(totalIndex + 1, totalIndex + 5), ['班排', '校排', '镇排', '县排'], 'total rank column order changed');
    assert.ok(snapshot.targetStudent, 'target student 解洪旭 missing');
    assert.ok(
        ['银山实验', '银山实验学校'].includes(snapshot.targetStudent.school),
        `target student school changed: ${snapshot.targetStudent.school}`
    );
    assert.strictEqual(
        Number(snapshot.targetStudent.total).toFixed(2),
        Number(snapshot.targetStudent.configuredTotal).toFixed(2),
        'student total should match configured total subjects'
    );
    assert.ok(snapshot.targetStudent.town > 0, `target student town rank invalid: ${snapshot.targetStudent.town}`);
    assert.ok(snapshot.targetStudent.county >= snapshot.targetStudent.town, `target student county rank invalid: ${snapshot.targetStudent.county}`);
    assert.ok(snapshot.currentExam, 'current exam snapshot missing');
    if (/^(1|true|yes)$/i.test(String(process.env.CALC_SNAPSHOT_PRINT_CURRENT_EXAM || ''))) {
        console.log(JSON.stringify({ currentExam: snapshot.currentExam }, null, 2));
    }
    assert.ok(snapshot.currentExam.examId, 'current exam id missing');
    assert.ok(Number.isFinite(snapshot.currentExam.totalExcellentLine), 'current exam excellent line is not finite');
    assert.ok(Number.isFinite(snapshot.currentExam.totalPassLine), 'current exam pass line is not finite');
    assert.ok(snapshot.currentExam.oldCountyRawCount > 0, 'current exam old county rows missing');
    assert.ok(snapshot.currentExam.oldCounty?.count > 0, 'current exam old county metrics missing');
    assert.ok(snapshot.currentExam.yinshan?.count > 0, 'current exam Yinshan metrics missing');
    ['oldCounty', 'yinshan', 'jieshan'].forEach((key) => {
        const metrics = snapshot.currentExam[key];
        if (!metrics) return;
        assert.ok(metrics.avg > 0, `current exam ${key} average must be positive: ${metrics.avg}`);
        assert.ok(metrics.excRate >= 0 && metrics.excRate <= 1, `current exam ${key} excellent rate out of range: ${metrics.excRate}`);
        assert.ok(metrics.passRate >= 0 && metrics.passRate <= 1, `current exam ${key} pass rate out of range: ${metrics.passRate}`);
        assert.ok(metrics.ratedTotal >= 0 && metrics.ratedTotal <= 180, `current exam ${key} rated total out of range: ${metrics.ratedTotal}`);
    });

    console.log(JSON.stringify(snapshot, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
