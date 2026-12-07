// Account management handlers for the D1 gateway.
// Handles: search, login sessions, update, reset/change password,
// export, bulk upsert, delete, and migration status.
import { normalizeText } from './worker-http-helpers.js';
import {
  jsonResponse, badRequest, forbidden,
  isAdmin, hasRole, canSearchAccounts, canBulkManageAccounts,
  accountVisible, accountEditable, sanitizeAccountRecord, validateAssignedRoles,
  normalizeDbAccountRow, normalizeAccountUpsertRow, validateAccountUpsertRow,
  getSystemUserRow, upsertSystemUser,
  ensureLoginSessionsTable, normalizeLoginSessionRow,
  queryRows, revokeUserSessions
} from './worker-auth.js';
import {
  hashAccountPassword, verifyAccountPasswordHash, PBKDF2_SCHEME
} from './worker-crypto.js';

// Maximum number of accounts per batch.  Keeps PBKDF2 hashing within
// Cloudflare Worker CPU limits (~50 ms budget).
const ACCOUNT_UPSERT_BATCH_LIMIT = 50;
const ACCOUNT_LIST_COLUMNS = [
  'username', 'role', 'roles_json', 'school', 'class_name', 'teacher_name',
  'password_hash', 'password_scheme', 'password_source', 'has_password',
  'is_active', 'last_login_at', 'created_at', 'updated_at'
].join(', ');
const LOGIN_SESSION_LIST_COLUMNS = [
  'id', 'username', 'role', 'school', 'class_name', 'session_id',
  'device_label', 'device_type', 'browser', 'os', 'platform', 'language',
  'timezone', 'screen', 'user_agent', 'ip_address', 'login_at',
  'last_seen_at', 'session_expires_at', 'status'
].join(', ');

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function searchAccountsRows(db, keyword, session, limit) {
  let sql = `
    SELECT ${ACCOUNT_LIST_COLUMNS} FROM system_users
    WHERE is_active = 1
      AND LOWER(username) LIKE LOWER(?)
  `;
  const bindings = [`%${keyword}%`];
  if (!isAdmin(session)) {
    sql += ' AND school = ?';
    bindings.push(normalizeText(session.school));
  }
  sql += ' LIMIT ?';
  bindings.push(limit);
  const rows = await queryRows(db, sql, bindings, normalizeDbAccountRow);
  return rows.filter((row) => accountVisible(session, row)).map((row) => sanitizeAccountRecord(row));
}

// ---------------------------------------------------------------------------
// Exported handlers
// ---------------------------------------------------------------------------

export async function handleAccountSearch(request, db, session, payload) {
  if (!canSearchAccounts(session)) return forbidden(request, 'No permission to search accounts');
  const keyword = normalizeText(payload.keyword);
  if (!keyword) return badRequest(request, 'keyword is required');
  const limit = Math.max(1, Math.min(Number(payload.limit ?? 50) || 50, 100));
  const records = await searchAccountsRows(db, keyword, session, limit);
  return jsonResponse(200, { ok: true, records }, request);
}

export async function handleLoginSessionList(request, db, session, payload) {
  await ensureLoginSessionsTable(db);
  const mode = normalizeText(payload.mode) || 'self';
  const limit = Math.max(1, Math.min(Number(payload.limit ?? 50) || 50, 200));
  const bindings = [];
  let sql = `SELECT ${LOGIN_SESSION_LIST_COLUMNS} FROM login_sessions`;
  if (mode === 'all') {
    if (!isAdmin(session)) return forbidden(request, 'Only admin can view all login sessions');
  } else {
    sql += ' WHERE username = ?';
    bindings.push(normalizeText(session.username));
  }
  sql += ' ORDER BY login_at DESC LIMIT ?';
  bindings.push(limit);
  const records = await queryRows(db, sql, bindings, normalizeLoginSessionRow);
  return jsonResponse(200, {
    ok: true,
    records,
    current_session_id: normalizeText(session.session_id),
    scope: mode === 'all' && isAdmin(session) ? 'all' : 'self'
  }, request);
}

