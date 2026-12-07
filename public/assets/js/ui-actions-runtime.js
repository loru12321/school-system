// 深色模式切换逻辑
function toggleDarkMode() {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    localStorage.setItem('theme-dark', isDark);
    // 定义颜色变量
    const textColor = isDark ? '#cbd5e1' : '#666';
    const gridColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';

    // 更新 Chart.js 全局默认配置
    if (window.Chart) {
        Chart.defaults.color = textColor;
        Chart.defaults.borderColor = gridColor;
    }

    // 刷新页面上已存在的特定图表实例
    // 注意：这里列出了你代码中定义过的所有图表实例变量
    const charts = [
        window.radarChartInstance,
        window.historyChartInstance,
        window.varianceChartInstance,
        window.segmentChartInstance,
        window.balanceChartInstance,
        window.schoolRadarInstance,
        window.schoolDistInstance,
        window.sankeyChartInstance, // 桑基图
        window.trendChartInstance   // 散点图
    ];

    charts.forEach(chart => {
        if (chart) {
            // 更新图表配置
            chart.options.scales.x && (chart.options.scales.x.grid.color = gridColor);
            chart.options.scales.y && (chart.options.scales.y.grid.color = gridColor);

            // 特殊处理雷达图
            if (chart.config.type === 'radar') {
                chart.options.scales.r.grid.color = gridColor;
                chart.options.scales.r.pointLabels.color = textColor;
            }

            chart.update(); // 重绘
        }
    });

    // 提示用户
    if (window.UI) UI.toast(isDark ? "🌙 已切换深色模式" : "☀️ 已切换浅色模式");
}

function openSpotlight() {
    const mask = document.getElementById('spotlight-mask');
    const input = document.getElementById('spotlight-input');
    if (mask) {
        const active = document.activeElement;
        if (active && active !== document.body) mask.__spotlightReturnFocus = active;
        mask.style.display = 'flex';
        mask.classList.add('is-open');
        mask.setAttribute('aria-hidden', 'false');
    }
    if (input) {
        input.value = '';
        input.focus();
    }
    // 命令面板：打开即列出全部模块分组（空查询默认态），无需先输入。
    if (typeof window.doSpotlightSearch === 'function') window.doSpotlightSearch();
}

function closeSpotlight() {
    const mask = document.getElementById('spotlight-mask');
    if (!mask) return;
    mask.style.display = 'none';
    mask.classList.remove('is-open');
    mask.setAttribute('aria-hidden', 'true');
    const returnFocus = mask.__spotlightReturnFocus;
    mask.__spotlightReturnFocus = null;
    if (returnFocus && typeof returnFocus.focus === 'function' && document.contains(returnFocus)) {
        setTimeout(() => returnFocus.focus(), 0);
    }
}

function showCertificate(name, honorType) {
    document.getElementById('cert-name').innerText = name;
    document.getElementById('cert-honor').innerText = honorType;
    document.getElementById('cert-exam-name').innerText = CONFIG.name || "本次考试";
    document.getElementById('cert-school-footer').innerText = MY_SCHOOL || "教务处";
    document.getElementById('cert-date').innerText = new Date().toLocaleDateString();
    document.getElementById('cert-modal').style.display = 'flex';
}

