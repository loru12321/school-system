(() => {
    if (typeof window === 'undefined' || window.CloudAccountsWorkbench) return;

    const ROLE_META = {
        admin: { label: '管理员', bg: '#fee2e2', color: '#991b1b' },
        director: { label: '教务主任', bg: '#e0e7ff', color: '#3730a3' },
        grade_director: { label: '级部主任', bg: '#f3e8ff', color: '#6b21a8' },
        class_teacher: { label: '班主任', bg: '#fef3c7', color: '#92400e' },
        teacher: { label: '科任教师', bg: '#dbeafe', color: '#1e40af' },
        parent: { label: '家长/学生', bg: '#dcfce7', color: '#166534' }
    };

    const state = {
        allRecords: [],
        filtered: [],
        selected: new Set(),
        loading: false,
        loadedOnce: false,
        error: '',
        keyword: '',
        roleFilter: 'all',
        schoolFilter: 'all',
        classFilter: 'all',
        statusFilter: 'all',
        page: 1,
        pageSize: 100
    };

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getCurrentUser() {
        if (window.AuthState?.getCurrentUser) return window.AuthState.getCurrentUser();
        return window.Auth?.currentUser || null;
    }

    function ensureStyle() {
        if (document.getElementById('cloud-accounts-workbench-style')) return;
        const style = document.createElement('style');
        style.id = 'cloud-accounts-workbench-style';
        style.textContent = `
            .caw-wrap{display:flex;flex-direction:column;gap:12px;font-variant-numeric:tabular-nums}
            .caw-stats{display:flex;flex-wrap:wrap;gap:8px}
            .caw-stat-pill{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;border:1px solid #e2e8f0;background:#fff;color:#334155;font-size:12px;font-weight:700;cursor:pointer;transition:border-color .15s,background-color .15s,color .15s}
            .caw-stat-pill:hover{border-color:#94a3b8;background:#f8fafc}
            .caw-stat-pill.is-active{border-color:#2563eb;background:#eff6ff;color:#1d4ed8}
            .caw-stat-pill em{font-style:normal;padding:1px 6px;border-radius:999px;background:#f1f5f9;color:#0f172a;font-size:11px;font-weight:800}
            .caw-stat-pill.is-active em{background:#dbeafe;color:#1d4ed8}
            .caw-toolbar{display:grid;grid-template-columns:minmax(180px,1.5fr) repeat(3,minmax(110px,1fr)) auto;gap:8px;align-items:center}
            .caw-input,.caw-select{height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;font-size:12.5px;color:#0f172a;outline:none;width:100%;box-sizing:border-box}
            .caw-input:focus,.caw-select:focus{border-color:#2563eb;box-shadow:0 0 0 2px rgba(37,99,235,.12)}
            .caw-batch-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-radius:10px;border:1px solid #e2e8f0;background:#f8fafc}
            .caw-batch-info{font-size:12.5px;color:#334155;font-weight:600;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
            .caw-batch-actions{display:flex;flex-wrap:wrap;gap:6px}
            .caw-table-wrap{border:1px solid #e2e8f0;border-radius:10px;overflow:auto;max-height:420px;background:#fff}
            .caw-table{width:100%;border-collapse:collapse;font-size:12.5px;text-align:left}
            .caw-table th{position:sticky;top:0;z-index:2;background:#f8fafc;color:#475569;font-weight:700;padding:9px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap}
            .caw-table td{padding:8px 10px;border-bottom:1px solid #f1f5f9;color:#0f172a;vertical-align:middle}
            .caw-table tr:hover td{background:#f8fafc}
            .caw-table tr.is-inactive td{opacity:.62;background:#fafafa}
            .caw-role-badge{display:inline-flex;align-items:center;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;margin-right:4px;white-space:nowrap}
            .caw-status{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700}
            .caw-status--on{color:#15803d}
            .caw-status--off{color:#b91c1c}
            .caw-row-ops{display:flex;flex-wrap:nowrap;gap:4px;white-space:nowrap}
            .caw-op-btn{padding:3px 7px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:11.5px;font-weight:600;cursor:pointer;transition:background-color .12s,border-color .12s}
            .caw-op-btn:hover{background:#f1f5f9;border-color:#94a3b8}
            .caw-op-btn--primary{border-color:#bfdbfe;color:#1d4ed8;background:#eff6ff}
            .caw-op-btn--primary:hover{background:#dbeafe}
            .caw-op-btn--warn{border-color:#fde68a;color:#b45309;background:#fffbeb}
            .caw-op-btn--warn:hover{background:#fef3c7}
            .caw-op-btn--danger{border-color:#fecaca;color:#b91c1c;background:#fef2f2}
            .caw-op-btn--danger:hover{background:#fee2e2}
            .caw-pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:#475569}
            .caw-pager-controls{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
            .caw-empty{padding:32px 16px;text-align:center;color:#64748b;font-size:13px}
            .caw-form-grid{display:grid;grid-template-columns:1fr;gap:10px;text-align:left;font-size:13px}
            .caw-form-field label{display:block;font-size:12px;font-weight:700;color:#334155;margin-bottom:4px}
            .caw-form-field input,.caw-form-field select{width:100%;height:36px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;font-size:13px}
            .caw-form-hint{font-size:11.5px;color:#64748b;margin-top:3px}
            @media(max-width:780px){.caw-toolbar{grid-template-columns:1fr 1fr}}
        `;
        document.head.appendChild(style);
    }

    function formatTime(iso) {
        if (!iso) return '未登录';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function generateTempPassword() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
        let out = 'Edu@';
        for (let i = 0; i < 6; i += 1) {
            out += chars[Math.floor(Math.random() * chars.length)];
        }
        return out;
    }

    function renderRoleBadges(rec) {
        const roles = Array.isArray(rec.roles) && rec.roles.length ? rec.roles : [rec.role];
        return roles.map((r) => {
            const meta = ROLE_META[r] || { label: r || '未知', bg: '#f1f5f9', color: '#475569' };
            return `<span class="caw-role-badge" style="background:${meta.bg};color:${meta.color};">${esc(meta.label)}</span>`;
        }).join('');
    }

    function computeFiltered() {
        const kw = state.keyword.trim().toLowerCase();
        state.filtered = state.allRecords.filter((rec) => {
            if (state.statusFilter === 'active' && !rec.is_active) return false;
            if (state.statusFilter === 'inactive' && rec.is_active) return false;
            if (state.roleFilter === 'inactive') {
                if (rec.is_active) return false;
            } else if (state.roleFilter === 'leaders') {
                if (rec.role !== 'director' && rec.role !== 'grade_director') return false;
            } else if (state.roleFilter !== 'all') {
                const roles = Array.isArray(rec.roles) && rec.roles.length ? rec.roles : [rec.role];
                if (rec.role !== state.roleFilter && !roles.includes(state.roleFilter)) return false;
            }
            if (state.schoolFilter !== 'all' && String(rec.school || '') !== state.schoolFilter) return false;
            if (state.classFilter !== 'all' && String(rec.class_name || '') !== state.classFilter) return false;
            if (kw) {
                const hay = [
                    rec.username,
                    rec.teacher_name,
                    rec.school,
                    rec.class_name,
                    ROLE_META[rec.role]?.label || rec.role
                ].join(' ').toLowerCase();
                if (!hay.includes(kw)) return false;
            }
            return true;
        });
        const totalPages = state.pageSize === 0 ? 1 : Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
        if (state.page > totalPages) state.page = totalPages;
        if (state.page < 1) state.page = 1;
    }

    function getCounts() {
        const c = { all: state.allRecords.length, teacher: 0, class_teacher: 0, parent: 0, leaders: 0, admin: 0, inactive: 0 };
        state.allRecords.forEach((rec) => {
            if (!rec.is_active) c.inactive += 1;
            const roles = Array.isArray(rec.roles) && rec.roles.length ? rec.roles : [rec.role];
            if (rec.role === 'admin') c.admin += 1;
            if (rec.role === 'director' || rec.role === 'grade_director') c.leaders += 1;
            if (rec.role === 'class_teacher' || roles.includes('class_teacher')) c.class_teacher += 1;
            if (rec.role === 'teacher' || roles.includes('teacher')) c.teacher += 1;
            if (rec.role === 'parent') c.parent += 1;
        });
        return c;
    }

    function getFilterOptions() {
        const schools = new Set();
        const classes = new Set();
        state.allRecords.forEach((rec) => {
            if (rec.school) schools.add(rec.school);
            if (state.schoolFilter === 'all' || rec.school === state.schoolFilter) {
                if (rec.class_name) classes.add(rec.class_name);
            }
        });
        return {
            schools: Array.from(schools).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
            classes: Array.from(classes).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true }))
        };
    }

    function render() {
        const root = document.getElementById('admin-cloud-accounts-root');
        if (!root) return;
        ensureStyle();
        computeFiltered();
        const counts = getCounts();
        const opts = getFilterOptions();
        const me = getCurrentUser();
        const myUsername = String(me?.username || me?.name || '').trim();
        const isAdminUser = me?.role === 'admin' || (Array.isArray(me?.roles) && me.roles.includes('admin'));

        const totalFiltered = state.filtered.length;
        const pageSize = state.pageSize;
        const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(totalFiltered / pageSize));
        const startIdx = pageSize === 0 ? 0 : (state.page - 1) * pageSize;
        const pageRows = pageSize === 0 ? state.filtered : state.filtered.slice(startIdx, startIdx + pageSize);
        const allPageSelected = pageRows.length > 0 && pageRows.every((r) => state.selected.has(r.username));

        const pills = [
            ['all', '全部账号', counts.all],
            ['teacher', '科任教师', counts.teacher],
            ['class_teacher', '班主任', counts.class_teacher],
            ['parent', '家长/学生', counts.parent],
            ['leaders', '主任', counts.leaders],
            ['admin', '管理员', counts.admin],
            ['inactive', '已停用', counts.inactive]
        ];

        const rowsHtml = state.loading
            ? `<tr><td colspan="8" class="caw-empty">正在从云端拉取全部账号…</td></tr>`
            : state.error
                ? `<tr><td colspan="8" class="caw-empty" style="color:#b91c1c;">加载失败：${esc(state.error)}</td></tr>`
                : !pageRows.length
                    ? `<tr><td colspan="8" class="caw-empty">当前筛选条件下暂无账号记录</td></tr>`
                    : pageRows.map((rec) => {
                        const isProtected = rec.role === 'admin' || rec.username === myUsername;
                        const checked = state.selected.has(rec.username) ? ' checked' : '';
                        return `
                            <tr class="${rec.is_active ? '' : 'is-inactive'}" data-caw-row="${esc(rec.username)}">
                                <td style="width:32px;text-align:center;">
                                    <input type="checkbox" data-caw-check="${esc(rec.username)}"${checked}${isProtected ? ' disabled title="受保护账号"' : ''}>
                                </td>
                                <td><strong>${esc(rec.username)}</strong></td>
                                <td>${renderRoleBadges(rec)}</td>
                                <td>${esc(rec.school || '-')}</td>
                                <td>${esc(rec.class_name || '-')}</td>
                                <td>
                                    <span class="caw-status ${rec.is_active ? 'caw-status--on' : 'caw-status--off'}">
                                        ${rec.is_active ? '● 启用' : '○ 停用'}
                                    </span>
                                </td>
                                <td style="color:#64748b;font-size:11.5px;white-space:nowrap;">${esc(formatTime(rec.last_login_at))}</td>
                                <td>
                                    <div class="caw-row-ops">
                                        <button type="button" class="caw-op-btn caw-op-btn--primary" data-caw-op="edit" data-caw-user="${esc(rec.username)}">编辑</button>
                                        <button type="button" class="caw-op-btn" data-caw-op="reset" data-caw-user="${esc(rec.username)}">改密</button>
                                        ${isProtected ? '' : `<button type="button" class="caw-op-btn caw-op-btn--warn" data-caw-op="toggle" data-caw-user="${esc(rec.username)}">${rec.is_active ? '停用' : '启用'}</button>`}
                                        ${isProtected ? '' : `<button type="button" class="caw-op-btn caw-op-btn--danger" data-caw-op="delete" data-caw-user="${esc(rec.username)}">删除</button>`}
                                    </div>
                                </td>
                            </tr>
                        `;
                    }).join('');

        root.innerHTML = `
            <div class="caw-wrap">
                <div class="caw-stats">
                    ${pills.map(([key, label, num]) => `
                        <button type="button" class="caw-stat-pill${state.roleFilter === key ? ' is-active' : ''}" data-caw-role-pill="${key}">
                            <span>${label}</span><em>${num}</em>
                        </button>
                    `).join('')}
                </div>

                <div class="caw-toolbar">
                    <input type="search" class="caw-input" data-caw-filter="keyword" value="${esc(state.keyword)}" placeholder="🔍 搜索姓名 / 账号 / 班级 / 学校…">
                    <select class="caw-select" data-caw-filter="school" aria-label="按学校筛选">
                        <option value="all"${state.schoolFilter === 'all' ? ' selected' : ''}>全部学校 (${opts.schools.length})</option>
                        ${opts.schools.map((s) => `<option value="${esc(s)}"${state.schoolFilter === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}
                    </select>
                    <select class="caw-select" data-caw-filter="class" aria-label="按班级筛选">
                        <option value="all"${state.classFilter === 'all' ? ' selected' : ''}>全部班级 (${opts.classes.length})</option>
                        ${opts.classes.map((c) => `<option value="${esc(c)}"${state.classFilter === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
                    </select>
                    <select class="caw-select" data-caw-filter="status" aria-label="按状态筛选">
                        <option value="all"${state.statusFilter === 'all' ? ' selected' : ''}>全部状态</option>
                        <option value="active"${state.statusFilter === 'active' ? ' selected' : ''}>仅启用</option>
                        <option value="inactive"${state.statusFilter === 'inactive' ? ' selected' : ''}>仅停用</option>
                    </select>
                    <div style="display:flex;gap:6px;white-space:nowrap;">
                        <button type="button" class="btn btn-gray btn-sm" data-caw-action="refresh"><i class="ti ti-refresh"></i> 刷新</button>
                        <button type="button" class="btn btn-green btn-sm" data-caw-action="export"><i class="ti ti-file-spreadsheet"></i> 导出名单</button>
                    </div>
                </div>

                <div class="caw-batch-bar">
                    <div class="caw-batch-info">
                        <span>匹配 <strong>${totalFiltered}</strong> 人 / 云端共 <strong>${counts.all}</strong> 人</span>
                        <span>·</span>
                        <span>已勾选 <strong style="color:#1d4ed8;">${state.selected.size}</strong> 人</span>
                        ${totalFiltered > 0 ? `<button type="button" class="caw-op-btn" data-caw-action="select-filtered">全选筛选结果</button>` : ''}
                        ${state.selected.size > 0 ? `<button type="button" class="caw-op-btn" data-caw-action="clear-selected">清空勾选</button>` : ''}
                    </div>
                    <div class="caw-batch-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-caw-action="batch-migrate"${state.selected.size ? '' : ' disabled'} title="批量修改所选账号的学校、班级、升班前缀或角色">
                            <i class="ti ti-arrows-exchange"></i> 批量迁移/升班
                        </button>
                        <button type="button" class="btn btn-gray btn-sm" data-caw-action="batch-enable"${state.selected.size ? '' : ' disabled'}>批量启用</button>
                        <button type="button" class="btn btn-orange btn-sm" data-caw-action="batch-disable"${state.selected.size ? '' : ' disabled'}>批量停用</button>
                        <button type="button" class="btn btn-red btn-sm" data-caw-action="batch-delete"${state.selected.size ? '' : ' disabled'}>批量删除</button>
                    </div>
                </div>

                <div class="caw-table-wrap">
                    <table class="caw-table">
                        <thead>
                            <tr>
                                <th style="width:32px;text-align:center;"><input type="checkbox" data-caw-check-page${allPageSelected ? ' checked' : ''} title="勾选本页"></th>
                                <th>姓名 / 账号</th>
                                <th>角色权限</th>
                                <th>所属学校</th>
                                <th>班级 / 级部</th>
                                <th>状态</th>
                                <th>最近登录</th>
                                <th>操作</th>
                            </tr>
                        </thead>
                        <tbody>${rowsHtml}</tbody>
                    </table>
                </div>

                <div class="caw-pager">
                    <div>
                        显示第 <strong>${totalFiltered ? startIdx + 1 : 0}</strong> - <strong>${Math.min(startIdx + pageRows.length, totalFiltered)}</strong> 条，共 <strong>${totalFiltered}</strong> 条
                        ${isAdminUser ? '' : '（当前角色权限范围内）'}
                    </div>
                    <div class="caw-pager-controls">
                        <label>每页
                            <select class="caw-select" style="width:auto;height:28px;display:inline-block;" data-caw-action="page-size">
                                <option value="50"${pageSize === 50 ? ' selected' : ''}>50</option>
                                <option value="100"${pageSize === 100 ? ' selected' : ''}>100</option>
                                <option value="300"${pageSize === 300 ? ' selected' : ''}>300</option>
                                <option value="0"${pageSize === 0 ? ' selected' : ''}>显示全部</option>
                            </select>
                        </label>
                        <button type="button" class="caw-op-btn" data-caw-action="prev-page"${state.page <= 1 ? ' disabled' : ''}>上一页</button>
                        <span>${state.page} / ${totalPages}</span>
                        <button type="button" class="caw-op-btn" data-caw-action="next-page"${state.page >= totalPages ? ' disabled' : ''}>下一页</button>
                    </div>
                </div>
            </div>
        `;
    }

    async function loadAll(force = false) {
        if (state.loading) return;
        if (state.loadedOnce && !force) {
            render();
            return;
        }
        if (!window.EdgeGateway || typeof window.EdgeGateway.listAllAccounts !== 'function') {
            state.error = '云端账号网关未就绪，请刷新后重试';
            render();
            return;
        }
        state.loading = true;
        state.error = '';
        render();
        try {
            const res = await window.EdgeGateway.listAllAccounts({ include_inactive: true });
            state.allRecords = Array.isArray(res?.records) ? res.records : [];
            state.loadedOnce = true;
            // Prune stale selections
            const validNames = new Set(state.allRecords.map((r) => r.username));
            for (const u of Array.from(state.selected)) {
                if (!validNames.has(u)) state.selected.delete(u);
            }
        } catch (err) {
            state.error = err?.message || String(err);
        } finally {
            state.loading = false;
            render();
        }
    }

    function exportFilteredExcel() {
        if (typeof window.XLSX === 'undefined') {
            window.UI?.alert?.('Excel 导出组件尚未加载，请稍候重试');
            return;
        }
        if (!state.filtered.length) {
            window.UI?.toast?.('当前列表为空，无可导出数据', 'warning');
            return;
        }
        const rows = [['姓名/账号', '主角色', '全部角色', '所属学校', '班级/级部', '状态', '最近登录']];
        state.filtered.forEach((rec) => {
            const rolesText = (Array.isArray(rec.roles) && rec.roles.length ? rec.roles : [rec.role])
                .map((r) => ROLE_META[r]?.label || r)
                .join('、');
            rows.push([
                rec.username,
                ROLE_META[rec.role]?.label || rec.role,
                rolesText,
                rec.school || '',
                rec.class_name || '',
                rec.is_active ? '启用' : '停用',
                formatTime(rec.last_login_at)
            ]);
        });
        const wb = window.XLSX.utils.book_new();
        const ws = window.XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 16 }, { wch: 12 }, { wch: 18 }, { wch: 16 }, { wch: 12 }, { wch: 8 }, { wch: 18 }];
        window.XLSX.utils.book_append_sheet(wb, ws, '云端账号名单');
        window.XLSX.writeFile(wb, `云端账号名单_${new Date().toISOString().slice(0, 10)}.xlsx`);
    }

    async function openEditDialog(username) {
        const rec = state.allRecords.find((r) => r.username === username);
        if (!rec || !window.Swal) return;
        const me = getCurrentUser();
        const isAdminUser = me?.role === 'admin' || (Array.isArray(me?.roles) && me.roles.includes('admin'));
        const existingRoles = Array.isArray(rec.roles) ? rec.roles : [rec.role];
        const hasTeacherDual = existingRoles.includes('teacher') && existingRoles.includes('class_teacher');

        const { value } = await window.Swal.fire({
            title: `编辑云端账号：${esc(username)}`,
            width: 480,
            showCancelButton: true,
            confirmButtonText: '保存修改',
            cancelButtonText: '取消',
            html: `
                <div class="caw-form-grid">
                    <div class="caw-form-field">
                        <label>主角色</label>
                        <select id="caw-edit-role">
                            <option value="teacher"${rec.role === 'teacher' ? ' selected' : ''}>科任教师</option>
                            <option value="class_teacher"${rec.role === 'class_teacher' ? ' selected' : ''}>班主任</option>
                            <option value="parent"${rec.role === 'parent' ? ' selected' : ''}>家长 / 学生</option>
                            <option value="grade_director"${rec.role === 'grade_director' ? ' selected' : ''}>级部主任</option>
                            ${isAdminUser ? `<option value="director"${rec.role === 'director' ? ' selected' : ''}>教务主任</option>` : ''}
                            ${isAdminUser ? `<option value="admin"${rec.role === 'admin' ? ' selected' : ''}>管理员</option>` : ''}
                        </select>
                    </div>
                    <div class="caw-form-field" style="display:flex;align-items:center;gap:8px;">
                        <input type="checkbox" id="caw-edit-dual" style="width:16px;height:16px;"${hasTeacherDual || rec.role === 'class_teacher' ? ' checked' : ''}>
                        <label for="caw-edit-dual" style="margin:0;cursor:pointer;">班主任同时保留【科任教师】双角色（可看本班全科 + 所教全部班级本科）</label>
                    </div>
                    <div class="caw-form-field">
                        <label>所属学校</label>
                        <input type="text" id="caw-edit-school" value="${esc(rec.school || '')}" placeholder="如：银山实验">
                    </div>
                    <div class="caw-form-field">
                        <label>班级 / 级部（班主任、家长填班级如 8.3；级部主任填年级如 8）</label>
                        <input type="text" id="caw-edit-class" value="${esc(rec.class_name || '')}" placeholder="如：8.3">
                    </div>
                </div>
            `,
            preConfirm: () => {
                const role = document.getElementById('caw-edit-role')?.value || 'teacher';
                const dual = document.getElementById('caw-edit-dual')?.checked;
                const school = (document.getElementById('caw-edit-school')?.value || '').trim();
                const class_name = (document.getElementById('caw-edit-class')?.value || '').trim();
                if (role !== 'admin' && !school) {
                    window.Swal.showValidationMessage('所属学校不能为空');
                    return false;
                }
                if ((role === 'class_teacher' || role === 'parent' || role === 'grade_director') && !class_name) {
                    window.Swal.showValidationMessage('该角色必须填写班级或级部');
                    return false;
                }
                const roles = role === 'class_teacher' && dual ? ['class_teacher', 'teacher'] : [role];
                return { username, role, roles, school, class_name };
            }
        });
        if (!value) return;
        try {
            window.UI?.loading?.(true, '正在更新云端账号…');
            await window.EdgeGateway.updateAccount(value);
            window.UI?.loading?.(false);
            window.UI?.toast?.(`已更新账号 ${username}`, 'success');
            await loadAll(true);
        } catch (err) {
            window.UI?.loading?.(false);
            window.UI?.alert?.(`更新失败：${err?.message || err}`);
        }
    }

    async function openResetPasswordDialog(username) {
        if (!window.Swal) return;
        const suggested = generateTempPassword();
        const { value } = await window.Swal.fire({
            title: `重置密码：${esc(username)}`,
            width: 440,
            showCancelButton: true,
            confirmButtonText: '确认重置',
            cancelButtonText: '取消',
            html: `
                <div class="caw-form-grid">
                    <div class="caw-form-field">
                        <label>新密码（至少 8 位）</label>
                        <input type="text" id="caw-reset-pass" value="${esc(suggested)}" autocomplete="off">
                        <div class="caw-form-hint">已自动生成随机临时密码，可直接修改或复制发给本人；仅影响该账号。</div>
                    </div>
                </div>
            `,
            preConfirm: () => {
                const pass = (document.getElementById('caw-reset-pass')?.value || '').trim();
                if (pass.length < 8) {
                    window.Swal.showValidationMessage('新密码长度至少需要 8 位');
                    return false;
                }
                return pass;
            }
        });
        if (!value) return;
        try {
            window.UI?.loading?.(true, '正在重置密码…');
            await window.EdgeGateway.resetAccountPassword(username, value);
            window.UI?.loading?.(false);
            try { await navigator.clipboard?.writeText?.(value); } catch (_) {}
            window.UI?.toast?.(`账号 ${username} 新密码已生效（已尝试复制到剪贴板）`, 'success');
        } catch (err) {
            window.UI?.loading?.(false);
            window.UI?.alert?.(`重置密码失败：${err?.message || err}`);
        }
    }

    async function openBatchMigrateDialog() {
        const usernames = Array.from(state.selected);
        if (!usernames.length || !window.Swal) return;
        const me = getCurrentUser();
        const isAdminUser = me?.role === 'admin' || (Array.isArray(me?.roles) && me.roles.includes('admin'));

        const { value } = await window.Swal.fire({
            title: `批量迁移 / 升班（已选 ${usernames.length} 人）`,
            width: 520,
            showCancelButton: true,
            confirmButtonText: '执行批量迁移',
            cancelButtonText: '取消',
            html: `
                <div class="caw-form-grid">
                    <div class="caw-form-hint">留空的字段将保持原值不变，已选账号的密码不会被重置。</div>
                    ${isAdminUser ? `
                    <div class="caw-form-field">
                        <label>迁移到目标学校（留空不变）</label>
                        <input type="text" id="caw-mig-school" placeholder="例如：银山实验">
                    </div>` : ''}
                    <div class="caw-form-field">
                        <label>方式 A：班号前缀批量替换（适合跨学年升班，如 8. → 9.）</label>
                        <div style="display:grid;grid-template-columns:1fr auto 1fr;gap:8px;align-items:center;">
                            <input type="text" id="caw-mig-from" placeholder="原前缀，如 8.">
                            <span>→</span>
                            <input type="text" id="caw-mig-to" placeholder="新前缀，如 9.">
                        </div>
                    </div>
                    <div class="caw-form-field">
                        <label>方式 B：统一设置目标班级（留空不变，优先于前缀替换）</label>
                        <input type="text" id="caw-mig-class" placeholder="例如：9.1">
                    </div>
                    <div class="caw-form-field">
                        <label>批量调整角色（留空不变）</label>
                        <select id="caw-mig-role">
                            <option value="">— 保持原角色 —</option>
                            <option value="teacher">科任教师</option>
                            <option value="class_teacher">班主任（自动保留科任双角色）</option>
                            <option value="parent">家长 / 学生</option>
                            <option value="grade_director">级部主任</option>
                            ${isAdminUser ? '<option value="director">教务主任</option>' : ''}
                        </select>
                    </div>
                </div>
            `,
            preConfirm: () => {
                const target_school = (document.getElementById('caw-mig-school')?.value || '').trim();
                const class_replace_from = (document.getElementById('caw-mig-from')?.value || '').trim();
                const class_replace_to = (document.getElementById('caw-mig-to')?.value || '').trim();
                const target_class = (document.getElementById('caw-mig-class')?.value || '').trim();
                const target_role = (document.getElementById('caw-mig-role')?.value || '').trim();
                if (!target_school && !class_replace_from && !target_class && !target_role) {
                    window.Swal.showValidationMessage('请至少填写一项迁移目标');
                    return false;
                }
                return { usernames, target_school, class_replace_from, class_replace_to, target_class, target_role };
            }
        });
        if (!value) return;
        try {
            window.UI?.loading?.(true, `正在迁移 ${usernames.length} 个云端账号…`);
            const res = await window.EdgeGateway.batchMigrateAccounts(value);
            window.UI?.loading?.(false);
            window.UI?.toast?.(`迁移完成：更新 ${res?.count || 0} 人${res?.skipped ? `，跳过 ${res.skipped} 人` : ''}`, 'success');
            state.selected.clear();
            await loadAll(true);
        } catch (err) {
            window.UI?.loading?.(false);
            window.UI?.alert?.(`批量迁移失败：${err?.message || err}`);
        }
    }

    async function setStatus(usernames, nextActive) {
        const list = Array.isArray(usernames) ? usernames : [usernames];
        if (!list.length) return;
        const label = nextActive ? '启用' : '停用';
        const ok = await (window.UI?.confirm ? window.UI.confirm(`确定要${label}选中的 ${list.length} 个云端账号吗？${nextActive ? '' : '\n停用后将立即踢出其登录状态。'}`) : Promise.resolve(confirm(`确定${label} ${list.length} 个账号？`)));
        if (!ok) return;
        try {
            window.UI?.loading?.(true, `正在${label}账号…`);
            const res = await window.EdgeGateway.setAccountsStatus(list, nextActive);
            window.UI?.loading?.(false);
            window.UI?.toast?.(`已${label} ${res?.count || 0} 个账号`, 'success');
            state.selected.clear();
            await loadAll(true);
        } catch (err) {
            window.UI?.loading?.(false);
            window.UI?.alert?.(`${label}失败：${err?.message || err}`);
        }
    }

    async function deleteUsers(usernames) {
        const list = Array.isArray(usernames) ? usernames : [usernames];
        if (!list.length) return;
        const ok = await (window.UI?.confirm ? window.UI.confirm(`⚠️ 确定永久删除选中的 ${list.length} 个云端账号吗？\n\n删除后不可恢复，管理员与当前登录账号会自动跳过。`) : Promise.resolve(confirm(`确定删除 ${list.length} 个账号？`)));
        if (!ok) return;
        try {
            window.UI?.loading?.(true, '正在删除云端账号…');
            const res = await window.EdgeGateway.deleteAccounts(list);
            window.UI?.loading?.(false);
            window.UI?.toast?.(`已删除 ${res?.count || 0} 个云端账号`, 'success');
            state.selected.clear();
            await loadAll(true);
        } catch (err) {
            window.UI?.loading?.(false);
            window.UI?.alert?.(`删除失败：${err?.message || err}`);
        }
    }

    function bindEvents(root) {
        if (!root || root.__cawBound) return;
        root.__cawBound = true;

        root.addEventListener('input', (e) => {
            const el = e.target;
            if (el?.dataset?.cawFilter === 'keyword') {
                state.keyword = el.value || '';
                state.page = 1;
                render();
                const nextInput = root.querySelector('[data-caw-filter="keyword"]');
                if (nextInput) {
                    nextInput.focus();
                    const len = nextInput.value.length;
                    nextInput.setSelectionRange?.(len, len);
                }
            }
        });

        root.addEventListener('change', (e) => {
            const el = e.target;
            if (!el) return;
            if (el.dataset.cawFilter === 'school') {
                state.schoolFilter = el.value || 'all';
                state.classFilter = 'all';
                state.page = 1;
                render();
                return;
            }
            if (el.dataset.cawFilter === 'class') {
                state.classFilter = el.value || 'all';
                state.page = 1;
                render();
                return;
            }
            if (el.dataset.cawFilter === 'status') {
                state.statusFilter = el.value || 'all';
                state.page = 1;
                render();
                return;
            }
            if (el.dataset.cawAction === 'page-size') {
                state.pageSize = Number(el.value) || 0;
                state.page = 1;
                render();
                return;
            }
            if (el.hasAttribute('data-caw-check-page')) {
                const me = getCurrentUser();
                const myUsername = String(me?.username || me?.name || '').trim();
                const startIdx = state.pageSize === 0 ? 0 : (state.page - 1) * state.pageSize;
                const pageRows = state.pageSize === 0 ? state.filtered : state.filtered.slice(startIdx, startIdx + state.pageSize);
                pageRows.forEach((r) => {
                    if (r.role === 'admin' || r.username === myUsername) return;
                    if (el.checked) state.selected.add(r.username);
                    else state.selected.delete(r.username);
                });
                render();
                return;
            }
            if (el.dataset.cawCheck) {
                if (el.checked) state.selected.add(el.dataset.cawCheck);
                else state.selected.delete(el.dataset.cawCheck);
                render();
            }
        });

        root.addEventListener('click', (e) => {
            const pill = e.target?.closest?.('[data-caw-role-pill]');
            if (pill) {
                state.roleFilter = pill.dataset.cawRolePill || 'all';
                state.page = 1;
                render();
                return;
            }
            const opBtn = e.target?.closest?.('[data-caw-op]');
            if (opBtn) {
                const op = opBtn.dataset.cawOp;
                const username = opBtn.dataset.cawUser;
                const rec = state.allRecords.find((r) => r.username === username);
                if (op === 'edit') openEditDialog(username);
                else if (op === 'reset') openResetPasswordDialog(username);
                else if (op === 'toggle' && rec) setStatus([username], !rec.is_active);
                else if (op === 'delete') deleteUsers([username]);
                return;
            }
            const actBtn = e.target?.closest?.('[data-caw-action]');
            if (!actBtn) return;
            const action = actBtn.dataset.cawAction;
            if (action === 'refresh') loadAll(true);
            else if (action === 'export') exportFilteredExcel();
            else if (action === 'select-filtered') {
                const me = getCurrentUser();
                const myUsername = String(me?.username || me?.name || '').trim();
                state.filtered.forEach((r) => {
                    if (r.role !== 'admin' && r.username !== myUsername) state.selected.add(r.username);
                });
                render();
            } else if (action === 'clear-selected') {
                state.selected.clear();
                render();
            } else if (action === 'batch-migrate') openBatchMigrateDialog();
            else if (action === 'batch-enable') setStatus(Array.from(state.selected), true);
            else if (action === 'batch-disable') setStatus(Array.from(state.selected), false);
            else if (action === 'batch-delete') deleteUsers(Array.from(state.selected));
            else if (action === 'prev-page' && state.page > 1) { state.page -= 1; render(); }
            else if (action === 'next-page') { state.page += 1; render(); }
        });
    }

    window.CloudAccountsWorkbench = {
        __loaded: true,
        mount(force = false) {
            const root = document.getElementById('admin-cloud-accounts-root');
            if (!root) return;
            bindEvents(root);
            loadAll(force);
        },
        refresh() {
            return loadAll(true);
        }
    };
})();