export async function handleAccountUpdate(request, db, session, payload) {
  if (!canSearchAccounts(session)) return forbidden(request, 'No permission to update accounts');
  const username = normalizeText(payload.username);
  if (!username) return badRequest(request, 'username is required');
  const existing = await getSystemUserRow(db, username, { includeInactive: true });
  if (!existing || !existing.is_active) return badRequest(request, 'account not found');
  if (!accountEditable(session, existing)) return forbidden(request, 'Out of scope');
  const nextRole = normalizeText(payload.role) || normalizeText(existing.role) || 'teacher';
  let nextSchool = normalizeText(payload.school ?? existing.school);
  let nextClassName = normalizeText(payload.class_name ?? existing.class_name);
  if (nextRole === 'teacher' && !nextClassName) nextClassName = '教师';
  if (nextRole === 'director' || nextRole === 'admin') nextClassName = '';
  if (nextRole !== 'admin' && !nextSchool) return badRequest(request, 'school is required');
  if (nextRole === 'admin') nextSchool = '系统';
  if ((nextRole === 'parent' || nextRole === 'class_teacher') && !nextClassName) return badRequest(request, 'class_name is required');
  if (nextRole === 'grade_director' && !nextClassName) return badRequest(request, 'class_name is required');
  if (!isAdmin(session) && (nextRole === 'admin' || nextRole === 'director')) {
    return forbidden(request, 'Only admin can elevate account to admin/director');
  }
  if (hasRole(session, 'director') && normalizeText(nextSchool) !== normalizeText(session?.school)) {
    return forbidden(request, 'Director can only manage accounts in own school');
  }
  if (normalizeText(existing.role) === 'admin' && normalizeText(existing.username) === normalizeText(session.username) && nextRole !== 'admin') {
    return forbidden(request, 'Cannot downgrade current admin account from browser');
  }
  const payloadRoles = Array.isArray(payload.roles)
    ? payload.roles.map((role) => normalizeText(role)).filter(Boolean)
    : [];
  const existingRoles = Array.isArray(existing.roles)
    ? existing.roles.map((role) => normalizeText(role)).filter(Boolean)
    : [];
  // Without explicit roles, keep secondary memberships but drop the previous
  // primary role when it changes; otherwise a demoted director keeps
  // "director" in roles_json and stays a director.
  const previousRole = normalizeText(existing.role);
  const carriedRoles = nextRole === previousRole
    ? existingRoles
    : existingRoles.filter((role) => role !== previousRole);
  const nextRoles = payloadRoles.length
    ? Array.from(new Set([nextRole, ...payloadRoles]))
    : Array.from(new Set([nextRole, ...carriedRoles].filter(Boolean)));
  const roleError = validateAssignedRoles(session, {
    username,
    role: nextRole,
    roles: nextRoles,
    school: nextSchool,
    class_name: nextClassName
  }, existingRoles);
  if (roleError) return forbidden(request, roleError);
  await upsertSystemUser(db, {
    ...existing,
    role: nextRole,
    roles: nextRoles.length ? nextRoles : [nextRole],
    school: nextSchool,
    class_name: nextClassName,
    teacher_name: normalizeText(payload.teacher_name || existing.teacher_name || existing.display_name || existing.username),
    updated_at: new Date().toISOString(),
    has_password: existing.has_password || Boolean(existing.password_hash)
  });
  const updated = await getSystemUserRow(db, username, { includeInactive: true });
  return jsonResponse(200, { ok: true, record: sanitizeAccountRecord(updated) }, request);
}

