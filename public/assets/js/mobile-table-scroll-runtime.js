/**
 * Mobile Admin Ergonomics Runtime (Table-to-Card, Bottom Filter Sheet, Touch Tooltips)
 * Implements the 5 mobile admin-system principles on narrow viewports (<= 767px):
 * 1. Scroll indicators + one-tap Card/Table view for wide tables with auto data-label
 * 2. Bottom-sheet filter drawer + active filter chips for multi-control filter bars
 * 3. Tap-to-view tooltips on touch screens
 */

(function (root) {
    'use strict';

    const PHONE_MAX_WIDTH = 767;
    const FILTER_BAR_SELECTORS = [
        '.filter-bar',
        '.analysis-toolbar',
        '.control-bar',
        '.teacher-filter-bar',
        '.student-filter-bar',
        '.query-bar',
        '.dm-toolbar'
    ].join(', ');

    function isPhoneViewport() {
        return (window.innerWidth || document.documentElement.clientWidth || 1024) <= PHONE_MAX_WIDTH;
    }

    function escapeHtml(text) {
        return String(text ?? '').replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[ch]));
    }

    const TableScrollIndicators = {
        _refreshTimer: 0,
        _activeFilterSheet: null,

        init: function () {
            this.attachScrollListeners();
            this.attachTouchTooltipHandler();
            this.refreshAll();

            window.addEventListener('resize', () => this.scheduleRefresh(), { passive: true });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && this._activeFilterSheet) this.closeFilterSheet();
            });

            if (typeof MutationObserver !== 'undefined') {
                this.observeTableChanges();
            }
        },

        isMobileArchitecture: function () {
            return document.body?.dataset?.mobileArchitecture === 'apk-v2' || isPhoneViewport();
        },

        scheduleRefresh: function () {
            if (this._refreshTimer) clearTimeout(this._refreshTimer);
            this._refreshTimer = setTimeout(() => {
                this._refreshTimer = 0;
                this.refreshAll();
            }, 120);
        },

        ensureMobileStyles: function () {
            if (document.getElementById('mob-admin-ergonomics-style')) return;
            const style = document.createElement('style');
            style.id = 'mob-admin-ergonomics-style';
            style.textContent = `.mob-filter-trigger-bar[hidden],.mob-table-mode-bar[hidden],.mob-filter-sheet-backdrop[hidden],.mob-filter-sheet-footer{display:none}
@media screen and (max-width:767px){
.mob-filter-trigger-bar{display:flex;align-items:center;gap:8px;margin:0 0 10px;padding:8px 10px;border:1px solid #dfe5e2;border-radius:12px;background:#fff;overflow-x:auto;scrollbar-width:none}
.mob-filter-trigger-bar::-webkit-scrollbar{display:none}
.mob-filter-open-btn{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;min-height:44px;padding:0 14px;border:1px solid #0f766e;border-radius:999px;background:#e8f5f3;color:#0f766e;font-size:13px;font-weight:650;cursor:pointer}
.mob-filter-count{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#0f766e;color:#fff;font-style:normal;font-size:11px;font-weight:700}
.mob-filter-chips{display:flex;align-items:center;gap:6px;min-width:0}
.mob-filter-chip{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;background:#eef2f0;color:#111c1a;font-size:12px;font-weight:550;white-space:nowrap}
.mob-filter-chip--muted{color:#5b6b67;background:#f4f6f5}
.mob-filter-collapsible:not(.is-sheet-open){display:none!important}
.mob-filter-sheet-backdrop{position:fixed;inset:0;z-index:20055;background:rgba(17,28,26,.48)}
.mob-filter-collapsible.is-sheet-open{position:fixed!important;inset:auto 0 0 0!important;z-index:20060!important;display:flex!important;flex-direction:column!important;gap:12px!important;max-height:78dvh!important;margin:0!important;padding:18px 16px max(16px,env(safe-area-inset-bottom,0px))!important;border-radius:18px 18px 0 0!important;border:1px solid #dfe5e2!important;border-bottom:0!important;background:#fff!important;box-shadow:0 -12px 36px rgba(17,28,26,.16)!important;overflow-y:auto!important}
.mob-filter-collapsible.is-sheet-open>*{width:100%!important;max-width:100%!important}
.mob-filter-collapsible.is-sheet-open .mob-filter-sheet-footer{display:block;position:sticky;bottom:-16px;margin:8px -16px calc(-1 * max(16px,env(safe-area-inset-bottom,0px)));padding:12px 16px max(14px,env(safe-area-inset-bottom,0px));background:#fff;border-top:1px solid #dfe5e2}
.mob-filter-done-btn{width:100%;min-height:46px;border:0;border-radius:10px;background:#0f766e;color:#fff;font-size:15px;font-weight:650;cursor:pointer}
.mob-table-mode-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0;padding:4px 2px}
.mob-table-mode-hint{font-size:12px;color:#5b6b67;font-weight:500}
.mob-table-mode-btn{min-height:36px!important;padding:0 12px;border:1px solid #cfd8d4;border-radius:999px;background:#fff;color:#0f766e;font-size:12px;font-weight:600;cursor:pointer}
.table-wrap.mob-card-mode{overflow-x:visible!important;background:transparent!important;box-shadow:none!important;border:0!important}
.table-wrap.mob-card-mode :is(table,tbody){display:block!important;width:100%!important;border:0!important;box-shadow:none!important;background:transparent!important}
.table-wrap.mob-card-mode thead{display:none!important}
.table-wrap.mob-card-mode tbody tr{display:block!important;margin:0 0 10px!important;padding:12px 14px!important;border:1px solid #dfe5e2!important;border-radius:12px!important;background:#fff!important;box-shadow:0 1px 3px rgba(17,28,26,.05)!important}
.table-wrap.mob-card-mode tbody tr:is(.highlight-my-school,.bg-highlight){background:#e8f5f3!important;border-left:4px solid #0f766e!important}
.table-wrap.mob-card-mode tbody td{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;padding:6px 0!important;border-bottom:1px solid #eef2f0!important;text-align:right!important;font-size:13.5px!important;font-variant-numeric:tabular-nums!important}
.table-wrap.mob-card-mode tbody td:last-child{border-bottom:0!important}
.table-wrap.mob-card-mode tbody td:first-child{padding-bottom:8px!important;margin-bottom:4px!important;border-bottom:1px solid #dfe5e2!important;font-size:15px!important;font-weight:700!important;color:#111c1a!important}
.table-wrap.mob-card-mode tbody td[data-label]::before{content:attr(data-label)!important;display:inline-block!important;color:#5b6b67!important;font-size:12px!important;font-weight:500!important;text-align:left!important;flex-shrink:0!important}
}`;
            document.head.appendChild(style);
        },

        refreshAll: function () {
            if (isPhoneViewport()) this.ensureMobileStyles();
            this.refreshAllTables();
            this.refreshAllFilterBars();
        },

        attachScrollListeners: function () {
            document.addEventListener('scroll', this.handleTableScroll.bind(this), { passive: true, capture: true });
        },

        attachTouchTooltipHandler: function () {
            document.addEventListener('click', (e) => {
                if (!isPhoneViewport()) return;
                const el = e.target?.closest?.('[data-shell-tooltip]');
                if (!el || el.matches('button, a, input, select')) return;
                const tip = String(el.getAttribute('data-shell-tooltip') || '').trim();
                if (!tip) return;
                if (root.UI && typeof root.UI.toast === 'function') {
                    root.UI.toast(tip, 'info');
                }
            }, { passive: true });
        },

        handleTableScroll: function (e) {
            const target = e.target;
            if (!target || !target.classList || !target.classList.contains('table-wrap')) return;
            this.updateScrollIndicators(target);
        },

        updateScrollIndicators: function (tableWrap) {
            const table = tableWrap.querySelector('table');
            if (!table) return;
            const scrollLeft = tableWrap.scrollLeft;
            const maxScrollLeft = tableWrap.scrollWidth - tableWrap.clientWidth;
            tableWrap.dataset.scrollLeft = scrollLeft > 10 ? 'true' : 'false';
            tableWrap.dataset.scrollRight = scrollLeft < maxScrollLeft - 10 ? 'true' : 'false';
            if (scrollLeft > 0 && tableWrap.dataset.scrollHint === 'true') {
                tableWrap.dataset.scrollHint = 'false';
            }
        },

        refreshAllTables: function () {
            document.querySelectorAll('.table-wrap').forEach((tableWrap) => {
                this.setupTableWrap(tableWrap);
            });
        },

        populateTableLabels: function (table) {
            const headers = Array.from(table.querySelectorAll('thead tr:last-child th'))
                .map((th) => String(th.textContent || '').replace(/\s+/g, ' ').trim());
            if (headers.length < 3 || headers.length > 12) return { eligible: false, colCount: headers.length };
            const rows = Array.from(table.querySelectorAll('tbody tr'));
            if (!rows.length) return { eligible: false, colCount: headers.length };
            let hasComplexSpan = false;
            rows.forEach((tr) => {
                const cells = Array.from(tr.children);
                if (cells.length === 1 && cells[0].hasAttribute('colspan')) return;
                cells.forEach((td, idx) => {
                    if (td.hasAttribute('rowspan') || td.hasAttribute('colspan')) hasComplexSpan = true;
                    if (!td.dataset.label && headers[idx]) td.dataset.label = headers[idx];
                });
            });
            return { eligible: !hasComplexSpan && headers.length >= 4 && headers.length <= 10, colCount: headers.length };
        },

        setupTableWrap: function (tableWrap) {
            const table = tableWrap.querySelector('table');
            if (!table) return;

            tableWrap.style.overflowX = 'auto';
            tableWrap.style.overflowY = 'visible';
            tableWrap.style.webkitOverflowScrolling = 'touch';

            const { eligible } = this.populateTableLabels(table);
            const phone = isPhoneViewport();
            const existingToggle = tableWrap.previousElementSibling?.classList?.contains('mob-table-mode-bar')
                ? tableWrap.previousElementSibling
                : null;

            if (!phone) {
                tableWrap.classList.remove('mob-card-mode');
                if (existingToggle) existingToggle.hidden = true;
            } else if (eligible) {
                const bar = existingToggle || this.createTableModeBar(tableWrap);
                bar.hidden = false;
                if (!tableWrap.dataset.mobViewUserSet) {
                    const isWide = table.scrollWidth > tableWrap.clientWidth + 40;
                    tableWrap.classList.toggle('mob-card-mode', isWide);
                    this.syncTableModeButton(bar, isWide);
                }
            } else if (existingToggle) {
                existingToggle.hidden = true;
                tableWrap.classList.remove('mob-card-mode');
            }

            const needsScroll = !tableWrap.classList.contains('mob-card-mode') && table.scrollWidth > tableWrap.clientWidth;
            if (needsScroll) {
                if (!tableWrap.hasAttribute('data-scroll-hint')) tableWrap.dataset.scrollHint = 'true';
                tableWrap.dataset.scrollLeft = 'false';
                tableWrap.dataset.scrollRight = 'true';
                setTimeout(() => {
                    if (tableWrap.dataset.scrollHint === 'true') tableWrap.dataset.scrollHint = 'false';
                }, 3000);
            } else {
                tableWrap.dataset.scrollHint = 'false';
                tableWrap.dataset.scrollLeft = 'false';
                tableWrap.dataset.scrollRight = 'false';
            }
        },

        createTableModeBar: function (tableWrap) {
            const bar = document.createElement('div');
            bar.className = 'mob-table-mode-bar';
            bar.innerHTML = '<span class="mob-table-mode-hint">移动端视图</span>'
                + '<button type="button" class="mob-table-mode-btn" aria-pressed="false">切换为表格横滑</button>';
            const btn = bar.querySelector('.mob-table-mode-btn');
            btn.addEventListener('click', () => {
                const nextCard = !tableWrap.classList.contains('mob-card-mode');
                tableWrap.dataset.mobViewUserSet = '1';
                tableWrap.classList.toggle('mob-card-mode', nextCard);
                this.syncTableModeButton(bar, nextCard);
                this.updateScrollIndicators(tableWrap);
            });
            tableWrap.parentNode?.insertBefore(bar, tableWrap);
            return bar;
        },

        syncTableModeButton: function (bar, isCard) {
            const btn = bar?.querySelector?.('.mob-table-mode-btn');
            if (!btn) return;
            btn.setAttribute('aria-pressed', String(isCard));
            btn.textContent = isCard ? '切换为表格横滑' : '切换为卡片视图';
        },

        refreshAllFilterBars: function () {
            const phone = isPhoneViewport();
            document.querySelectorAll(FILTER_BAR_SELECTORS).forEach((bar) => {
                if (bar.closest('.modal, #login-overlay, #main-header, #apk-mobile-shell')) return;
                const controls = bar.querySelectorAll('select, input[type="text"], input[type="search"], input[type="number"]');
                if (controls.length < 3) return;
                const triggerBar = bar.previousElementSibling?.classList?.contains('mob-filter-trigger-bar')
                    ? bar.previousElementSibling
                    : null;

                if (!phone) {
                    bar.classList.remove('mob-filter-collapsible', 'is-sheet-open');
                    if (triggerBar) triggerBar.hidden = true;
                    return;
                }

                bar.classList.add('mob-filter-collapsible');
                const host = triggerBar || this.createFilterTriggerBar(bar);
                host.hidden = false;
                this.renderActiveFilterChips(bar, host);
            });
        },

        createFilterTriggerBar: function (bar) {
            const host = document.createElement('div');
            host.className = 'mob-filter-trigger-bar';
            host.innerHTML = '<button type="button" class="mob-filter-open-btn"><i class="ti ti-adjustments-horizontal"></i><span>筛选条件</span><em class="mob-filter-count" hidden>0</em></button>'
                + '<div class="mob-filter-chips" aria-label="已选筛选条件"></div>';
            host.querySelector('.mob-filter-open-btn').addEventListener('click', () => this.openFilterSheet(bar, host));

            if (!bar.querySelector('.mob-filter-sheet-footer')) {
                const footer = document.createElement('div');
                footer.className = 'mob-filter-sheet-footer';
                footer.innerHTML = '<button type="button" class="mob-filter-done-btn">完成筛选</button>';
                footer.querySelector('.mob-filter-done-btn').addEventListener('click', () => this.closeFilterSheet());
                bar.appendChild(footer);
            }

            bar.addEventListener('change', () => this.renderActiveFilterChips(bar, host));
            bar.addEventListener('input', () => this.renderActiveFilterChips(bar, host));
            bar.parentNode?.insertBefore(host, bar);
            return host;
        },

        renderActiveFilterChips: function (bar, host) {
            const chipsEl = host?.querySelector?.('.mob-filter-chips');
            const countEl = host?.querySelector?.('.mob-filter-count');
            if (!chipsEl) return;
            const chips = [];
            bar.querySelectorAll('select').forEach((sel) => {
                const val = String(sel.value || '').trim();
                const text = String(sel.options?.[sel.selectedIndex]?.text || '').trim();
                if (!val || val === 'ALL' || /^--/.test(text) || /^全部/.test(text)) return;
                if (text) chips.push(text);
            });
            bar.querySelectorAll('input[type="text"], input[type="search"], input[type="number"]').forEach((inp) => {
                const val = String(inp.value || '').trim();
                if (!val) return;
                const label = String(inp.placeholder || inp.getAttribute('aria-label') || '').trim();
                chips.push(label ? `${label.slice(0, 6)}: ${val}` : val);
            });
            if (countEl) {
                countEl.hidden = chips.length === 0;
                countEl.textContent = String(chips.length);
            }
            chipsEl.innerHTML = chips.length
                ? chips.slice(0, 5).map((text) => `<span class="mob-filter-chip">${escapeHtml(text)}</span>`).join('')
                : '<span class="mob-filter-chip mob-filter-chip--muted">默认全部</span>';
        },

        ensureFilterBackdrop: function () {
            let backdrop = document.getElementById('mob-filter-sheet-backdrop');
            if (!backdrop) {
                backdrop = document.createElement('div');
                backdrop.id = 'mob-filter-sheet-backdrop';
                backdrop.className = 'mob-filter-sheet-backdrop';
                backdrop.hidden = true;
                backdrop.addEventListener('click', () => this.closeFilterSheet());
                document.body.appendChild(backdrop);
            }
            return backdrop;
        },

        openFilterSheet: function (bar, host) {
            this.closeFilterSheet();
            const backdrop = this.ensureFilterBackdrop();
            backdrop.hidden = false;
            bar.classList.add('is-sheet-open');
            this._activeFilterSheet = { bar, host };
        },

        closeFilterSheet: function () {
            if (this._activeFilterSheet) {
                const { bar, host } = this._activeFilterSheet;
                bar.classList.remove('is-sheet-open');
                this.renderActiveFilterChips(bar, host);
                this._activeFilterSheet = null;
            }
            const backdrop = document.getElementById('mob-filter-sheet-backdrop');
            if (backdrop) backdrop.hidden = true;
        },

        observeTableChanges: function () {
            const observer = new MutationObserver((mutations) => {
                let shouldRefresh = false;
                for (let i = 0; i < mutations.length; i += 1) {
                    const added = mutations[i].addedNodes;
                    for (let j = 0; j < added.length; j += 1) {
                        const node = added[j];
                        if (node.nodeType === 1 && (node.matches?.('.table-wrap, table, tr') || node.querySelector?.('.table-wrap'))) {
                            shouldRefresh = true;
                            break;
                        }
                    }
                    if (shouldRefresh) break;
                }
                if (shouldRefresh) this.scheduleRefresh();
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => TableScrollIndicators.init());
    } else {
        TableScrollIndicators.init();
    }

    root.TableScrollIndicators = TableScrollIndicators;
})(window);