async function downloadCertificate() {
    const area = document.getElementById('cert-capture-area');
    const canvas = await html2canvas(area, { scale: 2 });
    const link = document.createElement('a');
    link.download = `奖状_${document.getElementById('cert-name').innerText}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
}

(() => {
    if (typeof window === 'undefined' || window.__UI_ACTIONS_DELEGATE_INSTALLED__) return;
    window.__UI_ACTIONS_DELEGATE_INSTALLED__ = true;

    const callGlobal = (name, ...args) => {
        const fn = window[name];
        if (typeof fn !== 'function') {
            console.warn(`[ui-actions] missing handler: ${name}`);
            return undefined;
        }
        return fn(...args);
    };

    const callObject = (objectName, method, ...args) => {
        const object = window[objectName];
        const fn = object?.[method];
        if (typeof fn !== 'function') {
            console.warn(`[ui-actions] missing handler: ${objectName}.${method}`);
            return undefined;
        }
        return fn.apply(object, args);
    };

    // Declarative replacements for former inline onclick/onchange handlers in
    // src/index.html: <button data-ui-action="call" data-ui-call="fnName"
    // data-ui-args='["literal", "$value"]'>. Only names in this allow-list can be
    // invoked; "$value" is replaced by the element's current value.
    const DECLARED_CALLS = new Set([
        'CloudManager.loadTeachers', 'CloudManager.saveTeachers', 'talkToData', 'batchGeneratePDF',
        'doQuery', 'onReportComparePeriodCountChange', 'printSingleReport', 'downloadSingleReportPDF',
        'analyzeMarginalStudents', 'exportMarginalStudents', 'CohortGrowth.updateClassSelectForSchool',
        'CohortGrowth.render', 'CohortGrowth.exportVolatility', 'renderTeacherAnalysisNow', 'exportTeacherAnalysis',
        'onTeacherComparePeriodCountChange', 'updateTeacherCompareTeacherSelect', 'renderTeacherMultiPeriodComparison',
        'renderAllTeachersMultiPeriodComparison', 'exportTeacherMultiPeriodComparison',
        'saveTeacherMultiPeriodCompareToCloud', 'viewCloudTeacherCompares', 'exportTeacherComparisonExcel',
        'exportTeacherTownshipRankExcel', 'renderCorrelationAnalysis', 'exportCorrelationExcel', 'printMarginalTickets',
        'exportMarginalTasks', 'updateMpClassSelect', 'generateMarginalTickets', 'MP_saveSnapshot',
        'MP_analyzeConversion', 'MP_deleteSnapshot', 'renderSeatGrid', 'addConflictPair', 'exportMutualAidGroups',
        'updateMutualAidSelects', 'renderMutualAidGroups',
        // Runtime-rendered HTML (public/assets/js/*), generated through uiDeclaredAttrs().
        'Auth.closeLoginPortalModal', 'Auth.logout', 'Auth.openLoginPortalModal', 'DataManager.deleteExamBatch',
        'DataManager.deleteHistoryExam', 'DataManager.deleteSchoolAliasMapping', 'DataManager.deleteStudent',
        'DataManager.deleteTarget', 'DataManager.deleteTeacher', 'DataManager.editStudent', 'DataManager.editTarget',
        'DataManager.editTeacher', 'DataManager.openSchoolAliasEditor', 'DataManager.renameHistoryExam',
        'DataManager.setCloudPanelView', 'DataManager.switchToExamBatch', 'DataManager.toggleExamBatchSelection',
        'DataManager.toggleStudentSelection', 'FB_applyScheme', 'FB_openSeatMap', 'IssueManager.openSubmitModal',
        'IssueManager.resolve', 'addTagToWidget', 'analyzeTargetGap', 'applySort', 'changeStdPage', 'clearFilter',
        'confirmFilter', 'exportAllTeachersMultiPeriodDiff', 'exportCountyAnalysisSection',
        'exportTownSubmoduleCompare', 'filterCheckboxList', 'generateCountySchoolHorizontalTable',
        'handleExcludedClick', 'handleHighClick', 'handleHighSchoolAdmissionClassClick',
        'handleHighSchoolAdmissionClick', 'handleIndicatorClick', 'jumpToStudent', 'openStudentSubjectDialogOrJump',
        'openTownSubmoduleCompareDialog', 'openUserPasswordModal', 'removeTagFromWidget', 'renderStudentComparePage',
        'restoreAutoSnapshot', 'saveTownSubmoduleCompareToCloud', 'setCountyAnalysisSchoolNameFromInput',
        'showTeacherDetails', 'showTeacherFocusTargets', 'showTeacherFocusTargetsFromButton', 'switchTab',
        'toggleAllCheckboxes', 'toggleClassGroup', 'toggleExcelMenu', 'toggleStudentDetail', 'updateStudentScore',
        'viewCloudTownSubmoduleCompares'
    ]);

    // Placeholders a data-ui-args array may contain:
    //   "$value" -> the element's current value
    //   "$this"  -> the element itself (former onclick="fn(this)")
    //   "$event" -> the DOM event (former onclick="fn(..., event)")
    // Everything else is passed through as JSON data, never evaluated.
    const readDeclaredArgs = (target, event) => {
        const raw = String(target?.dataset?.uiArgs || '').trim();
        if (!raw) return [];
        let args;
        try {
            args = JSON.parse(raw);
        } catch (error) {
            console.warn('[ui-actions] invalid data-ui-args', raw);
            return [];
        }
        return (Array.isArray(args) ? args : [args]).map((arg) => {
            if (arg === '$value') return target.value;
            if (arg === '$this') return target;
            if (arg === '$event') return event;
            return arg;
        });
    };

    const invokeDeclaredCall = (target, event) => {
        // data-ui-self-only: only react when the element itself was clicked, not a
        // descendant (former onclick="if(event.target===this) ...", e.g. modal backdrops).
        if (target?.dataset?.uiSelfOnly !== undefined && event && event.target !== target) return false;
        const name = String(target?.dataset?.uiCall || '').trim();
        if (!DECLARED_CALLS.has(name)) {
            console.warn(`[ui-actions] call not allowed: ${name}`);
            return undefined;
        }
        const args = readDeclaredArgs(target, event);
        const dot = name.indexOf('.');
        return dot === -1
            ? callGlobal(name, ...args)
            : callObject(name.slice(0, dot), name.slice(dot + 1), ...args);
    };

    let teacherChangeLoadPromise = null;
    const openTeacherChangeUi = (method) => {
        if (window.TeacherChangeRequestUI?.__loaded && typeof window.TeacherChangeRequestUI[method] === 'function') {
            return window.TeacherChangeRequestUI[method]();
        }
        if (!teacherChangeLoadPromise) {
            teacherChangeLoadPromise = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = './assets/js/teacher-change-request-runtime.js';
                s.onload = () => resolve(window.TeacherChangeRequestUI);
                s.onerror = () => { teacherChangeLoadPromise = null; reject(new Error('加载教师变更模块失败')); };
                document.head.appendChild(s);
            });
        }
        return teacherChangeLoadPromise
            .then((ui) => ui?.[method]?.())
            .catch((err) => window.UI?.alert?.(err?.message || '加载教师变更模块失败'));
    };
    window.__openTeacherChangeUi = openTeacherChangeUi;

    const ensureAdminWorkbenchStyle = () => {
        if (typeof document === 'undefined' || document.getElementById('adm-workbench-style')) return;
        const s = document.createElement('style');
        s.id = 'adm-workbench-style';
        s.textContent = '#admin-modal .adm-shell{max-width:1080px;width:min(1080px,calc(100vw - 24px));padding:0;overflow:hidden;display:flex;flex-direction:column;max-height:min(90dvh,840px)}.adm-header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:18px 22px 14px;border-bottom:1px solid #e2e8f0;background:#fff;flex-wrap:wrap}.adm-title{margin:0;font-size:17px;font-weight:700;color:#0f172a;display:flex;align-items:center;gap:8px}.adm-sub{margin:4px 0 0;font-size:12px;color:#64748b}.adm-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.adm-tabs{display:flex;gap:6px;padding:10px 22px;background:#f8fafc;border-bottom:1px solid #e2e8f0;overflow-x:auto;-webkit-overflow-scrolling:touch}.adm-tab{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:8px;border:1px solid transparent;background:transparent;color:#475569;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;transition:background-color 140ms ease,color 140ms ease,border-color 140ms ease}.adm-tab:hover{background:#e2e8f0;color:#0f172a}.adm-tab.is-active{background:#fff;color:#2563eb;border-color:#cbd5e1;box-shadow:0 1px 2px rgba(15,23,42,.05)}.adm-tab--danger.is-active{color:#dc2626;border-color:#fecaca}.adm-body{padding:18px 22px 22px;overflow-y:auto;flex:1;background:#f8fafc}.adm-panel{display:grid;gap:14px}.adm-panel[hidden]{display:none}.adm-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px}.adm-card--accent{border-color:#ddd6fe;background:#faf5ff}.adm-card--success{border-color:#bbf7d0;background:#f0fdf4}.adm-card--danger{border-color:#fecaca;background:#fef2f2}.adm-card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}.adm-card-head h4{margin:0;font-size:14px;font-weight:700;color:#0f172a;display:flex;align-items:center;gap:6px}.adm-card-head p{margin:4px 0 0;font-size:12px;color:#64748b}.adm-inline-actions{display:flex;gap:8px;flex-wrap:wrap}.adm-school-list{margin-top:12px;max-height:150px;overflow-y:auto;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;background:#f8fafc;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;font-size:12px}.adm-empty{grid-column:1/-1;text-align:center;padding:14px;color:#94a3b8}.adm-action-grid{margin-top:12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.adm-action-grid .btn{width:100%;justify-content:center;min-height:40px}.adm-form-grid{margin-top:12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.adm-field{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;color:#475569}.adm-field select,.adm-field input,.adm-field-input,.adm-inline-form input{width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;background:#fff;color:#0f172a}.adm-span-full{grid-column:1/-1}.adm-form-footer{margin-top:14px;display:flex;justify-content:flex-end}.adm-inline-form{margin-top:12px;display:flex;gap:10px;flex-wrap:wrap}.adm-inline-form input{flex:1;min-width:180px}.adm-status-box{margin-top:10px;padding:10px 12px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#334155;line-height:1.65}body.dark-mode .adm-header,body.dark-mode .adm-card,body.dark-mode .adm-tab.is-active{background:#1e293b;border-color:rgba(148,163,184,.2)}body.dark-mode .adm-tabs,body.dark-mode .adm-body,body.dark-mode .adm-school-list,body.dark-mode .adm-status-box{background:#0f172a;border-color:rgba(148,163,184,.16)}body.dark-mode .adm-title,body.dark-mode .adm-card-head h4{color:#f8fafc}@media(max-width:640px){.adm-header,.adm-tabs,.adm-body{padding-left:14px;padding-right:14px}.adm-action-grid,.adm-form-grid{grid-template-columns:1fr}}';
        (document.head || document.documentElement).appendChild(s);
    };
    ensureAdminWorkbenchStyle();

    let cloudAccountsWorkbenchPromise = null;
    window.ensureCloudAccountsWorkbenchLoaded = function (forceRefresh = false) {
        if (window.CloudAccountsWorkbench?.__loaded) {
            window.CloudAccountsWorkbench.mount(forceRefresh);
            return Promise.resolve(window.CloudAccountsWorkbench);
        }
        if (!cloudAccountsWorkbenchPromise) {
            cloudAccountsWorkbenchPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = './assets/js/cloud-accounts-workbench-runtime.js';
                script.onload = () => {
                    window.CloudAccountsWorkbench?.mount?.(forceRefresh);
                    resolve(window.CloudAccountsWorkbench);
                };
                script.onerror = () => reject(new Error('云端账号管理模块加载失败'));
                document.head.appendChild(script);
            }).catch((err) => {
                cloudAccountsWorkbenchPromise = null;
                console.warn(err);
            });
        }
        return cloudAccountsWorkbenchPromise;
    };

    const actionHandlers = {
        call: (target, event) => invokeDeclaredCall(target, event) === false ? false : undefined,
        'show-message': (target) => {
            const message = String(target?.dataset?.uiMessage || '').trim();
            if (message) window.alert(message);
        },
        'mobile-open-upload': () => {
            document.getElementById('mobile-manager-app')?.style.setProperty('display', 'none');
            document.getElementById('app')?.classList.remove('hidden');
            callGlobal('switchTab', 'upload');
        },
        'open-starter-guide': () => callGlobal('openStarterGuide'),
        'open-user-password': () => callGlobal('openUserPasswordModal'),
        'open-teacher-change-submit': () => openTeacherChangeUi('openSubmitDialog'),
        'open-teacher-change-review': () => openTeacherChangeUi('openReviewDialog'),
        'open-account-manager': () => {
            const adminModal = document.getElementById('admin-modal');
            if (adminModal) adminModal.style.display = 'none';
            window.AccountManager?.open?.();
        },
        'admin-switch-tab': (target) => {
            const tabKey = String(target?.dataset?.uiValue || '').trim();
            const modal = document.getElementById('admin-modal');
            if (!tabKey || !modal) return;
            modal.querySelectorAll('[data-admin-tab]').forEach((btn) => {
                const active = btn.dataset.adminTab === tabKey;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            modal.querySelectorAll('[data-admin-panel]').forEach((panel) => {
                const active = panel.dataset.adminPanel === tabKey;
                panel.classList.toggle('is-active', active);
                panel.hidden = !active;
            });
            if (tabKey === 'directory') {
                window.ensureCloudAccountsWorkbenchLoaded?.(false);
            }
        },
        'toggle-sidebar': () => callGlobal('toggleAppSidebar'),
        'open-spotlight': () => callGlobal('openSpotlight'),
        'open-admin-issues': () => window.IssueManager?.openAdminPanel?.(),
        'open-admin-accounts': () => callGlobal('openAdminCloudAccountModal'),
        'close-workspace-drawer': () => callGlobal('closeWorkspaceDrawer'),
        'auto-detect-school': () => callGlobal('autoDetectMySchool'),
        'load-demo-data': () => callGlobal('loadDemoData'),
        'switch-tab': (target) => callGlobal('switchTab', target?.dataset?.uiValue || ''),
        'run-auto-diagnosis': () => callGlobal('runAutoDiagnosis'),
        'scan-data-issues': () => callGlobal('scanDataIssues'),
        'run-data-doctor': () => callGlobal('runDataDoctor'),
        'clear-action-logs': () => callGlobal('clearActionLogs'),
        'save-project-snapshot': () => callGlobal('saveProjectSnapshot'),
        'download-template': (target) => callGlobal('downloadTemplate', target?.dataset?.uiValue || ''),
        'add-cohort': () => window.CohortManager?.addFromUI?.(),
        'reset-cohort-selection': () => callGlobal('resetCohortSelection'),
        'set-current-exam-meta': () => callGlobal('setCurrentExamMeta'),
        'archive-current-exam': () => callGlobal('archiveCurrentExam'),
        'unlock-archive': () => callGlobal('unlockArchive'),
        'load-exam-from-select': () => window.CohortDB?.loadExamFromSelect?.(),
        'show-compare-source': () => callGlobal('showMultiCompareDataSourceDiag'),
        'reset-system': () => callGlobal('resetSystem'),
        'scroll-into-view': (target) => {
            const id = String(target?.dataset?.uiTarget || '');
            document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start', inline: 'nearest' });
        },
        'delete-current-exam-cloud-backup': () => window.DataCloudRuntime?.deleteCurrentExamCloudBackup?.(window.DataManager),
        'create-auto-snapshot': () => callGlobal('createAutoSnapshot', callGlobal('getCurrentSnapshotPayload')),
        'load-cloud-data': () => callGlobal('loadCloudData'),
        'toggle-dark-mode': () => callGlobal('toggleDarkMode'),
        'logout': () => window.Auth?.logout?.(),
        'confirm-logout': () => {
            if (window.confirm('确定退出登录吗？')) window.Auth?.logout?.();
        },
        'mobile-switch-tab': (target) => window.MobMgr?.switchTab?.(target?.dataset?.uiValue || 'home'),
        'mobile-scroll-target': (target) => {
            const id = String(target?.dataset?.uiTarget || '').trim();
            document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            const message = String(target?.dataset?.uiToast || '').trim();
            if (message) window.MobDashboardMgr?.showToast?.(message);
        },
        'mobile-scroll-top': () => window.scrollTo({ top: 0, behavior: 'smooth' }),
        'open-cloud-backups': () => {
            window.DataManager?.renderCloudBackups?.();
            document.getElementById('dm-cloud-modal')?.classList.remove('hidden');
        },
        'open-skin-modal': () => callGlobal('openSkinModal'),
        'open-target-editor': () => window.SystemRuntimeLoader?.load('target-editor').then(() => window.openTargetEditor?.()),
        'save-target-editor': () => window.SystemRuntimeLoader?.load('target-editor').then(() => window.saveTargetEditor?.()),
        'toggle-sub-nav': (target) => callGlobal('toggleSubNav', target),
        'exam-switch-view': (target) => callGlobal('EXAM_switchView', target?.dataset?.uiValue || 'overview', target),
        'exam-export-result': () => callGlobal('EXAM_exportResult'),
        'exam-generate-desk-labels': () => callGlobal('EXAM_generateDeskLabels'),
        'exam-print': () => callGlobal('print'),
        'exam-generate': () => callGlobal('EXAM_generate'),
        'exam-assign-proctors': () => callGlobal('EXAM_assignProctors'),
        'admin-view-logs': () => callObject('Logger', 'view'),
        'admin-toggle-all-schools': (target) => callObject('Auth', 'toggleAllSchools', target?.dataset?.uiValue === 'true'),
        'admin-generate-teacher-accounts': () => callObject('Auth', 'generateTeacherAccounts'),
        'admin-generate-parent-accounts': () => callObject('Auth', 'generateParentAccounts'),
        'admin-export-accounts': () => callObject('Auth', 'exportAccounts'),
        'admin-download-account-template': () => callObject('AccountExcel', 'downloadTemplate'),
        'admin-sync-accounts': () => callObject('Auth', 'syncBatchToCloud'),
        'admin-delete-cloud-accounts': () => callObject('Auth', 'deleteCloudAccounts'),
        'admin-export-distributable-html': () => callObject('Packager', 'exportDistributableHTML'),
        'admin-migrate-accounts': () => callObject('Auth', 'migrateRecoverableAccountsToCloud'),
        'admin-refresh-account-migration': () => callObject('Auth', 'refreshCloudAccountMigrationStatus'),
        'admin-add-cloud-account': () => callObject('Auth', 'addCloudAccount'),
        'admin-change-password': () => callGlobal('changeAdminPass'),
        'admin-export-cloud-accounts': () => callObject('Auth', 'exportAllCloudAccounts'),
        'submit-user-password-change': () => callGlobal('submitUserPasswordChange'),
        'issue-submit': () => callObject('IssueManager', 'submit'),
        'issue-load': () => callObject('IssueManager', 'loadIssues'),
        'issue-soft-delete': () => callObject('IssueManager', 'batchSoftDelete'),
        'issue-hard-delete': () => callObject('IssueManager', 'batchHardDelete'),
        'issue-restore': () => callObject('IssueManager', 'batchRestore'),
        'issue-toggle-history': () => callObject('IssueManager', 'toggleHistoryView'),
        'log-load': () => callObject('Logger', 'loadLogs'),
        'log-soft-delete': () => callObject('Logger', 'batchSoftDelete'),
        'log-hard-delete': () => callObject('Logger', 'batchHardDelete'),
        'log-restore': () => callObject('Logger', 'batchRestore'),
        'log-toggle-history': () => callObject('Logger', 'toggleHistoryView'),
        'account-cancel-edit': () => callObject('AccountManager', 'cancelEdit'),
        'account-save-edit': () => callObject('AccountManager', 'saveInlineEdit'),
        'account-search': () => callObject('AccountManager', 'search'),
        'clear-logo': () => callGlobal('clearLogo'),
        'save-skin-settings': () => callGlobal('saveSkinSettings'),
        'download-mobile-image': () => callGlobal('downloadMobileImage'),
        'confirm-mappings-run': () => callGlobal('confirmMappingsAndRun'),
        'download-certificate': () => callGlobal('downloadCertificate'),
        'jump-module': (target) => callGlobal('jumpToModule', target?.dataset?.uiValue || ''),
        'close-spotlight': (target, event) => {
            if (event?.target !== target) return false;
            callGlobal('closeSpotlight');
            return true;
        },
        'close-school-profile': (target, event) => {
            if (event?.target !== target) return false;
            target.style.display = 'none';
            return true;
        },
        'voice-toggle': () => window.VoiceControl?.toggle?.(),
        'voice-stop': () => window.VoiceControl?.stop?.(),
        'set-theme-color': (target) => callGlobal('setThemeColor', target?.dataset?.uiValue || ''),
        'export-student-details': () => callGlobal('exportStudentDetails'),
        'render-student-details': () => callGlobal('renderStudentDetails'),
        'generate-mobile-long-image': () => callGlobal('generateMobileLongImage'),
        'generate-inquiry-package': () => callGlobal('generateInquiryPackage'),
        // 分析区高频操作统一走声明式委托，避免移动端被内联事件/CSP 拦截。
        'render-horizontal-table': () => callGlobal('renderHorizontalTable'),
        'toggle-horizontal-heatmap': () => callGlobal('toggleTableHeatmap', 'horizontal-table'),
        'export-macro-tables': () => callGlobal('exportMacroTables'),
        'export-horizontal-excel': () => callGlobal('exportHorizontalExcel'),
        'export-high-score-excel': () => callGlobal('exportHighScoreExcel'),
        'export-bottom3': () => callGlobal('exportExcel', 'bottom3'),
        'calc-indicators': () => callGlobal('calcIndicators'),
        'export-indicator': () => callGlobal('exportExcel', 'indicator'),
        'calc-summary': () => callGlobal('calcSummary'),
        'export-summary-table': () => callGlobal('exportSummaryTable'),
        'download-exam-analysis-package': () => callGlobal('downloadExamAnalysisPackage'),
        'qmk': (target) => callGlobal('runQualityMeetingAction', target?.dataset?.qmk || ''),
        'render-segment-analysis': () => callGlobal('renderSegmentAnalysis'),
        'export-segment-excel': () => callGlobal('exportSegmentExcel'),
        'subject-balance-export': () => callGlobal('SB_exportExcel'),
        'subject-balance-render': () => callGlobal('SB_renderTable'),
        'subject-balance-cluster': () => callGlobal('SB_runCluster'),
        'potential-export': () => callGlobal('exportPotentialAnalysis'),
        'potential-render': () => callGlobal('renderPotentialAnalysis'),
        'switch-value-added-view': (target) => callGlobal('switchValueAddedView', target?.dataset?.uiValue || '', target),
        'export-value-added-excel': () => callGlobal('exportValueAddedExcel'),
        'render-student-multi-period-comparison': () => callGlobal('renderStudentMultiPeriodComparison'),
        'save-student-compare-cloud': () => callGlobal('saveStudentCompareToCloud'),
        'view-cloud-student-compares': () => callGlobal('viewCloudStudentCompares'),
        'export-student-multi-period-comparison': () => callGlobal('exportStudentMultiPeriodComparison'),
        'filter-student-compare-name': () => callGlobal('filterStudentCompareByName'),
        'filter-student-compare-progress': (target) => callGlobal('filterByProgress', target?.dataset?.uiValue || ''),
        'clear-student-compare-filter': () => callGlobal('clearStudentCompareFilter'),
        'progress-render-multi': () => callGlobal('renderMultiPeriodComparison'),
        'progress-export-multi': () => callGlobal('exportMultiPeriodComparison'),
        'progress-quick-filter': (target) => callGlobal('setProgressQuickFilter', target?.dataset?.uiValue || 'all'),
        'progress-reset-filter': () => callGlobal('resetProgressFilter'),
        'progress-export': () => callGlobal('exportProgressAnalysis')
    };

    const changeHandlers = {
        // Show data-ui-target only while the control's value equals data-ui-when.
        'toggle-display-when': (target) => {
            const panel = document.getElementById(String(target?.dataset?.uiTarget || ''));
            if (panel) panel.style.display = target?.value === String(target?.dataset?.uiWhen ?? '') ? 'block' : 'none';
        },
        'switch-cohort': (target) => window.CohortManager?.switchTo?.(target?.value || ''),
        'refresh-exam-preview': () => {
            callGlobal('refreshExamGradePreview');
            callGlobal('onExamTermChange');
        },
        'exam-load-data': (target) => callGlobal('EXAM_loadData', target),
        'set-theme-color-input': (target) => callGlobal('setThemeColor', target?.value || ''),
        'logo-upload': (target) => callGlobal('handleLogoUpload', target),
        'account-excel-upload': (target) => callObject('AccountExcel', 'upload', target),
        'toggle-admin-manual-input': () => callGlobal('toggleAdminManualInput'),
        'issue-toggle-select-all': (target) => callObject('IssueManager', 'toggleSelectAll', target),
        'log-toggle-select-all': (target) => callObject('Logger', 'toggleSelectAll', target),
        'admin-role-change': () => callGlobal('toggleAdminManualInput'),
        'load-project-snapshot': (target) => callGlobal('loadProjectSnapshot', target),
        'student-compare-period-count': () => callGlobal('onStudentComparePeriodCountChange'),
        'filter-student-compare-class': () => callGlobal('filterStudentCompareByClass'),
        'sort-student-compare': () => callGlobal('sortStudentCompare'),
        'student-compare-page-size': () => callGlobal('changePageSize'),
        'progress-render': () => callGlobal('renderProgressAnalysis'),
        'progress-period-count': () => callGlobal('onProgressComparePeriodCountChange'),
        'progress-filter': () => callGlobal('applyProgressFilter')
    };

    const inputHandlers = {
        call: (target, event) => { invokeDeclaredCall(target, event); },
        'mobile-student-search': () => window.MobMgr?.renderStudentList?.(),
        'progress-filter': () => callGlobal('applyProgressFilter'),
        'skin-title-preview': (target) => callGlobal('updateTitlePreview', target?.value || ''),
        'spotlight-search': () => callGlobal('doSpotlightSearch')
    };

    function runAction(target, action, event) {
        const handler = actionHandlers[action] || changeHandlers[action];
        if (typeof handler !== 'function') return false;
        return handler(target, event) !== false;
    }

    document.addEventListener('click', (event) => {
        // data-ui-stop marks a boundary (former onclick="event.stopPropagation()"):
        // clicks inside it never trigger a data-ui-action declared on an ancestor.
        const target = event.target?.closest?.('[data-ui-action], [data-ui-stop]');
        if (!target || !target.dataset.uiAction) return;
        const action = target.dataset.uiAction;
        if (!action || !runAction(target, action, event)) return;
        event.preventDefault();
    });

    document.addEventListener('change', (event) => {
        const target = event.target?.closest?.('[data-ui-change]');
        if (!target) return;
        const action = target.dataset.uiChange;
        if (!action) return;
        runAction(target, action, event);
    });

    document.addEventListener('input', (event) => {
        const target = event.target?.closest?.('[data-ui-input]');
        if (!target) return;
        const action = target.dataset.uiInput;
        const handler = inputHandlers[action];
        if (typeof handler === 'function') handler(target, event);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            const actionTarget = event.target?.closest?.('[role="button"][data-ui-action]');
            const action = actionTarget?.dataset?.uiAction;
            if (action && runAction(actionTarget, action)) {
                event.preventDefault();
                return;
            }
        }
        if (event.key !== 'Enter') return;
        const target = event.target?.closest?.('[data-ui-enter]');
        if (!target) return;
        const action = target.dataset.uiEnter;
        if (!action || !runAction(target, action)) return;
        event.preventDefault();
    });
})();