export async function handleAccountResetPassword(request, db, session, payload) {
  if (!canSearchAccounts(session)) return forbidden(request, 'No permission to reset accounts');
  const username = normalizeText(payload.username);
  const newPassword = normalizeText(payload.new_password);
  if (!username || !newPassword) return badRequest(request, 'username and new_password are required');
  if (newPassword.length < 8) return badRequest(request, 'new_password must be at least 8 characters');
  const existing = await getSystemUserRow(db, username, { includeInactive: true });
  if (!existing || !existing.is_active) return badRequest(request, 'account not found');
  if (!accountEditable(session, existing)) return forbidden(request, 'Out of scope');
  const passwordHash = await hashAccountPassword(newPassword);
  await upsertSystemUser(db, {
    ...existing,
    password_hash: passwordHash,
    password_scheme: PBKDF2_SCHEME,
    password_source: 'cloudflare_reset',
    has_password: true,
    updated_at: new Date().toISOString()
  });
  // A reset password must sign the account out everywhere else.
  await revokeUserSessions(db, [username], { exceptSessionId: session.session_id });
  const updated = await getSystemUserRow(db, username, { includeInactive: true });
  return jsonResponse(200, { ok: true, record: sanitizeAccountRecord(updated) }, request);
}

export async function handleAccountChangePassword(request, db, session, payload) {
  const oldPassword = normalizeText(payload.old_password);
  const newPassword = normalizeText(payload.new_password);
  if (!oldPassword || !newPassword) return badRequest(request, 'old_password and new_password are required');
  if (newPassword.length < 8) return badRequest(request, 'new_password must be at least 8 characters');
  if (oldPassword === newPassword) return badRequest(request, 'new_password must differ from old_password');
  const existing = await getSystemUserRow(db, normalizeText(session.username), { includeInactive: true });
  if (!existing || !existing.is_active) return badRequest(request, 'current account not found');
  let verified = false;
  if (existing.password_hash) {
    verified = await verifyAccountPasswordHash(existing.password_hash, oldPassword);
  }
  if (!verified) return forbidden(request, 'old password mismatch');
  const passwordHash = await hashAccountPassword(newPassword);
  await upsertSystemUser(db, {
    ...existing,
    password_hash: passwordHash,
    password_scheme: PBKDF2_SCHEME,
    password_source: 'cloudflare_change',
    has_password: true,
    updated_at: new Date().toISOString()
  });
  // Keep the current device signed in; end every other session for this account.
  await revokeUserSessions(db, [session.username], { exceptSessionId: session.session_id });
  const updated = await getSystemUserRow(db, normalizeText(session.username), { includeInactive: true });
  return jsonResponse(200, { ok: true, record: sanitizeAccountRecord(updated) }, request);
}

export async function handleAccountExport(request, db, session) {
  if (!canBulkManageAccounts(session)) return forbidden(request, 'No permission to export accounts');
  let sql = `SELECT ${ACCOUNT_LIST_COLUMNS} FROM system_users WHERE is_active = 1`;
  const bindings = [];
  if (!isAdmin(session)) {
    sql += ' AND school = ?';
    bindings.push(normalizeText(session.school));
  }
  sql += ' ORDER BY school ASC, role ASC LIMIT 10000';
  const rows = await queryRows(db, sql, bindings, normalizeDbAccountRow);
  return jsonResponse(200, { ok: true, records: rows.map((row) => sanitizeAccountRecord(row)) }, request);
}

