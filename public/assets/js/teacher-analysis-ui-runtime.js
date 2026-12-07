// Declarative replacement for inline on* handlers (CSP without 'unsafe-inline').
// Produces data-ui-action|change|input="call" attributes that ui-actions-runtime.js
// dispatches through its allow-list; arguments travel as JSON data, never as code.
var uiDeclaredAttrs = globalThis.uiDeclaredAttrs || (globalThis.uiDeclaredAttrs = function uiDeclaredAttrs(trigger, name, ...args) {
    const kind = trigger === 'change' ? 'data-ui-change' : (trigger === 'input' ? 'data-ui-input' : 'data-ui-action');
    const escapeAttr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const argsAttr = args.length ? ` data-ui-args="${escapeAttr(JSON.stringify(args))}"` : '';
    return `${kind}="call" data-ui-call="${escapeAttr(name)}"${argsAttr}`;
});

(() => {
    if (typeof window === 'undefined' || window.__TEACHER_ANALYSIS_UI_RUNTIME_PATCHED__) return;

    const teacherToNumber = typeof window.teacherToNumber === 'function'
        ? window.teacherToNumber
        : ((value, fallback = 0) => {
            const num = Number(value);
            return Number.isFinite(num) ? num : fallback;
        });
    const teacherFormatPercent = typeof window.teacherFormatPercent === 'function'
        ? window.teacherFormatPercent
        : ((value, digits = 1) => `${(teacherToNumber(value, 0) * 100).toFixed(digits)}%`);
    const teacherFormatSigned = typeof window.teacherFormatSigned === 'function'
        ? window.teacherFormatSigned
        : ((value, digits = 1) => {
            const num = teacherToNumber(value, 0);
            return `${num >= 0 ? '+' : ''}${num.toFixed(digits)}`;
        });
    function teacherFormatThresholdScore(value) {
        const num = teacherToNumber(value, NaN);
        if (!Number.isFinite(num)) return '-';
        return Number.isInteger(num) ? String(num) : num.toFixed(1).replace(/\.0$/, '');
    }
    function teacherResolveDisplayThresholds(subject, data) {
        let src = data?.thresholds || window.THRESHOLDS?.[subject] || null;
        if ((!src || (!Number.isFinite(teacherToNumber(src.exc, NaN)) && !Number.isFinite(teacherToNumber(src.pass, NaN))))
            && typeof window.ThresholdRuntime?.resolvePair === 'function') {
            src = window.ThresholdRuntime.resolvePair(subject, []);
        }
        src = src || {};
        const exc = teacherToNumber(src.exc, NaN);
        const pass = teacherToNumber(src.pass, NaN);
        const lowRaw = teacherToNumber(src.low, NaN);
        const low = Number.isFinite(lowRaw) ? lowRaw : (Number.isFinite(pass) ? pass * 0.6 : NaN);
        return {
            exc,
            pass,
            low,
            excText: teacherFormatThresholdScore(exc),
            passText: teacherFormatThresholdScore(pass),
            lowText: teacherFormatThresholdScore(low)
        };
    }
    const teacherEscapeHtml = typeof window.teacherEscapeHtml === 'function'
        ? window.teacherEscapeHtml
        : ((value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            '\'': '&#39;'
        }[ch])));
    const teacherGetWeightConfig = typeof window.teacherGetWeightConfig === 'function'
        ? window.teacherGetWeightConfig
        : (() => ({ avg: 60, exc: 70, pass: 70, total: 200 }));
    const getCurrentUserFn = typeof window.getCurrentUser === 'function'
        ? window.getCurrentUser
        : (() => (window.Auth?.currentUser || null));
    const normalizeSubjectFn = typeof window.normalizeSubject === 'function'
        ? window.normalizeSubject
        : ((value) => String(value || '').trim());
    const sortSubjectsFn = typeof window.sortSubjects === 'function'
        ? window.sortSubjects
        : ((left, right) => String(left || '').localeCompare(String(right || ''), 'zh-Hans-CN'));
    const formatRankDisplayFn = typeof window.formatRankDisplay === 'function'
        ? window.formatRankDisplay
        : ((value, rank, type = 'school', isPercent = false) => {
            const displayValue = isPercent
                ? `${(teacherToNumber(value, 0) * 100).toFixed(2)}%`
                : teacherToNumber(value, 0).toFixed(2);
            return `${displayValue} <span style="font-size:0.9em; color:#94a3b8">(${rank})</span>`;
        });
    const teacherUiRenderCache = {
        cardsSignature: '',
        cardsHtml: '',
        comparisonSignature: '',
        comparisonHtml: '',
        townshipDataRef: null,
        townshipAveragesRef: null,
        townshipSignature: '',
        townshipHtml: '',
        townshipQuickNavHtml: '',
        townshipAnchors: []
    };

    // 教师乡镇页也可能是用户首次查看政治参考的入口。异步读取最新中考整理表学校聚合后
    // 只重算当前页，既不阻塞教师页首屏，也不会把政治混入正式中考统计。
    function warmTeacherTownshipPoliticsReference() {
        const runtime = window.Grade9PoliticsReferenceRuntime;
        const subjects = typeof window.getTeacherAnalysisDisplaySubjects === 'function'
            ? window.getTeacherAnalysisDisplaySubjects()
            : [];
        const summary = runtime?.getSummary?.();
        if (!runtime || typeof runtime.ensureSummary !== 'function'
            || !subjects.some((subject) => normalizeSubjectFn(subject) === '政治')
            || (Array.isArray(summary?.referenceSchools) && summary.referenceSchools.length)
            || window.__TEACHER_POLITICS_REFERENCE_PROMISE__) return;
        window.__TEACHER_POLITICS_REFERENCE_PROMISE__ = Promise.resolve(runtime.ensureSummary())
            .then((nextSummary) => {
                if (!Array.isArray(nextSummary?.referenceSchools) || !nextSummary.referenceSchools.length) return;
                if (typeof window.calculateTeacherTownshipRanking === 'function') {
                    window.calculateTeacherTownshipRanking({ force: true, teacherMetricScope: 'admin' });
                }
                const section = document.getElementById('teacher-township-ranking');
                if (section?.classList?.contains('active')) renderTeacherTownshipRanking();
            })
            .catch((error) => console.warn('[teacher-township] 政治整理表学校参考读取失败:', error?.message || error))
            .finally(() => { window.__TEACHER_POLITICS_REFERENCE_PROMISE__ = null; });
    }

    function teacherBuildUiStatsSignature(stats, extra = '') {
        const parts = [String(extra || '')];
        Object.keys(stats || {}).sort().forEach((teacherName) => {
            parts.push(`T:${teacherName}`);
            Object.keys(stats[teacherName] || {}).sort(sortSubjectsFn).forEach((subject) => {
                const data = stats[teacherName][subject] || {};
                parts.push([
                    subject,
                    data.classesText || data.classes || '',
                    data.studentCount,
                    data.avg,
                    data.avgValue,
                    data.fairScore,
                    data.fairRank,
                    data.leagueScoreRaw,
                    data.leagueScore,
                    data.baselineAdjustment,
                    data.baselineCoverageText,
                    data.excellentRate,
                    data.passRate,
                    data.lowRate,
                    data.conversionScore,
                    data.conversionAdjustment,
                    data.focusSummary,
                    data.sampleStabilityText,
                    data.teacherContinuityText
                ].join('|'));
            });
        });
        return parts.join('::');
    }

    function getTeacherStats() {
        if (typeof window.getVisibleTeacherStats === 'function') return window.getVisibleTeacherStats();
        return window.TEACHER_STATS || {};
    }

    function getVisibleSubjectSet(user) {
        if (typeof window.getVisibleSubjectsForTeacherUser === 'function') {
            return window.getVisibleSubjectsForTeacherUser(user);
        }
        return null;
    }

    function calculatePerformanceLevelV2(teacherData) {
        const fairScore = teacherToNumber(teacherData?.fairScore, teacherData?.finalScore || 0);
        const baselineAdjustment = teacherToNumber(teacherData?.baselineAdjustment, 0);
        if (fairScore >= 85 && baselineAdjustment >= 0) return { class: 'performance-excellent', text: '优秀' };
        if (fairScore >= 75) return { class: 'performance-good', text: '良好' };
        if (fairScore >= 65) return { class: 'performance-average', text: '稳健' };
        return { class: 'performance-poor', text: '待改进' };
    }

    function teacherBuildCardList(stats, rankings, currentUserName = '', currentRole = 'guest') {
        const list = [];
        Object.keys(stats || {}).forEach((teacherName) => {
            Object.keys(stats[teacherName] || {}).forEach((subject) => {
                const data = stats[teacherName][subject];
                const level = calculatePerformanceLevelV2(data);
                const rank = rankings?.[teacherName]?.[subject]?.rank || '-';
                list.push({
                    id: `${teacherName}-${subject}`,
                    name: teacherName,
                    subject,
                    classes: data.classesText || data.classes || '',
                    avg: data.avg,
                    fairScore: teacherToNumber(data.fairScore, 0).toFixed(1),
                    leagueScoreRaw: teacherToNumber(data.leagueScoreRaw, 0).toFixed(1),
                    leagueScore: teacherToNumber(data.leagueScore, 0).toFixed(1),
                    baselineAdjustment: teacherFormatSigned(data.baselineAdjustment, 1),
                    baselineCoverage: data.baselineCoverageText || '0%',
                    sampleSummary: data.sampleSummary || '共同样本待识别',
                    sampleStability: data.sampleStabilityText || '0%',
                    conversionSummary: data.conversionSummary || '暂无转化样本',
                    conversionScore: teacherToNumber(data.conversionScore, 50).toFixed(1),
                    excRate: teacherFormatPercent(data.excellentRate, 1),
                    passRate: teacherFormatPercent(data.passRate, 1),
                    lowRate: teacherFormatPercent(data.lowRate, 1),
                    excScore: teacherResolveDisplayThresholds(subject, data).excText,
                    passScore: teacherResolveDisplayThresholds(subject, data).passText,
                    lowScore: teacherResolveDisplayThresholds(subject, data).lowText,
                    focusSummary: data.focusSummary || '培优0 / 临界0 / 辅差0',
                    count: data.studentCount,
                    rank,
                    badgeClass: level.class,
                    badgeText: level.text
                });
            });
        });

        const normalizedCurrent = String(currentUserName || '').replace(/\s+/g, '').toLowerCase();
        const isMineName = (name) => {
            if (!((currentRole === 'teacher' || currentRole === 'class_teacher') && normalizedCurrent)) return false;
            const n = String(name || '').replace(/\s+/g, '').toLowerCase();
            return n === normalizedCurrent || n.startsWith(`${normalizedCurrent}(`) || n.startsWith(`${normalizedCurrent}（`);
        };
        list.forEach((item) => { item.isMine = isMineName(item.name); });
        list.sort((left, right) => {
            if (left.isMine !== right.isMine) return left.isMine ? -1 : 1;
            const fairDiff = teacherToNumber(right.fairScore, 0) - teacherToNumber(left.fairScore, 0);
            if (fairDiff !== 0) return fairDiff;
            const leagueDiff = teacherToNumber(right.leagueScore, 0) - teacherToNumber(left.leagueScore, 0);
            if (leagueDiff !== 0) return leagueDiff;
            return String(left.name || '').localeCompare(String(right.name || ''), 'zh-Hans-CN');
        });
        return list;
    }

    function renderTeacherCardsV2() {
        const container = document.getElementById('teacherCardsContainer');
        const user = getCurrentUserFn();
        const role = user?.role || 'guest';
        const isTeacherRole = role === 'teacher' || role === 'class_teacher';
        const stats = getTeacherStats();
        const rankings = window.TEACHER_TOWNSHIP_RANKINGS || {};
        const list = teacherBuildCardList(stats, rankings, user?.name || '', role);

        try {
            if (window.Alpine && typeof window.Alpine.store === 'function') {
                const store = window.Alpine.store('teacherData');
                if (store) store.list = list;
            }
        } catch (error) {
            console.warn('teacherData store update skipped:', error);
        }

        if (!container) return;
        if (!list.length) {
            container.innerHTML = isTeacherRole
                ? `
                <div style="grid-column:1/-1; text-align:center; color:#64748b; padding:24px;">
                    暂未匹配到您的任课成绩数据，请联系教务同步最新任课表，或自助提交任课变更申请。
                    <div style="margin-top:12px;">
                        <button type="button" class="btn btn-primary" data-ui-action="open-teacher-change-submit">申请变更任课</button>
                    </div>
                </div>
            `
                : `
                <div style="grid-column:1/-1; text-align:center; color:#999; padding:20px;">
                    暂无教师数据，请先完成任课表同步和成绩导入。
                    <div style="margin-top:10px;">
                        <button class="btn btn-orange" data-open-teacher-sync>去同步任课表</button>
                    </div>
                </div>
            `;
            return;
        }

        const signature = teacherBuildUiStatsSignature(stats, [
            role,
            user?.name || '',
            Object.keys(rankings || {}).sort().join('|')
        ].join('|'));
        if (teacherUiRenderCache.cardsSignature === signature && teacherUiRenderCache.cardsHtml) {
            // A module switch can release the card DOM while keeping its signature.
            // Repaint when the cached cards are no longer present instead of leaving
            // the transient "generating" placeholder on screen.
            if (container.dataset.teacherCardsSignature !== signature || !container.querySelector('.teacher-card')) {
                container.innerHTML = teacherUiRenderCache.cardsHtml;
                container.dataset.teacherCardsSignature = signature;
            }
            return;
        }

        const myItems = isTeacherRole ? list.filter((item) => item.isMine) : [];
        const myBannerHtml = myItems.length
            ? `<div class="teacher-personal-banner">
                <div><strong>我的执教速览</strong> ${myItems.map((m) => `${teacherEscapeHtml(m.subject)}（${teacherEscapeHtml(m.classes)}班 · 均分${teacherEscapeHtml(m.avg)} · 镇排${teacherEscapeHtml(m.rank)}）`).join(' / ')}</div>
                <div class="teacher-personal-banner__actions">
                    <button type="button" class="btn btn-primary" ${uiDeclaredAttrs('click', 'showTeacherDetails', myItems[0].name, myItems[0].subject)}>我的详情</button>
                    <button type="button" class="btn btn-gray" data-ui-action="switch-tab" data-ui-value="student-details">本班明细</button>
                    <button type="button" class="btn btn-gray" data-ui-action="switch-tab" data-ui-value="marginal-push">临界生</button>
                    <button type="button" class="btn btn-gray" data-ui-action="switch-tab" data-ui-value="progress-analysis">进退步</button>
                    <button type="button" class="btn btn-gray" data-ui-action="open-teacher-change-submit">变更任课</button>
                </div>
            </div>`
            : '';

        const html = myBannerHtml + list.map((item) => `
            <div class="teacher-card"${item.isMine ? ' style="border:2px solid var(--primary);box-shadow:0 4px 14px rgba(37,99,235,0.12);"' : ''}>
                <div class="teacher-header">
                    <div>
                        <div class="teacher-name">${teacherEscapeHtml(item.name)} - ${teacherEscapeHtml(item.subject)}${item.isMine ? ' <span style="display:inline-block;margin-left:4px;padding:1px 6px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:11px;font-weight:600;vertical-align:middle;">我的任课</span>' : ''}</div>
                        <div class="teacher-classes">${teacherEscapeHtml(item.classes)}班</div>
                    </div>
                    <div class="performance-badge ${teacherEscapeHtml(item.badgeClass)}">${teacherEscapeHtml(item.badgeText)}</div>
                </div>
                <div class="teacher-stats">
                    <div class="stat-item">
                        <div class="stat-value">${teacherEscapeHtml(item.avg)}</div>
                        <div class="stat-label">均分</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-value">${teacherEscapeHtml(item.leagueScoreRaw)}</div>
                        <div class="stat-label">联考赋分</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-value">${teacherEscapeHtml(item.fairScore)}</div>
                        <div class="stat-label">质量分</div>
                    </div>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12px; color:#475569; margin-bottom:8px; padding:0 10px;">
                    <span>优(≥${teacherEscapeHtml(item.excScore)}) ${teacherEscapeHtml(item.excRate)} · 及(≥${teacherEscapeHtml(item.passScore)}) ${teacherEscapeHtml(item.passRate)} · 低(&lt;${teacherEscapeHtml(item.lowScore)}) ${teacherEscapeHtml(item.lowRate)}</span>
                    <span>镇排: <strong style="color:var(--primary)">${teacherEscapeHtml(item.rank)}</strong></span>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px; font-size:12px; color:#64748b; margin-bottom:6px; padding:0 10px;">
                    <span>基线校正 ${teacherEscapeHtml(item.baselineAdjustment)} · 覆盖 ${teacherEscapeHtml(item.baselineCoverage)}</span>
                    <span>稳定 ${teacherEscapeHtml(item.sampleStability)} · 转化 ${teacherEscapeHtml(item.conversionScore)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px; font-size:12px; color:#64748b; margin-bottom:14px; padding:0 10px;">
                    <span>${teacherEscapeHtml(item.sampleSummary)}</span>
                    <span>${teacherEscapeHtml(item.focusSummary)} · ${teacherEscapeHtml(item.conversionSummary)}</span>
                </div>
                <button class="view-details-btn" ${uiDeclaredAttrs('click', 'showTeacherDetails', item.name, item.subject)}>查看详情</button>
            </div>
        `).join('');
        teacherUiRenderCache.cardsSignature = signature;
        teacherUiRenderCache.cardsHtml = html;
        container.dataset.teacherCardsSignature = signature;
        container.innerHTML = html;

        // 「本次要点」只读已算好的 TEACHER_STATS 生成规模与提示，不参与计算。
        // try 包裹：辅助信息的任何失败都不得影响教师卡片主体。
        try {
            if (typeof window.renderTeacherHighlights === 'function') window.renderTeacherHighlights();
        } catch (error) {
            console.warn('[teacher-cards] 本次要点渲染失败（不影响卡片）:', error);
        }
    }

    function renderTeacherTownshipRanking() {
        const user = getCurrentUserFn();
        const role = user?.role || 'guest';
        const visibleSubjectSet = (role === 'teacher' || role === 'class_teacher') ? getVisibleSubjectSet(user) : null;
        const container = document.getElementById('teacher-township-ranking-container');
        const sideNav = document.getElementById('side-nav-teacher-ranks-container');
        if (!container) return;
        warmTeacherTownshipPoliticsReference();
        if (typeof window.calculateTeacherTownshipRanking === 'function') {
            window.calculateTeacherTownshipRanking({ teacherMetricScope: 'admin' });
        }
        const townshipData = window.TOWNSHIP_RANKING_DATA;
        if (!townshipData || !Object.keys(townshipData).length) {
            if (sideNav) sideNav.innerHTML = '';
            container.innerHTML = '<div class="analysis-empty-state">暂无教师乡镇排名数据</div>';
            return;
        }

        const teacherAnalysisSubjects = typeof window.getTeacherAnalysisDisplaySubjects === 'function'
            ? window.getTeacherAnalysisDisplaySubjects()
            : (window.SUBJECTS || []);
        const townshipAverages = window.TEACHER_TOWNSHIP_AVERAGES || {};
        const visibleSubjectKey = visibleSubjectSet instanceof Set
            ? Array.from(visibleSubjectSet).map((subject) => normalizeSubjectFn(subject)).sort().join('|')
            : '';
        const townshipSignature = [
            role,
            user?.name || '',
            window.MY_SCHOOL || '',
            visibleSubjectKey,
            teacherAnalysisSubjects.map((subject) => normalizeSubjectFn(subject)).join('|')
        ].join('::');
        const rebuildTownshipSideNav = (anchors) => {
            if (!sideNav) return;
            sideNav.innerHTML = '';
            (anchors || []).forEach(({ subject, subjectLabel, anchorId }) => {
                const navLink = document.createElement('a');
                navLink.className = 'side-nav-sub-link';
                navLink.innerText = subjectLabel || subject;
                navLink.onclick = () => {
                    if (typeof window.scrollToSubAnchor === 'function') window.scrollToSubAnchor(anchorId, navLink);
                };
                sideNav.appendChild(navLink);
            });
        };
        const bindTownshipJumpLinks = () => {
            container.querySelectorAll('[data-rank-anchor]').forEach((button) => {
                button.addEventListener('click', () => {
                    const anchorId = button.getAttribute('data-rank-anchor');
                    if (typeof window.scrollToSubAnchor === 'function') {
                        window.scrollToSubAnchor(anchorId, button);
                        return;
                    }
                    document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
            });
        };
        if (teacherUiRenderCache.townshipDataRef === townshipData
            && teacherUiRenderCache.townshipAveragesRef === townshipAverages
            && teacherUiRenderCache.townshipSignature === townshipSignature
            && teacherUiRenderCache.townshipHtml) {
            rebuildTownshipSideNav(teacherUiRenderCache.townshipAnchors);
            container.innerHTML = teacherUiRenderCache.townshipQuickNavHtml + teacherUiRenderCache.townshipHtml;
            bindTownshipJumpLinks();
            return;
        }

        const buildFallbackTownshipAverage = (rankingData) => {
            const sourceRows = (rankingData || []).filter((row) => row.type === 'school' && teacherToNumber(row.studentCount, 0) > 0);
            const rows = sourceRows.length ? sourceRows : (rankingData || []).filter((row) => teacherToNumber(row.studentCount, 0) > 0);
            let count = 0;
            let avgTotal = 0;
            let excTotal = 0;
            let passTotal = 0;
            rows.forEach((row) => {
                const rowCount = teacherToNumber(row.studentCount, 0);
                if (rowCount <= 0) return;
                count += rowCount;
                avgTotal += teacherToNumber(row.avg, 0) * rowCount;
                excTotal += teacherToNumber(row.excellentRate, 0) * rowCount;
                passTotal += teacherToNumber(row.passRate, 0) * rowCount;
            });
            if (count <= 0) return null;
            return {
                avg: avgTotal / count,
                excRate: excTotal / count,
                passRate: passTotal / count,
                count,
                source: sourceRows.length ? 'ranking-schools' : 'ranking-rows'
            };
        };
        const formatBenchmarkComparison = (value, benchmark) => {
            const numericValue = teacherToNumber(value, NaN);
            const numericBenchmark = teacherToNumber(benchmark, NaN);
            if (!Number.isFinite(numericValue) || !Number.isFinite(numericBenchmark) || Math.abs(numericBenchmark) < 1e-9) {
                return { text: '—', value: null };
            }
            const delta = ((numericValue - numericBenchmark) / numericBenchmark) * 100;
            return { text: `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}%`, value: delta };
        };
        const comparisonClassName = (info) => {
            if (!info || info.value === null) return 'rank-muted';
            return info.value >= 0 ? 'positive-percent' : 'negative-percent';
        };
        const subjectAnchors = [];
        const renderTeacherRankQuickView = (subject, rankingData) => {
            const teacherRows = (rankingData || [])
                .filter((item) => item.type === 'teacher')
                .slice()
                .sort((a, b) => teacherToNumber(a.rankAvg, 99999) - teacherToNumber(b.rankAvg, 99999))
                .slice(0, 8);
            if (!teacherRows.length) return '';
            return `
                <div class="teacher-township-quick-view" aria-label="${teacherEscapeHtml(subject)}教师排名速览">
                    ${teacherRows.map((item) => `
                        <div class="teacher-township-quick-card">
                            <strong>${teacherEscapeHtml(item.name)}</strong>
                            <span>均分镇排 ${teacherEscapeHtml(item.rankAvg)}</span>
                            <span>优秀率 ${teacherEscapeHtml(item.rankExc)}</span>
                            <span>及格率 ${teacherEscapeHtml(item.rankPass)}</span>
                        </div>
                    `).join('')}
                </div>
            `;
        };

        let htmlAll = '';
        teacherAnalysisSubjects.forEach((subject) => {
            if (visibleSubjectSet && visibleSubjectSet.size > 0 && !visibleSubjectSet.has(normalizeSubjectFn(subject))) return;
            const rankingData = window.TOWNSHIP_RANKING_DATA?.[subject];
            if (!rankingData?.length) return;
            const subjectLabel = typeof window.getConfiguredDisplaySubjectLabel === 'function'
                ? window.getConfiguredDisplaySubjectLabel(subject)
                : subject;
            const subjectNotice = typeof window.getConfiguredDisplaySubjectNotice === 'function'
                ? window.getConfiguredDisplaySubjectNotice(subject)
                : '';
            const townshipAvg = townshipAverages[subject] || buildFallbackTownshipAverage(rankingData);
            let tbodyHtml = '';
            rankingData.forEach((item) => {
                const avgComparison = formatBenchmarkComparison(item.avg, townshipAvg?.avg);
                const excComparison = formatBenchmarkComparison(item.excellentRate, townshipAvg?.excRate);
                const passComparison = formatBenchmarkComparison(item.passRate, townshipAvg?.passRate);
                const typeClass = item.type === 'teacher' ? 'text-blue' : '';
                const rowClass = item.type === 'teacher' ? 'analysis-row-emphasis' : '';
                const badgeClass = item.type === 'teacher'
                    ? 'analysis-row-badge analysis-row-badge-teacher'
                    : 'analysis-row-badge analysis-row-badge-school';
                const typeText = item.type === 'teacher' ? '教师' : '学校';
                tbodyHtml += `
                    <tr class="${rowClass}">
                        <td data-label="教师/学校" class="${typeClass}">${teacherEscapeHtml(item.name)}</td>
                        <td data-label="类型"><span class="${badgeClass}">${typeText}</span></td>
                        <td data-label="平均分">${formatRankDisplayFn(item.avg, item.rankAvg, 'teacher')}</td>
                        <td data-label="与镇均比" class="${comparisonClassName(avgComparison)}">${teacherEscapeHtml(avgComparison.text)}</td>
                        <td data-label="镇排"><span class="teacher-rank-badge" aria-label="均分镇排 ${teacherEscapeHtml(item.rankAvg)}">${teacherEscapeHtml(item.rankAvg)}</span></td>
                        <td data-label="优秀率">${formatRankDisplayFn(item.excellentRate, item.rankExc, 'teacher', true)}</td>
                        <td data-label="与镇均比" class="${comparisonClassName(excComparison)}">${teacherEscapeHtml(excComparison.text)}</td>
                        <td data-label="镇排"><span class="teacher-rank-badge" aria-label="优秀率镇排 ${teacherEscapeHtml(item.rankExc)}">${teacherEscapeHtml(item.rankExc)}</span></td>
                        <td data-label="及格率">${formatRankDisplayFn(item.passRate, item.rankPass, 'teacher', true)}</td>
                        <td data-label="与镇均比" class="${comparisonClassName(passComparison)}">${teacherEscapeHtml(passComparison.text)}</td>
                        <td data-label="镇排"><span class="teacher-rank-badge" aria-label="及格率镇排 ${teacherEscapeHtml(item.rankPass)}">${teacherEscapeHtml(item.rankPass)}</span></td>
                    </tr>
                `;
            });
            const anchorId = `rank-anchor-${subject}`;
            subjectAnchors.push({ subject, anchorId, count: rankingData.length });
            const townshipThresholds = teacherResolveDisplayThresholds(subject, null);
            htmlAll += `
                <div id="${anchorId}" class="anchor-target analysis-anchor-panel analysis-generated-panel">
                    <div class="sub-header analysis-section-head analysis-generated-header">
                        <span title="${teacherEscapeHtml(subjectNotice)}">${teacherEscapeHtml(subjectLabel)} 教师乡镇排名</span>
                        <span class="analysis-generated-meta">
                            <span class="analysis-table-tag">共 ${teacherEscapeHtml(rankingData.length)} 条</span>
                            <span class="analysis-table-tag">含外校整体数据</span>
                        </span>
                    </div>
                    <div class="analysis-generated-note">${teacherEscapeHtml(subjectNotice || '教师与学校数据同表展示，便于对照镇均水平、乡镇排名和学科整体波动。')}</div>
                    ${renderTeacherRankQuickView(subject, rankingData)}
                    <div class="table-wrap analysis-table-shell">
                        <table class="comparison-table analysis-generated-table">
                            <thead>
                                <tr>
                                    <th>教师/学校</th>
                                    <th>类型</th>
                                    <th>平均分</th>
                                    <th>与镇均比</th>
                                    <th>镇排</th>
                                    <th>优秀率${townshipThresholds.excText !== '-' ? `<div style="font-size:11px; font-weight:500; color:#64748b;">≥${teacherEscapeHtml(townshipThresholds.excText)}分</div>` : ''}</th>
                                    <th>与镇均比</th>
                                    <th>镇排</th>
                                    <th>及格率${townshipThresholds.passText !== '-' ? `<div style="font-size:11px; font-weight:500; color:#64748b;">≥${teacherEscapeHtml(townshipThresholds.passText)}分</div>` : ''}</th>
                                    <th>与镇均比</th>
                                    <th>镇排</th>
                                </tr>
                            </thead>
                            <tbody>${tbodyHtml}</tbody>
                        </table>
                    </div>
                </div>
            `;
        });

        if (!htmlAll) {
            if (sideNav) sideNav.innerHTML = '';
            container.innerHTML = '<div class="analysis-empty-state">当前角色下暂无可见学科的教师乡镇排名数据</div>';
            return;
        }
        const quickNavHtml = subjectAnchors.length
            ? `<div class="teacher-township-jumpbar analysis-generated-panel">
                    <div>
                        <strong>教师乡镇排名快速查看</strong>
                        <span>点击学科直接定位，无需逐屏查找。</span>
                    </div>
                    <div class="teacher-township-jumpbar-links">
                        ${subjectAnchors.map(item => `<button type="button" data-rank-anchor="${teacherEscapeHtml(item.anchorId)}">${teacherEscapeHtml(item.subject)}<em>${teacherEscapeHtml(item.count)}</em></button>`).join('')}
                    </div>
                </div>`
            : '';
        if (sideNav) rebuildTownshipSideNav(subjectAnchors.map((item) => ({
            ...item,
            subjectLabel: typeof window.getConfiguredDisplaySubjectLabel === 'function'
                ? window.getConfiguredDisplaySubjectLabel(item.subject)
                : item.subject
        })));
        teacherUiRenderCache.townshipDataRef = townshipData;
        teacherUiRenderCache.townshipAveragesRef = townshipAverages;
        teacherUiRenderCache.townshipSignature = townshipSignature;
        teacherUiRenderCache.townshipHtml = htmlAll;
        teacherUiRenderCache.townshipQuickNavHtml = quickNavHtml;
        teacherUiRenderCache.townshipAnchors = subjectAnchors.map((item) => ({
            ...item,
            subjectLabel: typeof window.getConfiguredDisplaySubjectLabel === 'function'
                ? window.getConfiguredDisplaySubjectLabel(item.subject)
                : item.subject
        }));
        container.innerHTML = quickNavHtml + htmlAll;
        bindTownshipJumpLinks();
    }

    function teacherFormatFocusList(list, emptyText = '暂无') {
        const rows = (list || []).slice(0, 8);
        if (!rows.length) return emptyText;
        return rows
            .map((row) => `${row.name}${row.className ? `(${row.className})` : ''}${Number.isFinite(row.score) ? ` ${row.score}` : ''}`)
            .join('、');
    }

    const TEACHER_FOCUS_META = {
        excellentEdges: { label: '培优', title: '培优边缘生', color: '#0f766e', empty: '暂无培优边缘生' },
        passEdges: { label: '临界', title: '及格临界生', color: '#1d4ed8', empty: '暂无及格临界生' },
        lowRisk: { label: '辅差', title: '辅差关注生', color: '#b45309', empty: '暂无辅差关注生' }
    };

    function teacherJsonAttr(value) {
        return teacherEscapeHtml(JSON.stringify(String(value || '')));
    }

    function renderTeacherFocusButton(teacher, subject, type, data) {
        const meta = TEACHER_FOCUS_META[type] || TEACHER_FOCUS_META.passEdges;
        const rows = data?.focusTargets?.[type] || [];
        return `
            <button
                type="button"
                class="teacher-focus-chip"
                data-teacher="${teacherEscapeHtml(teacher)}"
                data-subject="${teacherEscapeHtml(subject)}"
                data-focus-type="${teacherEscapeHtml(type)}"
                ${uiDeclaredAttrs('click', 'showTeacherFocusTargetsFromButton', '$this')}
                title="点击查看${teacherEscapeHtml(meta.title)}名单和班级"
                style="border:1px solid ${meta.color}; color:${meta.color}; background:#fff; border-radius:999px; padding:3px 8px; font-size:12px; font-weight:800; cursor:pointer; margin:2px;"
            >${teacherEscapeHtml(meta.label)} ${rows.length}</button>
        `;
    }

    function renderTeacherFocusSummaryCell(teacher, subject, data) {
        const title = [
            `培优: ${(data.focusTargets?.excellentEdges || []).slice(0, 6).map((row) => `${row.name}(${row.className || '-'}/${row.score})`).join('、') || '暂无'}`,
            `临界: ${(data.focusTargets?.passEdges || []).slice(0, 6).map((row) => `${row.name}(${row.className || '-'}/${row.score})`).join('、') || '暂无'}`,
            `辅差: ${(data.focusTargets?.lowRisk || []).slice(0, 6).map((row) => `${row.name}(${row.className || '-'}/${row.score})`).join('、') || '暂无'}`
        ].join(' | ');
        return `
            <div title="${teacherEscapeHtml(title)}" style="display:flex; align-items:center; justify-content:center; gap:3px; flex-wrap:wrap;">
                ${renderTeacherFocusButton(teacher, subject, 'excellentEdges', data)}
                ${renderTeacherFocusButton(teacher, subject, 'passEdges', data)}
                ${renderTeacherFocusButton(teacher, subject, 'lowRisk', data)}
            </div>
        `;
    }

    function showTeacherFocusTargets(teacher, subject, type) {
        const stats = getTeacherStats();
        const data = stats?.[teacher]?.[subject];
        const meta = TEACHER_FOCUS_META[type] || TEACHER_FOCUS_META.passEdges;
        const rows = Array.isArray(data?.focusTargets?.[type]) ? data.focusTargets[type] : [];
        const title = `${teacher} / ${subject} · ${meta.title}`;
        const html = rows.length ? `
            <div style="text-align:left;">
                <div style="margin-bottom:10px; color:#64748b; font-size:13px;">共 ${rows.length} 人。点击姓名可跳转到学生成绩单，便于继续查看个人成绩、排名和家校材料。</div>
                <div class="table-wrap analysis-table-shell" style="max-height:55vh; overflow:auto;">
                    <table class="analysis-generated-table" style="width:100%; font-size:13px;">
                        <thead><tr><th>班级</th><th>姓名</th><th>当前分</th><th>差距</th><th>操作</th></tr></thead>
                        <tbody>
                            ${rows.map((row) => {
                                const gapText = Number.isFinite(row.gap) ? Math.abs(row.gap).toFixed(1) : '-';
                                const school = row.school || window.MY_SCHOOL || '';
                                return `
                                    <tr>
                                        <td>${teacherEscapeHtml(row.className || '-')}</td>
                                        <td><strong>${teacherEscapeHtml(row.name || '-')}</strong></td>
                                        <td>${Number.isFinite(row.score) ? teacherEscapeHtml(row.score) : '-'}</td>
                                        <td>${gapText}</td>
                                        <td>
                                            <button type="button" class="btn btn-sm btn-blue"
                                                ${uiDeclaredAttrs('click', 'openStudentSubjectDialogOrJump', String(row.name || ''), String(school || ''), String(row.className || ''), String(subject || ''), { focusLabel: String(meta.title || ''), gap: Number.isFinite(row.gap) ? Number(row.gap) : null })}>
                                                查看${teacherEscapeHtml(subject)}情况
                                            </button>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        ` : `<div style="padding:24px; color:#64748b;">${teacherEscapeHtml(meta.empty)}</div>`;
        if (window.Swal && typeof window.Swal.fire === 'function') {
            window.Swal.fire({
                title: teacherEscapeHtml(title),
                html,
                width: 760,
                confirmButtonText: '关闭',
                confirmButtonColor: meta.color
            });
        } else {
            window.UI.alert(`${title}\n${rows.map((row) => `${row.className || '-'} ${row.name || '-'} ${row.score ?? '-'}`).join('\n') || meta.empty}`);
        }
    }

    // Former inline fallback: open the subject dialog when available, otherwise jump to the student.
    function openStudentSubjectDialogOrJump(name, school, className, subject, context) {
        if (typeof window.openStudentSubjectDialog === 'function') {
            return window.openStudentSubjectDialog(name, school, className, subject, context);
        }
        if (typeof window.jumpToStudent === 'function') return window.jumpToStudent(name, school, className);
        return undefined;
    }

    function showTeacherFocusTargetsFromButton(button) {
        if (!button) return;
        showTeacherFocusTargets(button.dataset.teacher || '', button.dataset.subject || '', button.dataset.focusType || 'passEdges');
    }

    function renderTeacherComparisonTableV2() {
        const container = document.getElementById('teacherComparisonTable');
        const stats = getTeacherStats();
        if (!container) return;
        if (!Object.keys(stats).length) {
            container.innerHTML = `
                <tbody>
                    <tr>
                        <td colspan="14">
                            <div class="analysis-empty-state">暂无教师统计数据</div>
                        </td>
                    </tr>
                </tbody>
            `;
            return;
        }

        const signature = teacherBuildUiStatsSignature(stats, [
            'comparison',
            window.innerWidth <= 860 ? 'mobile' : 'desktop'
        ].join('|'));
        if (teacherUiRenderCache.comparisonSignature === signature && teacherUiRenderCache.comparisonHtml) {
            if (container.dataset.teacherComparisonSignature !== signature) {
                container.classList.add('comparison-table');
                container.innerHTML = teacherUiRenderCache.comparisonHtml;
                container.dataset.teacherComparisonSignature = signature;
                if (typeof window.refreshResponsiveMobileTables === 'function') {
                    window.refreshResponsiveMobileTables(container.closest('.section') || container);
                }
            }
            return;
        }

        const subjectTeachers = {};
        Object.keys(stats).forEach((teacherName) => {
            Object.keys(stats[teacherName] || {}).forEach((subject) => {
                if (!subjectTeachers[subject]) subjectTeachers[subject] = [];
                subjectTeachers[subject].push({ teacher: teacherName, data: stats[teacherName][subject] });
            });
        });

        const weightConfig = teacherGetWeightConfig();
        let tableHtml = `
            <thead>
                <tr>
                    <th rowspan="2">教师</th>
                    <th rowspan="2">班级</th>
                    <th rowspan="2">实考</th>
                    <th rowspan="2">共同样本</th>
                    <th rowspan="2">样本变动</th>
                    <th rowspan="2">均分</th>
                    <th rowspan="2" title="按系统现有两率一分标准折算，同校同学科比较">联考赋分(${weightConfig.total})</th>
                    <th rowspan="2" title="按最近一次历史考试的匹配学生做超预期修正，范围约 ±20">基线校正</th>
                    <th colspan="3" style="background:#dcfce7; color:#166534;">三率指标</th>
                    <th rowspan="2">转化分</th>
                    <th rowspan="2">重点学生</th>
                    <th rowspan="2" style="background:#fef3c7; color:#92400e;">教学质量分</th>
                </tr>
                <tr>
                    <th>优秀率</th>
                    <th>及格率</th>
                    <th>低分率</th>
                </tr>
            </thead>
            <tbody>
        `;

        Object.keys(subjectTeachers).sort(sortSubjectsFn).forEach((subject) => {
            const firstTeacherData = subjectTeachers[subject]?.[0]?.data || null;
            const subjectThresholds = teacherResolveDisplayThresholds(subject, firstTeacherData);
            const thresholdBadge = (subjectThresholds.excText !== '-' || subjectThresholds.passText !== '-')
                ? `<span style="margin-left:12px; font-weight:500; font-size:12px; color:#475569;">本次划线：优秀 ≥ ${teacherEscapeHtml(subjectThresholds.excText)}分 · 及格 ≥ ${teacherEscapeHtml(subjectThresholds.passText)}分 · 低分 &lt; ${teacherEscapeHtml(subjectThresholds.lowText)}分</span>`
                : '';
            tableHtml += `<tr style="background:#f1f5f9; font-weight:bold; color:#64748b;"><td colspan="14" style="text-align:left; padding-left:15px;">${teacherEscapeHtml(subject)}${thresholdBadge}</td></tr>`;
            subjectTeachers[subject]
                .sort((left, right) => teacherToNumber(right.data.fairScore, 0) - teacherToNumber(left.data.fairScore, 0))
                .forEach((item) => {
                    const data = item.data;
                    const rowThresholds = teacherResolveDisplayThresholds(subject, data);
                    const baselineClass = teacherToNumber(data.baselineAdjustment, 0) >= 0 ? 'text-green' : 'text-red';
                    const lowStyle = teacherToNumber(data.lowRate, 0) >= 0.12 ? 'color:#dc2626; font-weight:700;' : 'color:#334155;';
                    const sampleTone = data.sampleWarning ? 'color:#b45309; font-weight:700;' : 'color:#334155;';
                    const baselineTitle = `基线覆盖 ${data.baselineCoverageText || '0%'}；预计均分 ${teacherToNumber(data.expectedAvg, 0).toFixed(2)}；预计优率 ${teacherFormatPercent(data.expectedExcellentRate, 1)}；预计及格率 ${teacherFormatPercent(data.expectedPassRate, 1)}；预计低分率 ${teacherFormatPercent(data.expectedLowRate, 1)}；任课连续性 ${data.teacherContinuityText || '任课连续'}${data.baselineExamId ? `；基线 ${data.baselineExamId}` : ''}`;
                    const sampleChangeText = (data.previousSampleCount || 0) > 0
                        ? `新增 ${data.addedSampleCount || 0} / 缺考退出 ${data.exitedSampleCount || 0}`
                        : '暂无基线';
                    const conversionText = `${teacherToNumber(data.conversionScore, 50).toFixed(1)}${teacherToNumber(data.conversionAdjustment, 0) ? ` (${teacherFormatSigned(data.conversionAdjustment, 1)})` : ''}`;
                    tableHtml += `
                        <tr>
                            <td><strong>${teacherEscapeHtml(item.teacher)}</strong></td>
                            <td>${teacherEscapeHtml(data.classesText || data.classes || '-')}</td>
                            <td>${teacherEscapeHtml(data.studentCount)}</td>
                            <td title="${teacherEscapeHtml(data.sampleDetailText || '')}" style="${sampleTone}">
                                <div>${teacherEscapeHtml((data.previousSampleCount || 0) > 0 ? (data.commonSampleCount || 0) : '—')}</div>
                                <div style="font-size:11px; color:#64748b;">稳定 ${teacherEscapeHtml((data.previousSampleCount || 0) > 0 ? (data.sampleStabilityText || '0%') : '待历史样本')}</div>
                            </td>
                            <td title="${teacherEscapeHtml(data.sampleDetailText || '')}" style="${sampleTone}">
                                <div>${teacherEscapeHtml(sampleChangeText)}</div>
                                <div style="font-size:11px; color:#64748b;">上次 ${teacherEscapeHtml(data.previousSampleCount || 0)}</div>
                            </td>
                            <td style="font-weight:700;">${teacherEscapeHtml(data.avg)}</td>
                            <td title="${teacherEscapeHtml(`均分赋分 ${teacherToNumber(data.ratedAvg, 0).toFixed(1)}，优率赋分 ${teacherToNumber(data.ratedExc, 0).toFixed(1)}，及格赋分 ${teacherToNumber(data.ratedPass, 0).toFixed(1)}`)}">
                                <div style="font-weight:700; color:#0369a1;">${teacherToNumber(data.leagueScoreRaw, 0).toFixed(1)}</div>
                                <div style="font-size:11px; color:#64748b;">折算 ${teacherToNumber(data.leagueScore, 0).toFixed(1)} / 100</div>
                            </td>
                            <td class="${baselineClass}" title="${teacherEscapeHtml(baselineTitle)}" style="font-weight:700;">
                                <div>${teacherFormatSigned(data.baselineAdjustment, 1)}</div>
                                <div style="font-size:11px; color:#64748b;">覆盖 ${teacherEscapeHtml(data.baselineCoverageText || '0%')}</div>
                            </td>
                            <td>
                                <div style="font-weight:700;">${teacherFormatPercent(data.excellentRate, 1)}</div>
                                <div style="font-size:11px; color:#64748b;">≥${teacherEscapeHtml(rowThresholds.excText)}分</div>
                            </td>
                            <td>
                                <div style="font-weight:700;">${teacherFormatPercent(data.passRate, 1)}</div>
                                <div style="font-size:11px; color:#64748b;">≥${teacherEscapeHtml(rowThresholds.passText)}分</div>
                            </td>
                            <td style="${lowStyle}">
                                <div>${teacherFormatPercent(data.lowRate, 1)}</div>
                                <div style="font-size:11px; color:#64748b; font-weight:500;">&lt;${teacherEscapeHtml(rowThresholds.lowText)}分</div>
                            </td>
                            <td title="${teacherEscapeHtml(`${data.conversionSummary || '暂无转化样本'}；${data.conversionMetrics?.detail || ''}`)}" style="font-size:12px;">
                                <div style="font-weight:700; color:#0369a1;">${conversionText}</div>
                                <div style="font-size:11px; color:#64748b;">${teacherEscapeHtml(data.conversionSummary || '暂无转化')}</div>
                            </td>
                            <td style="font-size:12px;">${renderTeacherFocusSummaryCell(item.teacher, subject, data)}</td>
                            <td style="background:#fffbeb; font-weight:800; color:#b45309; font-size:1.1em;">
                                <div>${teacherToNumber(data.fairScore, 0).toFixed(1)}</div>
                                <div style="font-size:11px; color:#92400e;">同科第 ${teacherEscapeHtml(data.fairRank || '-')} 名</div>
                            </td>
                        </tr>
                    `;
                });
        });

        tableHtml += '</tbody>';
        teacherUiRenderCache.comparisonSignature = signature;
        teacherUiRenderCache.comparisonHtml = tableHtml;
        container.dataset.teacherComparisonSignature = signature;
        container.classList.add('comparison-table');
        container.innerHTML = tableHtml;
        if (typeof window.refreshResponsiveMobileTables === 'function') {
            window.refreshResponsiveMobileTables(container.closest('.section') || container);
        }
    }

    function ensureTeacherModalDom() {
        if (typeof window.ensureLazySectionLoaded === 'function') {
            window.ensureLazySectionLoaded('teacherModal');
        }
        const modal = document.getElementById('teacherModal');
        if (modal && document.body && modal.parentElement !== document.body) {
            document.body.appendChild(modal);
        }
        return modal;
    }

    function bindTeacherModalEvents() {
        if (window.__TEACHER_ANALYSIS_MODAL_BOUND__) return true;
        const modal = ensureTeacherModalDom();
        const closeButton = document.getElementById('closeModal');
        if (!modal || !closeButton) return false;

        closeButton.addEventListener('click', () => {
            const currentModal = document.getElementById('teacherModal');
            if (currentModal) currentModal.style.display = 'none';
        });
        window.addEventListener('click', (event) => {
            const currentModal = document.getElementById('teacherModal');
            if (currentModal && event.target === currentModal) currentModal.style.display = 'none';
        });
        window.__TEACHER_ANALYSIS_MODAL_BOUND__ = true;
        return true;
    }

    function showTeacherDetailsV2(teacher, subject) {
        const stats = getTeacherStats();
        const data = stats[teacher] ? stats[teacher][subject] : null;
        if (!data) {
            if (window.UI) window.UI.toast('当前筛选范围下暂无该教师该学科数据', 'warning');
            return;
        }
        bindTeacherModalEvents();
        const modal = ensureTeacherModalDom();
        const table = document.getElementById('modalSubjectTable');
        const progressEl = document.getElementById('modalAvgProgress');
        if (!modal || !table || !progressEl) return;

        const nameEl = document.getElementById('modalTeacherName');
        const avgEl = document.getElementById('modalAvgScore');
        const excEl = document.getElementById('modalExcellentRate');
        const passEl = document.getElementById('modalPassRate');
        const avgCompareEl = document.getElementById('modalAvgComparison');
        if (nameEl) nameEl.textContent = `${teacher} - ${subject} 教学详情`;
        if (avgEl) avgEl.textContent = data.avg;
        if (excEl) excEl.textContent = teacherFormatPercent(data.excellentRate, 1);
        if (passEl) passEl.textContent = teacherFormatPercent(data.passRate, 1);

        const expectedAvg = teacherToNumber(data.expectedAvg, NaN);
        const actualAvg = teacherToNumber(data.avgValue, NaN);
        const hasExpectedBenchmark = Number.isFinite(expectedAvg) && expectedAvg > 0 && Number.isFinite(actualAvg);
        const avgComparison = hasExpectedBenchmark ? ((actualAvg - expectedAvg) / expectedAvg) * 100 : null;
        if (avgCompareEl) avgCompareEl.textContent = hasExpectedBenchmark ? `${avgComparison >= 0 ? '+' : ''}${avgComparison.toFixed(1)}%` : '—';
        const avgProgress = hasExpectedBenchmark ? Math.min(Math.max(50 + avgComparison, 0), 100) : 50;
        progressEl.style.width = `${avgProgress}%`;
        progressEl.className = hasExpectedBenchmark ? (avgComparison >= 0 ? 'progress-good' : 'progress-poor') : 'progress-neutral';
        progressEl.style.backgroundColor = hasExpectedBenchmark ? (avgComparison >= 0 ? '#22c55e' : '#ef4444') : '#94a3b8';

        const thead = table.querySelector('thead');
        const tbody = table.querySelector('tbody');
        const modalThresholds = teacherResolveDisplayThresholds(subject, data);
        if (thead) {
            thead.innerHTML = `
                <tr>
                    <th>学科</th>
                    <th>实际均分</th>
                    <th>预计均分</th>
                    <th>优秀率(实/预)<div style="font-size:11px; font-weight:500; color:#64748b;">≥${teacherEscapeHtml(modalThresholds.excText)}分</div></th>
                    <th>及格率(实/预)<div style="font-size:11px; font-weight:500; color:#64748b;">≥${teacherEscapeHtml(modalThresholds.passText)}分</div></th>
                    <th>低分率(实/预)<div style="font-size:11px; font-weight:500; color:#64748b;">&lt;${teacherEscapeHtml(modalThresholds.lowText)}分</div></th>
                    <th>基线校正</th>
                </tr>
            `;
        }
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td>${teacherEscapeHtml(subject)}</td>
                    <td>${teacherToNumber(data.avgValue, 0).toFixed(2)}</td>
                    <td>${teacherToNumber(data.expectedAvg, 0).toFixed(2)}</td>
                    <td>${teacherFormatPercent(data.excellentRate, 1)} / ${teacherFormatPercent(data.expectedExcellentRate, 1)}</td>
                    <td>${teacherFormatPercent(data.passRate, 1)} / ${teacherFormatPercent(data.expectedPassRate, 1)}</td>
                    <td>${teacherFormatPercent(data.lowRate, 1)} / ${teacherFormatPercent(data.expectedLowRate, 1)}</td>
                    <td class="${teacherToNumber(data.baselineAdjustment, 0) >= 0 ? 'positive-percent' : 'negative-percent'}">${teacherFormatSigned(data.baselineAdjustment, 1)}</td>
                </tr>
            `;
        }

        let extra = document.getElementById('teacherModalExtra');
        if (!extra && table.parentNode) {
            extra = document.createElement('div');
            extra.id = 'teacherModalExtra';
            extra.style.marginBottom = '16px';
            table.parentNode.insertBefore(extra, table);
        }
        if (extra) {
            extra.innerHTML = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:12px; margin-bottom:14px;">
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">联考赋分</div>
                        <div style="font-size:22px; font-weight:800; color:#0f172a;">${teacherToNumber(data.leagueScoreRaw, 0).toFixed(1)}</div>
                        <div style="font-size:12px; color:#64748b;">折算 ${teacherToNumber(data.leagueScore, 0).toFixed(1)} / 100</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">基线校正</div>
                        <div style="font-size:22px; font-weight:800; color:${teacherToNumber(data.baselineAdjustment, 0) >= 0 ? '#15803d' : '#dc2626'};">${teacherFormatSigned(data.baselineAdjustment, 1)}</div>
                        <div style="font-size:12px; color:#64748b;">覆盖 ${teacherEscapeHtml(data.baselineCoverageText || '0%')}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">教学质量分</div>
                        <div style="font-size:22px; font-weight:800; color:#b45309;">${teacherToNumber(data.fairScore, 0).toFixed(1)}</div>
                        <div style="font-size:12px; color:#64748b;">同科第 ${teacherEscapeHtml(data.fairRank || '-')} 名</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">置信 / 工作量</div>
                        <div style="font-size:22px; font-weight:800; color:#0f172a;">${teacherToNumber(data.confidenceFactor, 1).toFixed(2)}</div>
                        <div style="font-size:12px; color:#64748b;">工作量修正 ${teacherFormatSigned(data.workloadAdjustment, 1)}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">共同样本</div>
                        <div style="font-size:22px; font-weight:800; color:${data.sampleWarning ? '#b45309' : '#0f172a'};">${teacherEscapeHtml((data.previousSampleCount || 0) > 0 ? (data.commonSampleCount || 0) : '—')}</div>
                        <div style="font-size:12px; color:#64748b;">稳定 ${teacherEscapeHtml((data.previousSampleCount || 0) > 0 ? (data.sampleStabilityText || '0%') : '待历史样本')}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">样本变动</div>
                        <div style="font-size:22px; font-weight:800; color:${data.sampleWarning ? '#b45309' : '#0f172a'};">${teacherEscapeHtml((data.previousSampleCount || 0) > 0 ? (data.sampleShiftCount || 0) : '—')}</div>
                        <div style="font-size:12px; color:#64748b;">${teacherEscapeHtml((data.previousSampleCount || 0) > 0 ? `新增 ${data.addedSampleCount || 0} · 缺考退出 ${data.exitedSampleCount || 0}` : '暂无基线样本')}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">转化分</div>
                        <div style="font-size:22px; font-weight:800; color:#0369a1;">${teacherToNumber(data.conversionScore, 50).toFixed(1)}</div>
                        <div style="font-size:12px; color:#64748b;">${teacherEscapeHtml(data.conversionSummary || '暂无转化样本')}${teacherToNumber(data.conversionAdjustment, 0) ? ` · 调整 ${teacherFormatSigned(data.conversionAdjustment, 1)}` : ''}</div>
                    </div>
                    <div class="bg-gray-50" style="padding:12px; border-radius:12px;">
                        <div style="font-size:12px; color:#64748b;">换老师保护</div>
                        <div style="font-size:22px; font-weight:800; color:${data.teacherChangeProtected ? '#b45309' : '#0f172a'};">${teacherEscapeHtml(data.teacherChangeProtected ? '已冻结' : '正常')}</div>
                        <div style="font-size:12px; color:#64748b;">${teacherEscapeHtml(data.teacherContinuityText || '任课连续')}</div>
                    </div>
                </div>
                <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px; background:#f8fafc;">
                    <div style="font-size:13px; font-weight:700; color:#334155; margin-bottom:10px;">培优 / 辅差名单</div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
                        <div>
                            <button type="button" ${uiDeclaredAttrs('click', 'showTeacherFocusTargets', String(teacher || ''), String(subject || ''), 'excellentEdges')} style="font-size:12px; color:#0f766e; font-weight:800; margin-bottom:4px; border:0; background:transparent; cursor:pointer; padding:0;">培优边缘生</button>
                            <div style="font-size:12px; color:#475569; line-height:1.7;">${teacherEscapeHtml(teacherFormatFocusList(data.focusTargets?.excellentEdges, '暂无培优边缘生'))}</div>
                        </div>
                        <div>
                            <button type="button" ${uiDeclaredAttrs('click', 'showTeacherFocusTargets', String(teacher || ''), String(subject || ''), 'passEdges')} style="font-size:12px; color:#1d4ed8; font-weight:800; margin-bottom:4px; border:0; background:transparent; cursor:pointer; padding:0;">及格临界生</button>
                            <div style="font-size:12px; color:#475569; line-height:1.7;">${teacherEscapeHtml(teacherFormatFocusList(data.focusTargets?.passEdges, '暂无及格临界生'))}</div>
                        </div>
                        <div>
                            <button type="button" ${uiDeclaredAttrs('click', 'showTeacherFocusTargets', String(teacher || ''), String(subject || ''), 'lowRisk')} style="font-size:12px; color:#b45309; font-weight:800; margin-bottom:4px; border:0; background:transparent; cursor:pointer; padding:0;">辅差关注生</button>
                            <div style="font-size:12px; color:#475569; line-height:1.7;">${teacherEscapeHtml(teacherFormatFocusList(data.focusTargets?.lowRisk, '暂无辅差关注生'))}</div>
                        </div>
                    </div>
                    <div style="margin-top:10px; font-size:12px; color:#64748b;">${teacherEscapeHtml(data.sampleDetailText || '')}</div>
                    <div style="margin-top:6px; font-size:12px; color:#64748b;">${teacherEscapeHtml(data.conversionMetrics?.detail || '')}</div>
                    <div style="margin-top:6px; font-size:12px; color:#64748b;">${teacherEscapeHtml(data.baselineExamId ? `历史基线：${data.baselineExamId}` : '未加载历史基线，当前仅使用本次成绩的联考赋分与当前群体均值进行校正。')}</div>
                </div>
            `;
        }

        modal.style.display = 'flex';
    }

    function exportTeacherComparisonExcelV2() {
        const user = getCurrentUserFn();
        const role = user?.role || 'guest';
        const exportStats = (role === 'teacher' || role === 'class_teacher') ? getTeacherStats() : (window.TEACHER_STATS || {});
        if (!Object.keys(exportStats).length) {
            window.UI.alert('请先进行教师分析');
            return;
        }

        const subjectSet = new Set();
        Object.values(exportStats).forEach((subjectMap) => Object.keys(subjectMap || {}).forEach((subject) => subjectSet.add(subject)));
        const workbook = window.XLSX.utils.book_new();
        const weightConfig = teacherGetWeightConfig();
        const rowsBySubject = {};

        Object.keys(exportStats).forEach((teacherName) => {
            Object.keys(exportStats[teacherName] || {}).forEach((subject) => {
                if (!rowsBySubject[subject]) rowsBySubject[subject] = [];
                rowsBySubject[subject].push({ teacherName, data: exportStats[teacherName][subject] });
            });
        });

        Object.keys(rowsBySubject).sort(sortSubjectsFn).forEach((subject) => {
            const rows = rowsBySubject[subject].sort((left, right) => teacherToNumber(right.data.fairScore, 0) - teacherToNumber(left.data.fairScore, 0));
            const wsData = [[
                '教师姓名', '学科', '任教班级', '人数', '均分',
                `联考赋分(${weightConfig.total})`, '联考赋分(折算100)', '基线校正', '基线覆盖',
                '上次样本', '共同样本', '新增样本', '缺考/退出', '样本稳定度',
                '任课连续性', '转化分', '转化调整',
                '预计均分', '优秀率', '预计优秀率', '及格率', '预计及格率', '低分率', '预计低分率',
                '工作量修正', '置信系数', '教学质量分', '同科排名',
                '培优边缘生', '及格临界生', '辅差关注生'
            ]];
            rows.forEach(({ teacherName, data }) => {
                wsData.push([
                    teacherName,
                    subject,
                    data.classesText || data.classes || '',
                    data.studentCount,
                    window.getExcelNum(teacherToNumber(data.avgValue, 0)),
                    window.getExcelNum(teacherToNumber(data.leagueScoreRaw, 0)),
                    window.getExcelNum(teacherToNumber(data.leagueScore, 0)),
                    window.getExcelNum(teacherToNumber(data.baselineAdjustment, 0)),
                    data.baselineCoverageText || '0%',
                    data.previousSampleCount || 0,
                    data.commonSampleCount || 0,
                    data.addedSampleCount || 0,
                    data.exitedSampleCount || 0,
                    data.sampleStabilityText || '0%',
                    data.teacherContinuityText || '',
                    window.getExcelNum(teacherToNumber(data.conversionScore, 50)),
                    window.getExcelNum(teacherToNumber(data.conversionAdjustment, 0)),
                    window.getExcelNum(teacherToNumber(data.expectedAvg, 0)),
                    window.getExcelPercent(teacherToNumber(data.excellentRate, 0)),
                    window.getExcelPercent(teacherToNumber(data.expectedExcellentRate, 0)),
                    window.getExcelPercent(teacherToNumber(data.passRate, 0)),
                    window.getExcelPercent(teacherToNumber(data.expectedPassRate, 0)),
                    window.getExcelPercent(teacherToNumber(data.lowRate, 0)),
                    window.getExcelPercent(teacherToNumber(data.expectedLowRate, 0)),
                    window.getExcelNum(teacherToNumber(data.workloadAdjustment, 0)),
                    window.getExcelNum(teacherToNumber(data.confidenceFactor, 1)),
                    window.getExcelNum(teacherToNumber(data.fairScore, 0)),
                    data.fairRank || '',
                    teacherFormatFocusList(data.focusTargets?.excellentEdges, ''),
                    teacherFormatFocusList(data.focusTargets?.passEdges, ''),
                    teacherFormatFocusList(data.focusTargets?.lowRisk, '')
                ]);
            });
            const sheetName = typeof window.buildSafeSheetName === 'function'
                ? window.buildSafeSheetName(subject, '教学质量')
                : String(subject || 'Sheet').slice(0, 31);
            window.XLSX.utils.book_append_sheet(workbook, window.XLSX.utils.aoa_to_sheet(wsData), sheetName);
        });

        const exportTag = typeof window.buildTeacherExportTag === 'function'
            ? window.buildTeacherExportTag(user, subjectSet)
            : new Date().toISOString().slice(0, 10);
        window.XLSX.writeFile(workbook, `教师教学质量明细_${exportTag}.xlsx`);
    }

    bindTeacherModalEvents();

    Object.assign(window, {
        renderTeacherTownshipRanking,
        teacherBuildCardList,
        teacherFormatFocusList,
        renderTeacherCards: renderTeacherCardsV2,
        renderTeacherCardsV2,
        calculatePerformanceLevel: calculatePerformanceLevelV2,
        calculatePerformanceLevelV2,
        renderTeacherComparisonTable: renderTeacherComparisonTableV2,
        renderTeacherComparisonTableV2,
        renderTeacherFocusSummaryCell,
        showTeacherFocusTargets,
        showTeacherFocusTargetsFromButton,
        openStudentSubjectDialogOrJump,
        showTeacherDetails: showTeacherDetailsV2,
        showTeacherDetailsV2,
        exportTeacherComparisonExcel: exportTeacherComparisonExcelV2,
        exportTeacherComparisonExcelV2
    });

    window.__TEACHER_ANALYSIS_UI_RUNTIME_PATCHED__ = true;
})();