export async function handleAccountUpsertMany(request, db, session, payload) {
  if (!canBulkManageAccounts(session)) return forbidden(request, 'No permission to manage accounts');
  const rows = Array.isArray(payload.rows) ? payload.rows : [payload];
  // Guard: cap batch size to avoid PBKDF2 CPU exhaustion in a single Worker invocation.
  if (rows.length > ACCOUNT_UPSERT_BATCH_LIMIT) {
    return badRequest(request, `单次批量上限为 ${ACCOUNT_UPSERT_BATCH_LIMIT} 条，本次提交 ${rows.length} 条，请分批提交`);
  }
  const normalizedRows = rows.map((row) => normalizeAccountUpsertRow(row, session));
  const existingRows = [];
  for (let index = 0; index < normalizedRows.length; index += 1) {
    const reason = validateAccountUpsertRow(session, normalizedRows[index]);
    if (reason) return badRequest(request, `第 ${index + 1} 条账号数据无效: ${reason}`);
    const roleError = validateAssignedRoles(session, normalizedRows[index]);
    if (roleError) return forbidden(request, `第 ${index + 1} 条账号数据无效: ${roleError}`);
    const existing = await getSystemUserRow(db, normalizedRows[index].username, { includeInactive: true });
    // Bulk import overwrites password, role and scope.  A non-admin must not be
    // able to take over an account outside their scope (for example the
    // administrator) just by reusing its username.
    if (existing && !isAdmin(session) && !accountEditable(session, existing)) {
      return forbidden(request, `第 ${index + 1} 条账号 ${normalizedRows[index].username} 已存在且不在管理范围内`);
    }
    existingRows.push(existing);
  }
  // Pre-hash all passwords and fetch existing rows before batching to D1.
  const now = new Date().toISOString();
  const statements = [];
  for (let index = 0; index < normalizedRows.length; index += 1) {
    const row = normalizedRows[index];
    const existing = existingRows[index];
    const passwordHash = await hashAccountPassword(row.password);
    // Build the upsert statement inline so all writes go in a single db.batch() call.
    const normalized = {
      username: normalizeText(row.username),
      role: normalizeText(row.role) || 'guest',
      roles_json: JSON.stringify(Array.isArray(row.roles) ? Array.from(new Set(row.roles.map((r) => normalizeText(r)).filter(Boolean))) : [row.role || 'guest']),
      school: normalizeText(row.school) || null,
      class_name: normalizeText(row.class_name) || null,
      teacher_name: normalizeText(row.teacher_name || row.username) || null,
      password_hash: passwordHash,
      password_scheme: PBKDF2_SCHEME,
      password_source: 'cloudflare_upsert',
      has_password: 1,
      is_active: 1,
      last_login_at: normalizeText(existing?.last_login_at) || null,
      created_at: normalizeText(existing?.created_at) || now,
      updated_at: now
    };
    statements.push(
      db.prepare(`
        INSERT INTO system_users (
          username, role, roles_json, school, class_name, teacher_name,
          password_hash, password_scheme, password_source, has_password,
          is_active, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(username) DO UPDATE SET
          role = excluded.role,
          roles_json = excluded.roles_json,
          school = excluded.school,
          class_name = excluded.class_name,
          teacher_name = excluded.teacher_name,
          password_hash = excluded.password_hash,
          password_scheme = excluded.password_scheme,
          password_source = excluded.password_source,
          has_password = 1,
          is_active = excluded.is_active,
          last_login_at = COALESCE(system_users.last_login_at, excluded.last_login_at),
          created_at = system_users.created_at,
          updated_at = excluded.updated_at
      `).bind(
        normalized.username, normalized.role, normalized.roles_json,
        normalized.school, normalized.class_name, normalized.teacher_name,
        normalized.password_hash, normalized.password_scheme, normalized.password_source,
        normalized.has_password, normalized.is_active,
        normalized.last_login_at, normalized.created_at, normalized.updated_at
      )
    );
  }
  // Atomic batch write — all rows succeed or all fail together.
  if (statements.length) await db.batch(statements);
  // Passwords were (re)issued for these accounts; existing sessions must end.
  await revokeUserSessions(db, normalizedRows.map((row) => row.username), { exceptSessionId: session.session_id });
  return jsonResponse(200, { ok: true, count: normalizedRows.length }, request);
}

export async function handleAccountDeleteNonAdmin(request, db, session) {
  if (!canBulkManageAccounts(session)) return forbidden(request, 'No permission to delete accounts');
  let sql = `
    UPDATE system_users
    SET is_active = 0, updated_at = ?
    WHERE role <> 'admin' AND role <> 'director'
  `;
  const bindings = [new Date().toISOString()];
  if (!isAdmin(session)) {
    sql += ' AND school = ?';
    bindings.push(normalizeText(session.school));
  }
  const result = await db.prepare(sql).bind(...bindings).run();
  return jsonResponse(200, { ok: true, count: Number(result?.meta?.changes || 0) }, request);
}

export async function handleAccountListAll(request, db, session, payload = {}) {
  if (!canSearchAccounts(session)) return forbidden(request, 'No permission to list accounts');
  const includeInactive = payload?.include_inactive !== false && canBulkManageAccounts(session);
  const clauses = [];
  const bindings = [];
  if (!includeInactive) {
    clauses.push('is_active = 1');
  }
  if (!isAdmin(session)) {
    clauses.push('school = ?');
    bindings.push(normalizeText(session.school));
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const sql = `
    SELECT ${ACCOUNT_LIST_COLUMNS} FROM system_users
    ${whereSql}
    ORDER BY is_active DESC, school ASC, role ASC, class_name ASC, username ASC
    LIMIT 10000
  `;
  const rows = await queryRows(db, sql, bindings, normalizeDbAccountRow);
  const records = rows
    .filter((row) => accountVisible(session, row))
    .map((row) => ({
      ...sanitizeAccountRecord(row),
      is_active: Number(row?.is_active ?? 1) !== 0,
      last_login_at: normalizeText(row?.last_login_at) || null,
      updated_at: normalizeText(row?.updated_at) || null
    }));
  return jsonResponse(200, { ok: true, records, total: records.length }, request);
}

export async function handleAccountSetStatus(request, db, session, payload = {}) {
  if (!canBulkManageAccounts(session)) return forbidden(request, 'No permission to change account status');
  const rawList = Array.isArray(payload.usernames) ? payload.usernames : (payload.username ? [payload.username] : []);
  const usernames = Array.from(new Set(rawList.map((u) => normalizeText(u)).filter(Boolean)));
  if (!usernames.length) return badRequest(request, 'usernames is required');
  if (usernames.length > 200) return badRequest(request, '单次最多操作 200 个账号');
  const nextActive = payload.is_active === false || Number(payload.is_active) === 0 ? 0 : 1;
  const now = new Date().toISOString();
  const statements = [];
  const affected = [];
  for (const username of usernames) {
    const existing = await getSystemUserRow(db, username, { includeInactive: true });
    if (!existing) continue;
    if (!accountEditable(session, existing)) return forbidden(request, `无权操作账号 ${username}`);
    if (!nextActive && (normalizeText(existing.role) === 'admin' || normalizeText(existing.username) === normalizeText(session.username))) {
      return forbidden(request, `不能停用管理员或当前登录账号 (${username})`);
    }
    statements.push(
      db.prepare('UPDATE system_users SET is_active = ?, updated_at = ? WHERE username = ?')
        .bind(nextActive, now, username)
    );
    affected.push(username);
  }
  if (statements.length) await db.batch(statements);
  if (!nextActive && affected.length) {
    await revokeUserSessions(db, affected, { exceptSessionId: session.session_id });
  }
  return jsonResponse(200, { ok: true, count: affected.length, is_active: Boolean(nextActive) }, request);
}

export async function handleAccountDelete(request, db, session, payload = {}) {
  if (!canBulkManageAccounts(session)) return forbidden(request, 'No permission to delete accounts');
  const rawList = Array.isArray(payload.usernames) ? payload.usernames : (payload.username ? [payload.username] : []);
  const usernames = Array.from(new Set(rawList.map((u) => normalizeText(u)).filter(Boolean)));
  if (!usernames.length) return badRequest(request, 'usernames is required');
  if (usernames.length > 200) return badRequest(request, '单次最多删除 200 个账号');
  const statements = [];
  const affected = [];
  for (const username of usernames) {
    const existing = await getSystemUserRow(db, username, { includeInactive: true });
    if (!existing) continue;
    if (!accountEditable(session, existing)) return forbidden(request, `无权删除账号 ${username}`);
    if (normalizeText(existing.role) === 'admin' || normalizeText(existing.username) === normalizeText(session.username)) {
      return forbidden(request, `不能删除管理员或当前登录账号 (${username})`);
    }
    statements.push(db.prepare('DELETE FROM system_users WHERE username = ?').bind(username));
    affected.push(username);
  }
  if (statements.length) await db.batch(statements);
  if (affected.length) {
    await revokeUserSessions(db, affected, { exceptSessionId: session.session_id });
  }
  return jsonResponse(200, { ok: true, count: affected.length }, request);
}

export async function handleAccountBatchMigrate(request, db, session, payload = {}) {
  if (!canBulkManageAccounts(session)) return forbidden(request, 'No permission to migrate accounts');
  const rawList = Array.isArray(payload.usernames) ? payload.usernames : [];
  const usernames = Array.from(new Set(rawList.map((u) => normalizeText(u)).filter(Boolean)));
  if (!usernames.length) return badRequest(request, '请至少选择一个账号');
  if (usernames.length > 500) return badRequest(request, '单次批量迁移上限为 500 个账号');

  const targetSchool = normalizeText(payload.target_school);
  const targetClass = normalizeText(payload.target_class);
  const replaceFrom = normalizeText(payload.class_replace_from);
  const replaceTo = normalizeText(payload.class_replace_to);
  const targetRole = normalizeText(payload.target_role);
  const targetRoles = Array.isArray(payload.target_roles)
    ? payload.target_roles.map((r) => normalizeText(r)).filter(Boolean)
    : [];

  if (!targetSchool && !targetClass && !replaceFrom && !targetRole) {
    return badRequest(request, '请至少填写一项迁移目标（学校、班级、班号前缀替换或角色）');
  }
  if (!isAdmin(session) && targetSchool && targetSchool !== normalizeText(session.school)) {
    return forbidden(request, '仅管理员可跨校迁移账号');
  }
  if (!isAdmin(session) && (targetRole === 'admin' || targetRole === 'director')) {
    return forbidden(request, '仅管理员可将账号调整为管理员或教务主任');
  }

  const now = new Date().toISOString();
  const statements = [];
  let updatedCount = 0;
  let skippedCount = 0;

  for (const username of usernames) {
    const existing = await getSystemUserRow(db, username, { includeInactive: true });
    if (!existing) { skippedCount += 1; continue; }
    if (!accountEditable(session, existing)) return forbidden(request, `无权迁移账号 ${username}`);
    if (normalizeText(existing.role) === 'admin') { skippedCount += 1; continue; }

    const prevRole = normalizeText(existing.role) || 'teacher';
    const nextRole = targetRole || prevRole;
    let nextSchool = targetSchool || normalizeText(existing.school);
    let nextClass = normalizeText(existing.class_name);
    if (targetClass) {
      nextClass = targetClass;
    } else if (replaceFrom && nextClass.startsWith(replaceFrom)) {
      nextClass = replaceTo + nextClass.slice(replaceFrom.length);
    }
    if (nextRole === 'teacher' && !nextClass) nextClass = '教师';
    if (nextRole === 'director' || nextRole === 'admin') nextClass = '';
    if (nextRole === 'admin') nextSchool = '系统';

    const existingRoles = Array.isArray(existing.roles) ? existing.roles.map((r) => normalizeText(r)).filter(Boolean) : [prevRole];
    const nextRoles = targetRoles.length
      ? Array.from(new Set([nextRole, ...targetRoles]))
      : (targetRole
        ? (nextRole === 'class_teacher' ? ['class_teacher', 'teacher'] : [nextRole])
        : existingRoles);

    const roleError = validateAssignedRoles(session, {
      username,
      role: nextRole,
      roles: nextRoles,
      school: nextSchool,
      class_name: nextClass
    }, existingRoles);
    if (roleError) return forbidden(request, `${username}: ${roleError}`);

    statements.push(
      db.prepare(`
        UPDATE system_users
        SET role = ?, roles_json = ?, school = ?, class_name = ?, updated_at = ?
        WHERE username = ?
      `).bind(nextRole, JSON.stringify(nextRoles), nextSchool, nextClass, now, username)
    );
    updatedCount += 1;
  }

  if (statements.length) await db.batch(statements);
  return jsonResponse(200, { ok: true, count: updatedCount, skipped: skippedCount }, request);
}

export async function handleAccountMigrationStatus(request, db, session) {
  if (!canBulkManageAccounts(session)) return forbidden(request, 'No permission to view migration status');
  const summary = await db.prepare(`
    SELECT
      SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS total_accounts,
      SUM(CASE WHEN is_active = 1 AND password_hash IS NOT NULL AND password_hash <> '' THEN 1 ELSE 0 END) AS migrated_accounts,
      SUM(CASE WHEN is_active = 1 AND (password_hash IS NULL OR password_hash = '') THEN 1 ELSE 0 END) AS pending_accounts
    FROM system_users
  `).first();
  const roles = await queryRows(db, `
    SELECT
      role,
      SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS total_accounts,
      SUM(CASE WHEN is_active = 1 AND password_hash IS NOT NULL AND password_hash <> '' THEN 1 ELSE 0 END) AS migrated_accounts,
      SUM(CASE WHEN is_active = 1 AND (password_hash IS NULL OR password_hash = '') THEN 1 ELSE 0 END) AS pending_accounts
    FROM system_users
    GROUP BY role
    ORDER BY total_accounts DESC, role ASC
  `);
  const sources = await queryRows(db, `
    SELECT
      CASE
        WHEN password_source IS NULL OR password_source = '' THEN 'pending'
        ELSE password_source
      END AS password_source,
      COUNT(*) AS account_count
    FROM system_users
    WHERE is_active = 1
    GROUP BY CASE
      WHEN password_source IS NULL OR password_source = '' THEN 'pending'
      ELSE password_source
    END
    ORDER BY account_count DESC, password_source ASC
  `);
  const normalizedSources = new Map();
  sources.forEach((row) => {
    const rawSource = normalizeText(row.password_source) || 'pending';
    const normalizedSource = rawSource === 'supabase_login'
      ? 'historical_supabase_login'
      : rawSource;
    normalizedSources.set(
      normalizedSource,
      (normalizedSources.get(normalizedSource) || 0) + Number(row.account_count || 0)
    );
  });

  const totalAccounts = Number(summary?.total_accounts || 0);
  const migratedAccounts = Number(summary?.migrated_accounts || 0);
  const pendingAccounts = Number(summary?.pending_accounts || 0);
  const completionRate = totalAccounts > 0
    ? Number(((migratedAccounts / totalAccounts) * 100).toFixed(1))
    : 100;

  return jsonResponse(200, {
    ok: true,
    summary: {
      total_accounts: totalAccounts,
      migrated_accounts: migratedAccounts,
      pending_accounts: pendingAccounts,
      completion_rate: completionRate
    },
    roles: roles.map((row) => ({
      role: normalizeText(row.role) || 'guest',
      total_accounts: Number(row.total_accounts || 0),
      migrated_accounts: Number(row.migrated_accounts || 0),
      pending_accounts: Number(row.pending_accounts || 0)
    })),
    sources: Array.from(normalizedSources.entries())
      .map(([passwordSource, accountCount]) => ({
        password_source: passwordSource,
        account_count: accountCount
      }))
      .sort((left, right) => right.account_count - left.account_count || left.password_source.localeCompare(right.password_source)),
    fallback: {
      enabled: false,
      mode: pendingAccounts > 0 ? 'cloudflare-only-pending-account-repair-required' : 'cloudflare-only-ready'
    }
  }, request);
}
