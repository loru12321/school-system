(() => {
    if (typeof window === 'undefined') return;
    const CloudManager = window.CloudManager;
    const deps = window.CloudWorkspaceRuntimeDeps;
    const WorkspaceState = window.WorkspaceState || null;
    if (!CloudManager || !deps || window.__CLOUD_WORKSPACE_RUNTIME_PATCHED__) return;

    const {
        CLOUD_TABLE,
        AUTO_COHORT_SYNC_COOLDOWN_MS,
        safeToast,
        safeLoading,
        setCloudStatus,
        normalizeCohortId,
        extractCohortIdFromKey,
        getWorkspaceSnapshotKey,
        getCohortSyncCacheKey,
        countCachedCohortExams,
        parsePayload,
        packPayload,
        normalizeWorkspacePayload: normalizeCloudWorkspacePayload,
        supplementIndicatorPayload,
        seedCurrentExamToCohortDb,
        deriveExamLabel,
        upsertCloudExamSnapshot,
        hydrateBundledCohortExams,
        resolveCloudSnapshotKey,
        refreshCompareSelectors,
        getCurrentUserRole,
        isIgnoredExamKey
    } = deps;

    const STUDENT_HISTORY_INDEX_UPLOAD_CHUNK_SIZE = 80;
    const WORKSPACE_BUNDLE_UPLOAD_CHUNK_SIZE = 1;

    // Break a synchronous hydration burst into browser tasks so a large LZ
    // decompress (parsePayload) + snapshot upsert never keeps the main thread
    // busy for the whole cohort pull. Delegates to the shared SystemPerformance
    // helper (scheduler.yield) when available; falls back to MessageChannel /
    // setTimeout in case load order runs this before that runtime is ready.
    function yieldToMain() {
        if (window.SystemPerformance && typeof window.SystemPerformance.yieldToMain === 'function') {
            return window.SystemPerformance.yieldToMain();
        }
        if (typeof MessageChannel === 'function') {
            return new Promise((resolve) => {
                const channel = new MessageChannel();
                channel.port1.onmessage = () => {
                    channel.port1.close();
                    resolve();
                };
                channel.port2.postMessage(0);
            });
        }
        return new Promise((resolve) => window.setTimeout(resolve, 0));
    }

    // Large cohort snapshots can spend hundreds of milliseconds in
    // LZString decompression + JSON.parse. Keep the synchronous path for
    // small payloads and browsers without Worker support, but move large
    // payload parsing off the UI thread when possible.
    let payloadParseWorkerState = null;
    let payloadParseRequestId = 0;

    function getPayloadParseWorkerState() {
        if (payloadParseWorkerState) return payloadParseWorkerState;
        if (typeof window.Worker !== 'function' || typeof window.Blob !== 'function'
            || !window.URL || typeof window.URL.createObjectURL !== 'function') return null;
        try {
            const lzUrl = new URL('./assets/vendor/lz-string/lz-string.min.js', document.baseURI).href;
            const source = `
                importScripts(${JSON.stringify(lzUrl)});
                self.onmessage = function (event) {
                    try {
                        let raw = event.data && event.data.content;
                        if (typeof raw === 'string' && raw.indexOf('LZB64|') === 0) {
                            raw = LZString.decompressFromBase64(raw.slice(6));
                        } else if (typeof raw === 'string' && raw.indexOf('LZ|') === 0) {
                            raw = LZString.decompressFromUTF16(raw.slice(3));
                        }
                        const payload = typeof raw === 'string' ? JSON.parse(raw) : raw;
                        self.postMessage({ id: event.data.id, ok: true, payload });
                    } catch (error) {
                        self.postMessage({ id: event.data.id, ok: false, error: String(error && error.message || error) });
                    }
                };
            `;
            const blobUrl = window.URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
            const worker = new window.Worker(blobUrl);
            const pending = new Map();
            worker.onmessage = (event) => {
                const id = Number(event?.data?.id || 0);
                const task = pending.get(id);
                if (!task) return;
                pending.delete(id);
                if (event.data.ok) task.resolve(event.data.payload);
                else task.reject(new Error(event.data.error || 'PAYLOAD_PARSE_WORKER_FAILED'));
            };
            worker.onerror = (error) => {
                pending.forEach((task) => task.reject(error instanceof Error ? error : new Error('PAYLOAD_PARSE_WORKER_FAILED')));
                pending.clear();
                worker.terminate();
                window.URL.revokeObjectURL(blobUrl);
                payloadParseWorkerState = null;
            };
            payloadParseWorkerState = { worker, pending, blobUrl };
            return payloadParseWorkerState;
        } catch (_) {
            return null;
        }
    }

    async function parsePayloadOffMainThread(content) {
        const raw = typeof content === 'string' ? content : '';
        // Avoid worker startup/message overhead for small snapshots.
        if (raw.length < 100000) return parsePayload(content);
        const state = getPayloadParseWorkerState();
        if (!state) return parsePayload(content);
        const id = ++payloadParseRequestId;
        try {
            const parsed = await new Promise((resolve, reject) => {
                state.pending.set(id, { resolve, reject });
                state.worker.postMessage({ id, content: raw });
            });
            // `parsePayload` also inflates compact rows and rebuilds school
            // links; only decompression/JSON.parse runs in the worker.
            return parsePayload(parsed);
        } catch (_) {
            state.pending.delete(id);
            return parsePayload(content);
        }
    }

    function normalizeWorkspacePayload(payload) {
        if (typeof normalizeCloudWorkspacePayload === 'function') {
            return normalizeCloudWorkspacePayload(payload);
        }
        return payload;
    }

    function getCurrentProjectKey() {
        if (WorkspaceState && typeof WorkspaceState.getCurrentProjectKey === 'function') {
            return String(WorkspaceState.getCurrentProjectKey() || '').trim();
        }
        return String(localStorage.getItem('CURRENT_PROJECT_KEY') || window.CURRENT_PROJECT_KEY || '').trim();
    }

    function getCurrentCohortId() {
        if (WorkspaceState && typeof WorkspaceState.getCurrentCohortId === 'function') {
            return normalizeCohortId(WorkspaceState.getCurrentCohortId());
        }
        return normalizeCohortId(window.CURRENT_COHORT_ID || localStorage.getItem('CURRENT_COHORT_ID'));
    }

    function workspaceKeyMatchesCurrentCohort(key) {
        const keyCohortId = normalizeCohortId(key);
        const currentCohortId = getCurrentCohortId();
        return !keyCohortId || !currentCohortId || keyCohortId === currentCohortId;
    }

    function getExamKeyRecencyScore(key, updatedAt = '') {
        const text = String(key || '');
        const updatedScore = new Date(updatedAt || '').getTime() || 0;
        const dateMatch = text.match(/(20\d{2})[-_/年.](\d{1,2})[-_/月.](\d{1,2})/);
        const dateScore = dateMatch
            ? new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3])).getTime()
            : 0;
        const termScore = text.includes('下学期') ? 200000 : text.includes('上学期') ? 100000 : 0;
        const typeOrder = ['期中', '期末', '一模', '二模', '三模', '四模', '中考'];
        const typeScore = typeOrder.reduce((score, label, index) => (
            text.includes(label) ? Math.max(score, (index + 1) * 1000) : score
        ), 0);
        return Math.max(updatedScore, dateScore) + termScore + typeScore;
    }

    function getExamKeyOrderScore(key) {
        const text = String(key || '');
        const dateMatch = text.match(/(20\d{2})[-_/年.](\d{1,2})[-_/月.](\d{1,2})/);
        const dateScore = dateMatch
            ? new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3])).getTime()
            : 0;
        const termScore = text.includes('下学期') ? 200000 : text.includes('上学期') ? 100000 : 0;
        const typeOrder = ['期中', '期末', '一模', '二模', '三模', '四模', '中考'];
        const typeScore = typeOrder.reduce((score, label, index) => (
            text.includes(label) ? Math.max(score, (index + 1) * 1000) : score
        ), 0);
        return dateScore + termScore + typeScore;
    }

    function compareExamRowsByExamOrder(left, right) {
        left = typeof left === 'object' && left ? left : { key: left, updated_at: '' };
        right = typeof right === 'object' && right ? right : { key: right, updated_at: '' };
        const leftOrder = getExamKeyOrderScore(left.key);
        const rightOrder = getExamKeyOrderScore(right.key);
        if (rightOrder !== leftOrder) return rightOrder - leftOrder;
        const leftRecency = getExamKeyRecencyScore(left.key, left.updated_at);
        const rightRecency = getExamKeyRecencyScore(right.key, right.updated_at);
        if (rightRecency !== leftRecency) return rightRecency - leftRecency;
        const leftUpdated = new Date(left.updated_at || '').getTime() || 0;
        const rightUpdated = new Date(right.updated_at || '').getTime() || 0;
        return rightUpdated - leftUpdated;
    }

    function syncWorkspaceState(patch = {}) {
        if (WorkspaceState && typeof WorkspaceState.syncWorkspaceState === 'function') {
            return WorkspaceState.syncWorkspaceState(patch);
        }
        const next = patch && typeof patch === 'object' ? patch : {};
        if (Object.prototype.hasOwnProperty.call(next, 'currentProjectKey')) {
            const key = String(next.currentProjectKey || '').trim();
            if (key) {
                localStorage.setItem('CURRENT_PROJECT_KEY', key);
                window.CURRENT_PROJECT_KEY = key;
            }
        }
        if (Object.prototype.hasOwnProperty.call(next, 'currentExamId')) {
            const examId = String(next.currentExamId || '').trim();
            if (examId) {
                localStorage.setItem('CURRENT_EXAM_ID', examId);
                window.CURRENT_EXAM_ID = examId;
            }
        }
        return next;
    }

    function isRecoverableCloudRuntimeError(error) {
        const text = `${error?.message || ''} ${error?.details || ''} ${error || ''}`.toLowerCase();
        return text.includes('aborterror')
            || text.includes('signal is aborted')
            || text.includes('request was aborted')
            || text.includes('timeout');
    }

    function logCloudRuntimeIssue(label, error) {
        if (isRecoverableCloudRuntimeError(error)) {
            console.warn(label, error);
            return;
        }
        console.error(label, error);
    }

    function scheduleBackgroundCloudTask(task, delay = 0, timeout = 8000) {
        const run = () => {
            if (document.visibilityState === 'hidden') {
                window.setTimeout(() => scheduleBackgroundCloudTask(task, delay, timeout), 15000);
                return;
            }
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(() => task(), { timeout });
                return;
            }
            task();
        };
        window.setTimeout(run, Math.max(0, Number(delay) || 0));
    }

    // The current exam is already available when this runs. Warm one historical
    // exam shortly after the first paint so comparison modules do not have to
    // queue a second cloud round trip on their first visit.
    const BACKGROUND_COHORT_HISTORY_DELAY_MS = 3000;
    const BACKGROUND_COHORT_HISTORY_IDLE_TIMEOUT_MS = 3000;
    const scheduledBackgroundCohortHistory = new Set();

    function scheduleBackgroundCohortHistory(manager, cohortId) {
        const cid = normalizeCohortId(cohortId);
        if (!cid || !manager || typeof manager.fetchCohortExamsToLocal !== 'function') return;
        if (scheduledBackgroundCohortHistory.has(cid)) return;
        scheduledBackgroundCohortHistory.add(cid);

        const run = () => {
            scheduledBackgroundCohortHistory.delete(cid);
            const scheduler = window.CohortExamHydrationScheduler;
            const options = { background: true, minCount: 2 };
            const task = scheduler && typeof scheduler.schedule === 'function'
                ? scheduler.schedule(cid, options)
                : manager.fetchCohortExamsToLocal(cid, options);
            Promise.resolve(task).catch((syncError) => {
                console.warn('[CloudExams] background history sync failed:', syncError);
            });
        };

        scheduleBackgroundCloudTask(run, BACKGROUND_COHORT_HISTORY_DELAY_MS, BACKGROUND_COHORT_HISTORY_IDLE_TIMEOUT_MS);
    }

    async function selectSystemData(options = {}) {
        if (window.CloudDataService && typeof window.CloudDataService.selectSystemData === 'function') {
            return window.CloudDataService.selectSystemData(options);
        }
        if (window.CloudApi && typeof window.CloudApi.selectSystemData === 'function') {
            return window.CloudApi.selectSystemData(options);
        }
        if (typeof window.selectSystemDataRecords === 'function') {
            return window.selectSystemDataRecords(options);
        }
        if (!window.sbClient || typeof window.sbClient.from !== 'function') {
            return { data: options.maybeSingle ? null : [], error: new Error('CLOUD_CLIENT_MISSING') };
        }
        let query = window.sbClient.from(CLOUD_TABLE).select(options.select || '*');
        if (options.keyEq) query = query.eq('key', options.keyEq);
        if (options.keyLike) query = query.like('key', options.keyLike);
        if (Array.isArray(options.keyIn) && options.keyIn.length) query = query.in('key', options.keyIn);
        if (options.kind) query = query.eq('kind', options.kind);
        if (options.keyPrefix) query = query.eq('key_prefix', options.keyPrefix);
        if (options.cohortId) query = query.eq('cohort_id', options.cohortId);
        if (options.projectKey) query = query.eq('project_key', options.projectKey);
        if (options.order) query = query.order(options.order, { ascending: options.ascending !== false });
        if (Number.isFinite(Number(options.limit)) && Number(options.limit) > 0) query = query.limit(Number(options.limit));
        if (Number.isFinite(Number(options.offset)) && Number(options.offset) > 0 && typeof query.range === 'function' && Number.isFinite(Number(options.limit)) && Number(options.limit) > 0) {
            const offset = Math.floor(Number(options.offset));
            const limit = Math.floor(Number(options.limit));
            query = query.range(offset, offset + limit - 1);
        }
        if (options.maybeSingle && typeof query.maybeSingle === 'function') query = query.maybeSingle();
        return query;
    }

    function getCohortExamMetaMemoryCache(manager) {
        if (!manager || typeof manager !== 'object') return null;
        manager._cohortExamMetaCache = manager._cohortExamMetaCache && typeof manager._cohortExamMetaCache === 'object'
            ? manager._cohortExamMetaCache
            : {};
        return manager._cohortExamMetaCache;
    }

    function clearCohortExamMetaMemoryCache(manager, cohortId = '') {
        const cache = getCohortExamMetaMemoryCache(manager);
        if (!cache) return;
        const cid = normalizeCohortId(cohortId);
        if (!cid) {
            Object.keys(cache).forEach((key) => delete cache[key]);
            return;
        }
        Object.keys(cache).forEach((key) => {
            if (String(key || '').startsWith(`${cid}:`)) delete cache[key];
        });
    }

    function readCachedCohortExamMetaRows(manager, cid, mode) {
        const cache = getCohortExamMetaMemoryCache(manager);
        if (!cache) return null;
        const key = `${cid}:${mode || 'all'}`;
        const entry = cache[key];
        if (!entry || Date.now() - Number(entry.at || 0) > COHORT_EXAM_META_CACHE_MS) return null;
        return Array.isArray(entry.rows) ? entry.rows.slice() : null;
    }

    function writeCachedCohortExamMetaRows(manager, cid, mode, rows) {
        const cache = getCohortExamMetaMemoryCache(manager);
        if (!cache) return rows;
        cache[`${cid}:${mode || 'all'}`] = {
            at: Date.now(),
            rows: Array.isArray(rows) ? rows.slice() : []
        };
        return rows;
    }

    async function fetchCohortExamMetaRows(manager, cid, options = {}) {
        const mode = options.latestOnly ? 'latest' : 'all';
        const cached = !options.force ? readCachedCohortExamMetaRows(manager, cid, mode) : null;
        if (cached) return cached;

        const startedAt = nowMs();
        const rows = [];
        const latestLimit = Math.max(COHORT_EXAM_LATEST_META_LIMIT, Number(options.minCount || 0) + 4);
        const firstLimit = options.latestOnly ? latestLimit : COHORT_EXAM_META_PAGE_SIZE;
        let offset = 0;

        while (true) {
            const limit = offset === 0 ? firstLimit : COHORT_EXAM_META_PAGE_SIZE;
            const { data, error } = await selectSystemData({
                select: 'key,updated_at',
                kind: 'exam',
                cohortId: cid,
                order: 'updated_at',
                ascending: false,
                limit,
                offset
            });
            if (error) throw error;
            const pageRows = (Array.isArray(data) ? data : []).filter((row) => {
                if (isIgnoredExamKey(row?.key)) return false;
                return extractCohortIdFromKey(row?.key) === cid;
            });
            rows.push(...pageRows);
            if (options.latestOnly || !Array.isArray(data) || data.length < limit) break;
            offset += limit;
            if (offset >= 1000) break;
        }

        rememberWorkspacePerf('CloudWorkspace.fetchCohortExamMetaRows', startedAt, {
            cache: options.force ? 'force' : 'miss',
            rows: rows.length,
            mode,
            limit: firstLimit,
            pages: Math.max(1, Math.ceil((offset + firstLimit) / COHORT_EXAM_META_PAGE_SIZE))
        });
        writeCachedCohortExamMetaRows(manager, cid, mode, rows);
        // When `latest` already returned fewer rows than the page limit, we have
        // the complete exam list for this cohort — seed `all` too so follow-up
        // full-sync calls skip a redundant network round-trip.
        if (mode === 'latest' && rows.length < firstLimit) {
            writeCachedCohortExamMetaRows(manager, cid, 'all', rows);
        }
        return rows;
    }

    async function fetchVersionedExamContentRows(keysToFetch, candidateRows, options = {}) {
        const keys = Array.isArray(keysToFetch) ? keysToFetch.map(key => String(key || '').trim()).filter(Boolean) : [];
        if (!keys.length) return [];
        const candidateByKey = new Map((Array.isArray(candidateRows) ? candidateRows : []).map(row => [String(row?.key || '').trim(), row]));
        const preferVersionedCache = options.latestOnly === true || Math.max(0, Number(options.maxFetch || 0)) > 0 || keys.length <= 3;
        if (!preferVersionedCache) {
            const rows = [];
            const chunkSize = 10;
            const chunkPromises = [];
            for (let i = 0; i < keys.length; i += chunkSize) {
                const chunk = keys.slice(i, i + chunkSize);
                chunkPromises.push(selectSystemData({ select: 'key,content,updated_at', keyIn: chunk }));
            }
            const chunkResults = await Promise.all(chunkPromises);
            for (const { data: chunkRows, error: chunkErr } of chunkResults) {
                if (chunkErr) throw chunkErr;
                rows.push(...(chunkRows || []));
            }
            return rows;
        }
        const exactResults = await Promise.all(keys.map((key) => {
            const candidate = candidateByKey.get(key) || {};
            return selectSystemData({
                select: 'key,content,updated_at',
                keyEq: key,
                maybeSingle: true,
                ...(candidate.updated_at ? { cacheVersion: candidate.updated_at } : {})
            });
        }));
        const rows = [];
        for (const { data, error } of exactResults) {
            if (error) throw error;
            if (Array.isArray(data)) rows.push(...data);
            else if (data) rows.push(data);
        }
        return rows;
    }

    function pickLatestCachedCohortExamId(db, cid, candidateKeys = []) {
        const exams = db && typeof db === 'object' && db.exams && typeof db.exams === 'object' ? db.exams : {};
        const candidateSet = new Set((Array.isArray(candidateKeys) ? candidateKeys : []).map(key => String(key || '').trim()).filter(Boolean));
        return Object.entries(exams)
            .filter(([examId, exam]) => {
                const exactExamId = String(examId || '').trim();
                if (!exactExamId) return false;
                if (candidateSet.size && !candidateSet.has(exactExamId)) return false;
                if (cid && extractCohortIdFromKey(exactExamId) !== cid) return false;
                const rows = Array.isArray(exam?.data) ? exam.data : [];
                return rows.length > 0;
            })
            .sort((left, right) => compareExamRowsByExamOrder(left[0], right[0]))[0]?.[0] || '';
    }

    function promoteCachedCohortExamIfMissing(db, cid, candidateKeys = []) {
        const activeExamId = String(
            (typeof getCurrentExamId === 'function' ? getCurrentExamId() : '')
            || db?.currentExamId
            || ''
        ).trim();
        if (activeExamId) return activeExamId;
        const currentExamId = pickLatestCachedCohortExamId(db, cid, candidateKeys);
        if (!currentExamId) return '';
        if (typeof window.persistWorkspaceExamIdentity === 'function') {
            return window.persistWorkspaceExamIdentity(currentExamId, db, { cohortId: cid });
        }
        db.currentExamId = currentExamId;
        syncWorkspaceState({ cohortDb: db, currentExamId });
        return currentExamId;
    }

    async function upsertSystemDataRecord(row) {
        if (window.CloudDataService && typeof window.CloudDataService.upsertSystemDataRecord === 'function') {
            return window.CloudDataService.upsertSystemDataRecord(row);
        }
        if (window.CloudApi && typeof window.CloudApi.upsertSystemData === 'function') {
            return window.CloudApi.upsertSystemData(row);
        }
        if (typeof window.upsertSystemDataRecord === 'function') {
            return window.upsertSystemDataRecord(row);
        }
        if (!window.sbClient || typeof window.sbClient.from !== 'function') {
            return { data: null, error: new Error('CLOUD_CLIENT_MISSING') };
        }
        return window.sbClient.from(CLOUD_TABLE).upsert(row, { onConflict: 'key' });
    }

    async function upsertSystemDataRecordChunks(rows, context = '') {
        const list = Array.isArray(rows) ? rows.filter(Boolean) : (rows ? [rows] : []);
        if (!list.length) return 0;
        let uploaded = 0;
        for (let i = 0; i < list.length; i += WORKSPACE_BUNDLE_UPLOAD_CHUNK_SIZE) {
            const chunk = list.slice(i, i + WORKSPACE_BUNDLE_UPLOAD_CHUNK_SIZE);
            const { error } = await upsertSystemDataRecord(chunk);
            if (error) {
                const message = error?.message || String(error);
                const detail = context
                    ? `${context} ${uploaded + 1}-${uploaded + chunk.length}/${list.length}: ${message}`
                    : message;
                const wrapped = new Error(detail);
                wrapped.cause = error;
                throw wrapped;
            }
            uploaded += chunk.length;
        }
        return uploaded;
    }

    const WORKSPACE_SYNC_META_PREFIX = 'CLOUD_WORKSPACE_META_V2::';
    const WORKSPACE_SYNC_QUEUE_KEY = 'CLOUD_WORKSPACE_SYNC_QUEUE_V2';
    const CACHE_MACHINE_ID_KEY = 'SCHOOL_SYSTEM_CACHE_MACHINE_ID_V1';
    const CACHE_READY_KEY = 'SCHOOL_SYSTEM_LOCAL_CACHE_READY_V1';
    const COHORT_EXAM_META_CACHE_MS = 2 * 60 * 1000;
    const COHORT_EXAM_META_PAGE_SIZE = 120;
    const COHORT_EXAM_LATEST_META_LIMIT = 24;
    const workspaceSyncInlinePayloads = new Map();

    function nowMs() {
        return window.performance && typeof window.performance.now === 'function'
            ? window.performance.now()
            : Date.now();
    }

    function shouldLogPerf(durationMs) {
        if (durationMs >= 250) return true;
        try {
            return window.localStorage && window.localStorage.getItem('SCHOOL_SYSTEM_PERF') === 'true';
        } catch (_) {
            return false;
        }
    }

    function rememberWorkspacePerf(name, startedAt, detail = {}) {
        const durationMs = Math.round((nowMs() - startedAt) * 10) / 10;
        const entry = {
            name,
            durationMs,
            at: new Date().toISOString(),
            ...detail
        };
        if (Array.isArray(window.__SCHOOL_PERF_TIMINGS__)) {
            window.__SCHOOL_PERF_TIMINGS__.push(entry);
            while (window.__SCHOOL_PERF_TIMINGS__.length > 120) window.__SCHOOL_PERF_TIMINGS__.shift();
        } else {
            window.__SCHOOL_PERF_TIMINGS__ = [entry];
        }
        if (shouldLogPerf(durationMs)) {
            console.info('[school-perf]', entry);
        }
        return entry;
    }
    const STUDENT_HISTORY_INDEX_PREFIX = 'STUDENT_HISTORY_V1';
    const storedJsonCache = new Map();

    if (!window.__CLOUD_WORKSPACE_STORAGE_CACHE_BOUND__) {
        window.__CLOUD_WORKSPACE_STORAGE_CACHE_BOUND__ = true;
        window.addEventListener('storage', (event) => {
            const key = String(event?.key || '');
            if (key === WORKSPACE_SYNC_QUEUE_KEY || key.startsWith(`${WORKSPACE_SYNC_QUEUE_KEY}::`) || key.startsWith(WORKSPACE_SYNC_META_PREFIX)) {
                storedJsonCache.delete(key);
            }
        });
    }

    function hashText(text) {
        const raw = String(text || '');
        let hash = 2166136261;
        for (let i = 0; i < raw.length; i++) {
            hash ^= raw.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return `ws_${(hash >>> 0).toString(16)}`;
    }

    function normalizeStudentHistoryText(value) {
        return String(value || '').trim().replace(/\s+/g, '');
    }

    function normalizeStudentHistoryClass(value) {
        return String(value || '').trim().replace(/[班级\(\)\.\-gradeclass]/gi, '').replace(/\s+/g, '');
    }

    function getStudentHistoryIdentity(row = {}) {
        const school = normalizeStudentHistoryText(row.school);
        const className = normalizeStudentHistoryClass(row.class);
        const id = normalizeStudentHistoryText(row.id || row.examNo || row.uuid);
        const name = normalizeStudentHistoryText(row.name);
        return [school, className, id, name].join('|');
    }

    function getStudentHistoryIndexKey(cohortId, examId, row) {
        const cohort = normalizeCohortId(cohortId || examId);
        const exactExamId = String(examId || '').trim();
        const identity = getStudentHistoryIdentity(row);
        if (!cohort || !exactExamId || !identity.replace(/\|/g, '')) return '';
        return [
            STUDENT_HISTORY_INDEX_PREFIX,
            cohort,
            hashText(identity),
            hashText(exactExamId)
        ].join('_');
    }

    function clonePayloadFragment(value) {
        if (value == null) return value;
        return JSON.parse(JSON.stringify(value));
    }

    const WORKSPACE_SPLIT_VERSION = 'workspace-split-v1';
    const WORKSPACE_META_ONLY_FIELDS = new Set([
        'RAW_DATA',
        'SCHOOLS',
        'PREV_DATA',
        'PROGRESS_CACHE',
        'PROGRESS_CACHE_FULL',
        'LAST_VA_DATA',
        'CURRENT_REPORT_STUDENT',
        'CURRENT_CONTEXT_STUDENTS',
        'TEACHER_STATS'
    ]);

    function isSplitWorkspacePayload(payload) {
        return payload && typeof payload === 'object'
            && payload.__CLOUD_WORKSPACE_SPLIT_VERSION === WORKSPACE_SPLIT_VERSION;
    }

    function getCurrentExamIdFromPayload(payload) {
        return String(payload?.CURRENT_EXAM_ID || payload?.COHORT_DB?.currentExamId || '').trim();
    }

    function getPayloadRawRowCount(payload) {
        const rows = payload?.RAW_DATA;
        if (Array.isArray(rows)) return rows.length;
        if (rows && Array.isArray(rows.rows)) return rows.rows.length;
        return 0;
    }

    function getBundleCohortId(bundle) {
        return normalizeCohortId(
            bundle?.metaPayload?.CURRENT_COHORT_ID
            || bundle?.metaPayload?.COHORT_DB?.cohortId
            || bundle?.workspaceKey
        );
    }

    function getBundleCurrentExamRow(bundle, currentExamId) {
        const exactExamId = String(currentExamId || '').trim();
        return (bundle?.examRows || []).find(row => String(row?.key || '').trim() === exactExamId) || null;
    }

    function getPayloadCurrentExamSummary(payload, fallbackKey = '') {
        const currentExamId = getCurrentExamIdFromPayload(payload) || String(fallbackKey || '').trim();
        return {
            currentExamId,
            rowCount: getPayloadRawRowCount(payload),
            recencyScore: getExamKeyOrderScore(currentExamId)
        };
    }

    function compactExamMetadata(examId, examPayload = {}) {
        const next = {};
        Object.entries(examPayload && typeof examPayload === 'object' ? examPayload : {}).forEach(([field, value]) => {
            if (field === 'data' || field === 'schools' || field === 'teacherMap') return;
            next[field] = clonePayloadFragment(value);
        });
        next.examId = String(next.examId || examId || '').trim();
        const rowCount = Array.isArray(examPayload?.data)
            ? examPayload.data.length
            : (examPayload?.data && Array.isArray(examPayload.data.rows)
                ? examPayload.data.rows.length
                : Number(examPayload?.rowCount || 0));
        if (rowCount) next.rowCount = rowCount;
        return next;
    }

    function buildCurrentExamEntry(payload, examId) {
        const rows = Array.isArray(payload?.RAW_DATA) ? payload.RAW_DATA : [];
        if (!examId || !rows.length) return null;
        const existing = payload?.COHORT_DB?.exams?.[examId] || {};
        return {
            ...clonePayloadFragment(existing),
            examId,
            examLabel: existing.examLabel || deriveExamLabel(examId),
            meta: clonePayloadFragment(existing.meta || payload?.ARCHIVE_META || payload?.CONFIG || {}),
            data: clonePayloadFragment(rows),
            schools: clonePayloadFragment(existing.schools || payload?.SCHOOLS || {}),
            teacherMap: clonePayloadFragment(existing.teacherMap || payload?.TEACHER_MAP || {}),
            subjects: clonePayloadFragment(existing.subjects || payload?.SUBJECTS || []),
            thresholds: clonePayloadFragment(existing.thresholds || payload?.THRESHOLDS || {}),
            config: clonePayloadFragment(existing.config || payload?.CONFIG || {}),
            fingerprint: String(existing.fingerprint || payload?.FINGERPRINT || '').trim(),
            updatedAt: existing.updatedAt || ''
        };
    }

    function compactExamShardRows(rows) {
        return (Array.isArray(rows) ? rows : []).map((row) => ({
            name: row?.name || '',
            id: row?.id || '',
            school: row?.school || '',
            class: row?.class || '',
            examRoom: row?.examRoom || '',
            scores: clonePayloadFragment(row?.scores || {}),
            total: Number(row?.total || 0),
            // 正式中考录取总分（含体育）独立于五科 total；必须随考试分片往返，
            // 否则跨设备恢复后会错误显示“缺体育/中考总分”。
            zhongkaoTotal: row?.zhongkaoTotal !== null && row?.zhongkaoTotal !== undefined && String(row.zhongkaoTotal).trim() !== '' && Number.isFinite(Number(row.zhongkaoTotal))
                ? Number(row.zhongkaoTotal)
                : null,
            hasValidScore: row?.hasValidScore !== false,
            blankScoreSubjects: clonePayloadFragment(row?.blankScoreSubjects || [])
        }));
    }

    // Parse the { year, grade } identity out of a teacher term id, e.g.
    // "2025-2026_下学期_9年级" -> { year: '2025-2026', grade: '9年级' }.
    // Used only by the save-side teaching-history bundler to keep same-cohort
    // same-grade entries and drop unrelated ones.
    function extractBundleTermYearGrade(termId) {
        const text = String(termId || '').trim();
        if (!text) return { year: '', grade: '' };
        let year = '';
        let grade = '';
        text.split('_').filter(Boolean).forEach((part) => {
            if (/^\d{4}-\d{4}$/.test(part)) year = part;
            else if (/\d+年级/.test(part)) grade = part;
        });
        return { year, grade };
    }

    // Resolve the CURRENT exam's teacher term id from the payload, preferring the
    // explicit CURRENT_TEACHER_TERM_ID and falling back to ARCHIVE_META. Never
    // returns a compatible/old-semester term — this is the term the loaded 任课表
    // is bundled UNDER, so restore resolves it by exact match for the current exam.
    function deriveBundleCurrentTeacherTermId(payload) {
        const explicit = String(payload?.CURRENT_TEACHER_TERM_ID || '').trim();
        if (explicit) return explicit;
        const meta = payload?.ARCHIVE_META && typeof payload.ARCHIVE_META === 'object' ? payload.ARCHIVE_META : {};
        const year = String(meta.year || '').trim();
        const term = String(meta.term || '').trim();
        const grade = String(meta.grade || '').trim();
        if (!year || !term) return '';
        return grade ? `${year}_${term}_${grade}年级` : `${year}_${term}`;
    }

    // Save-side teaching-history bundler (narrow scope).
    // 1. Keep ONLY same-cohort(year) + same-grade teaching-history entries; drop
    //    other cohorts / other grades so the workspace meta is not bloated and no
    //    unrelated 任课表 leaks in.
    // 2. When a teacher map is loaded at save time, persist it under the CURRENT
    //    teacher term so a later restore resolves it by exact match — avoiding the
    //    live TEACHERS_* multi-round-trip. The content may have originated from a
    //    compatible cross-semester 任课表, but it is stored under the current exam
    //    term; restore keeps the current term and never writes an older semester
    //    back to CURRENT_TEACHER_TERM_ID / CURRENT_TERM_ID.
    function bundleCompatibleTeachingHistory(payload, cohortDb) {
        const teacherMap = payload?.TEACHER_MAP && typeof payload.TEACHER_MAP === 'object' ? payload.TEACHER_MAP : {};
        const teacherSchoolMap = payload?.TEACHER_SCHOOL_MAP && typeof payload.TEACHER_SCHOOL_MAP === 'object' ? payload.TEACHER_SCHOOL_MAP : {};
        const currentTermId = deriveBundleCurrentTeacherTermId(payload);
        const targetYG = extractBundleTermYearGrade(currentTermId);
        const sourceHistory = cohortDb && cohortDb.teachingHistory && typeof cohortDb.teachingHistory === 'object'
            ? cohortDb.teachingHistory
            : {};
        const nextHistory = {};

        Object.keys(sourceHistory).forEach((key) => {
            const entry = sourceHistory[key];
            if (!entry || typeof entry !== 'object') return;
            const yg = extractBundleTermYearGrade(key);
            const yearOk = !targetYG.year || !yg.year || yg.year === targetYG.year;
            const gradeOk = !targetYG.grade || !yg.grade || yg.grade === targetYG.grade;
            if (!yearOk || !gradeOk) return;
            nextHistory[key] = clonePayloadFragment(entry);
        });

        if (currentTermId && Object.keys(teacherMap).length > 0) {
            const existing = nextHistory[currentTermId];
            const existingMap = existing?.map && typeof existing.map === 'object' ? existing.map : null;
            if (!existingMap || Object.keys(existingMap).length === 0) {
                nextHistory[currentTermId] = {
                    map: clonePayloadFragment(teacherMap),
                    schoolMap: clonePayloadFragment(teacherSchoolMap),
                    savedAt: Date.now(),
                    source: 'workspace-bundle'
                };
            }
        }

        return nextHistory;
    }

    function readGrade9SupportTemplate(cohortId, type) {
        const exactCohortId = String(cohortId || '').trim();
        if (!exactCohortId || !window.localStorage) return null;
        try {
            const raw = window.localStorage.getItem(`GRADE9_${type}_${exactCohortId}`);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : null;
        } catch (_) {
            return null;
        }
    }

    function protectGrade9SupportBeforeUpload(payload, workspaceKey) {
        const source = clonePayloadFragment(payload || {});
        if (!isGrade9WorkspacePayload(source)) return source;
        const cohortId = String(source.CURRENT_COHORT_ID || extractCohortIdFromKey(workspaceKey) || '').trim();
        if (!cohortId) return source;

        if (!hasWorkspaceTargetConfig(source)) {
            const savedTargets = readGrade9SupportTemplate(cohortId, 'TARGETS');
            if (savedTargets && Object.keys(savedTargets).length > 0) source.TARGETS = clonePayloadFragment(savedTargets);
        }

        const savedIndicator = readGrade9SupportTemplate(cohortId, 'INDICATOR');
        if (savedIndicator) {
            const current = source.INDICATOR_PARAMS && typeof source.INDICATOR_PARAMS === 'object'
                ? source.INDICATOR_PARAMS
                : {};
            const merged = { ...current };
            ['ind1', 'ind2', 'highSchoolLine'].forEach((field) => {
                if (!String(merged[field] || '').trim() && String(savedIndicator[field] || '').trim()) {
                    merged[field] = savedIndicator[field];
                }
            });
            source.INDICATOR_PARAMS = merged;
        }
        return source;
    }

    function buildWorkspaceMetaPayload(payload, workspaceKey) {
        const source = protectGrade9SupportBeforeUpload(payload, workspaceKey);
        Object.keys(source).forEach((field) => {
            if (WORKSPACE_META_ONLY_FIELDS.has(field)) delete source[field];
        });

        const currentExamId = getCurrentExamIdFromPayload(payload);
        const cohortDb = source.COHORT_DB && typeof source.COHORT_DB === 'object' ? source.COHORT_DB : {};
        const sourceExams = payload?.COHORT_DB?.exams && typeof payload.COHORT_DB.exams === 'object'
            ? payload.COHORT_DB.exams
            : {};
        const exams = {};
        Object.entries(sourceExams).forEach(([examId, examPayload]) => {
            const exactExamId = String(examId || '').trim();
            if (!exactExamId || isIgnoredExamKey(exactExamId)) return;
            exams[exactExamId] = compactExamMetadata(exactExamId, examPayload);
        });

        const currentEntry = buildCurrentExamEntry(payload, currentExamId);
        if (currentEntry) exams[currentExamId] = compactExamMetadata(currentExamId, currentEntry);

        source.COHORT_DB = {
            ...cohortDb,
            exams,
            teachingHistory: bundleCompatibleTeachingHistory(payload, cohortDb),
            currentExamId: currentExamId || cohortDb.currentExamId || ''
        };
        source.CURRENT_PROJECT_KEY = String(source.CURRENT_PROJECT_KEY || workspaceKey || '').trim();
        source.CURRENT_EXAM_ID = currentExamId || source.COHORT_DB.currentExamId || '';
        source.__CLOUD_WORKSPACE_SPLIT_VERSION = WORKSPACE_SPLIT_VERSION;
        source.__CURRENT_EXAM_KEY = source.CURRENT_EXAM_ID;
        source.__EXAM_KEYS = Object.keys(exams);
        source.__META_UPDATED_AT = new Date().toISOString();
        return source;
    }

    function compactSchoolMetricsForShard(schoolMap) {
        if (!schoolMap || typeof schoolMap !== 'object') return {};
        const compact = {};
        Object.entries(schoolMap).forEach(([schoolName, schoolValue]) => {
            if (!schoolValue || typeof schoolValue !== 'object') return;
            const nextSchool = {};
            Object.keys(schoolValue).forEach((field) => {
                if (field === 'students') return;
                nextSchool[field] = clonePayloadFragment(schoolValue[field]);
            });
            if (!nextSchool.name) nextSchool.name = String(schoolName || '').trim();
            compact[String(schoolName || '').trim()] = nextSchool;
        });
        return compact;
    }

    function buildExamShardPayload(payload, examId, examPayload) {
        const exactExamId = String(examId || '').trim();
        if (!exactExamId || isIgnoredExamKey(exactExamId)) return null;
        const exam = examPayload && typeof examPayload === 'object' ? examPayload : {};
        const rows = Array.isArray(exam.data) && exam.data.length
            ? exam.data
            : (exactExamId === getCurrentExamIdFromPayload(payload) && Array.isArray(payload?.RAW_DATA) ? payload.RAW_DATA : []);
        if (!rows.length) return null;

        const compactRows = compactExamShardRows(rows);
        const processedSchools = compactSchoolMetricsForShard(
            exam.schools && Object.keys(exam.schools).length ? exam.schools : payload?.SCHOOLS
        );
        const shard = {
            CURRENT_PROJECT_KEY: payload?.CURRENT_PROJECT_KEY || '',
            CURRENT_COHORT_ID: payload?.CURRENT_COHORT_ID || '',
            CURRENT_COHORT_META: clonePayloadFragment(payload?.CURRENT_COHORT_META || null),
            CURRENT_EXAM_ID: exactExamId,
            CURRENT_TERM_ID: payload?.CURRENT_TERM_ID || '',
            CURRENT_TEACHER_TERM_ID: payload?.CURRENT_TEACHER_TERM_ID || '',
            ARCHIVE_META: clonePayloadFragment(exam.meta || payload?.ARCHIVE_META || payload?.CONFIG || {}),
            ARCHIVE_LOCKED: payload?.ARCHIVE_LOCKED || '',
            ARCHIVE_LOCKED_KEY: payload?.ARCHIVE_LOCKED_KEY || '',
            RAW_DATA: compactRows,
            SCHOOLS: processedSchools,
            SUBJECTS: clonePayloadFragment(exam.subjects || payload?.SUBJECTS || []),
            THRESHOLDS: clonePayloadFragment(exam.thresholds || payload?.THRESHOLDS || {}),
            TEACHER_MAP: {},
            TEACHER_SCHOOL_MAP: {},
            CONFIG: clonePayloadFragment(exam.config || payload?.CONFIG || {}),
            MY_SCHOOL: payload?.MY_SCHOOL || '',
            TARGETS: {},
            INDICATOR_PARAMS: clonePayloadFragment(payload?.INDICATOR_PARAMS || {}),
            SCHOOL_ALIAS_SETTINGS: clonePayloadFragment(payload?.SCHOOL_ALIAS_SETTINGS || []),
            FINGERPRINT: String(exam.fingerprint || payload?.FINGERPRINT || '').trim(),
            timestamp: Number(exam.createdAt || payload?.timestamp || Date.now()),
            COHORT_DB: {
                cohortId: payload?.COHORT_DB?.cohortId || payload?.CURRENT_COHORT_ID || '',
                cohortMeta: clonePayloadFragment(payload?.COHORT_DB?.cohortMeta || payload?.CURRENT_COHORT_META || null),
                students: {},
                teachingHistory: {},
                exams: {},
                currentExamId: exactExamId,
                resetPoints: clonePayloadFragment(payload?.COHORT_DB?.resetPoints || [])
            }
        };
        const compactExam = compactExamMetadata(exactExamId, {
            ...exam,
            examId: exactExamId,
            examLabel: exam.examLabel || deriveExamLabel(exactExamId),
            data: compactRows,
            subjects: exam.subjects || payload?.SUBJECTS || [],
            thresholds: exam.thresholds || payload?.THRESHOLDS || {},
            config: exam.config || payload?.CONFIG || {},
            fingerprint: String(exam.fingerprint || payload?.FINGERPRINT || '').trim()
        });
        compactExam.schools = clonePayloadFragment(processedSchools);
        shard.COHORT_DB.exams = { [exactExamId]: compactExam };
        return shard;
    }

    function buildRankFallbackBySubject(rows, subject) {
        const subjectKey = String(subject || 'total');
        const readValue = (row) => {
            if (subjectKey === 'total') return Number(row?.total);
            const value = row?.scores && Object.prototype.hasOwnProperty.call(row.scores, subjectKey)
                ? Number(row.scores[subjectKey])
                : NaN;
            return value;
        };
        const scoreCounts = new Map();
        (Array.isArray(rows) ? rows : []).forEach((row) => {
            const value = readValue(row);
            if (!Number.isFinite(value)) return;
            scoreCounts.set(value, (scoreCounts.get(value) || 0) + 1);
        });
        const rankByScore = new Map();
        let seen = 0;
        Array.from(scoreCounts.keys()).sort((a, b) => b - a).forEach((value) => {
            rankByScore.set(value, seen + 1);
            seen += scoreCounts.get(value) || 0;
        });
        return { readValue, rankByScore };
    }

    function buildStudentHistoryIndexRowsForExam(payload, examId, shard, syncedAt) {
        const examPayload = shard && typeof shard === 'object' ? shard : {};
        const rows = Array.isArray(examPayload.RAW_DATA) ? examPayload.RAW_DATA : [];
        const exactExamId = String(examId || examPayload.CURRENT_EXAM_ID || '').trim();
        if (!exactExamId || !rows.length) return [];

        const cohortId = normalizeCohortId(examPayload.CURRENT_COHORT_ID || payload?.CURRENT_COHORT_ID || exactExamId);
        const subjects = Array.isArray(examPayload.SUBJECTS) && examPayload.SUBJECTS.length
            ? examPayload.SUBJECTS.map(subject => String(subject || '').trim()).filter(Boolean)
            : Array.from(new Set(rows.flatMap(row => Object.keys(row?.scores || {}))));
        const fallbackCache = new Map();
        const getCountyFallback = (row, subject = 'total') => {
            const subjectKey = String(subject || 'total');
            if (!fallbackCache.has(subjectKey)) {
                fallbackCache.set(subjectKey, buildRankFallbackBySubject(rows, subjectKey));
            }
            const context = fallbackCache.get(subjectKey);
            const value = context.readValue(row);
            return Number.isFinite(value) ? context.rankByScore.get(value) : undefined;
        };
        const examLabel = examPayload.ARCHIVE_META?.examName
            || examPayload.ARCHIVE_META?.name
            || examPayload.COHORT_DB?.exams?.[exactExamId]?.examLabel
            || deriveExamLabel(exactExamId)
            || exactExamId;
        const fingerprint = String(examPayload.FINGERPRINT || examPayload.COHORT_DB?.exams?.[exactExamId]?.fingerprint || '').trim();
        const updatedAt = syncedAt || new Date().toISOString();

        return rows.map((row) => {
            if (!row || typeof row !== 'object' || !String(row.name || '').trim()) return null;
            const key = getStudentHistoryIndexKey(cohortId, exactExamId, row);
            if (!key) return null;

            const subjectRanks = { ...(row.ranks || {}) };
            subjects.forEach((subject) => {
                const ranks = { ...(subjectRanks[subject] || {}) };
                if (ranks.county === undefined || ranks.county === null || ranks.county === '') {
                    const fallback = getCountyFallback(row, subject);
                    if (fallback !== undefined) ranks.county = fallback;
                }
                if (Object.keys(ranks).length) subjectRanks[subject] = ranks;
            });
            const totalRanks = { ...((subjectRanks && subjectRanks.total) || {}) };
            if (totalRanks.county === undefined || totalRanks.county === null || totalRanks.county === '') {
                const fallback = getCountyFallback(row, 'total');
                if (fallback !== undefined) totalRanks.county = fallback;
            }
            if (Object.keys(totalRanks).length) subjectRanks.total = totalRanks;

            return {
                key,
                content: packPayload({
                    __STUDENT_HISTORY_INDEX_VERSION: 1,
                    cohortId,
                    examId: exactExamId,
                    identity: getStudentHistoryIdentity(row),
                    student: {
                        school: row.school || '',
                        class: row.class || '',
                        id: row.id || row.examNo || row.uuid || '',
                        name: row.name || ''
                    },
                    entry: {
                        examId: exactExamId,
                        examFullKey: exactExamId,
                        examLabel,
                        fingerprint: fingerprint || [exactExamId, updatedAt, rows.length].join(':'),
                        total: row.total,
                        rankClass: subjectRanks.total?.class ?? row.classRank,
                        rankSchool: subjectRanks.total?.school ?? row.schoolRank,
                        rankTown: subjectRanks.total?.township ?? row.townRank,
                        rankCounty: subjectRanks.total?.county ?? row.rankCounty ?? row.countyRank,
                        subjectRanks,
                        scores: clonePayloadFragment(row.scores || {}),
                        updatedAt
                    }
                }),
                updated_at: updatedAt
            };
        }).filter(Boolean);
    }

    function buildStudentHistoryIndexRowsForBundle(payload, examRows, syncedAt) {
        const rows = [];
        (Array.isArray(examRows) ? examRows : []).forEach((examRow) => {
            if (!examRow?.shard) return;
            rows.push(...buildStudentHistoryIndexRowsForExam(payload, examRow.key, examRow.shard, syncedAt));
        });
        return rows;
    }

    function rememberStudentHistoryIndexUploadWarning(error, detail = {}) {
        const message = error?.message || String(error || 'STUDENT_HISTORY_INDEX_UPLOAD_FAILED');
        const warning = {
            context: String(detail.context || '').trim(),
            uploaded: Number(detail.uploaded || 0),
            total: Number(detail.total || 0),
            message,
            at: new Date().toISOString()
        };
        window.__STUDENT_HISTORY_INDEX_SYNC_WARNING__ = warning;
        console.warn('[CloudSync] student history index backfill skipped:', warning, error);
    }

    async function uploadStudentHistoryIndexRows(historyIndexRows, context = '') {
        const rows = Array.isArray(historyIndexRows) ? historyIndexRows.filter(Boolean) : [];
        if (!rows.length) return 0;
        let uploaded = 0;
        for (let i = 0; i < rows.length; i += STUDENT_HISTORY_INDEX_UPLOAD_CHUNK_SIZE) {
            const chunk = rows.slice(i, i + STUDENT_HISTORY_INDEX_UPLOAD_CHUNK_SIZE);
            const { error: indexError } = await upsertSystemDataRecord(chunk);
            if (indexError) {
                rememberStudentHistoryIndexUploadWarning(indexError, {
                    context,
                    uploaded,
                    total: rows.length
                });
                return uploaded;
            }
            uploaded += chunk.length;
        }
        if (window.__STUDENT_HISTORY_INDEX_SYNC_WARNING__?.context === context) {
            window.__STUDENT_HISTORY_INDEX_SYNC_WARNING__ = null;
        }
        return uploaded;
    }

    function scheduleStudentHistoryIndexUpload(historyIndexRows, context = '') {
        const rows = Array.isArray(historyIndexRows) ? historyIndexRows.filter(Boolean) : [];
        if (!rows.length) return;
        const run = async () => {
            try {
                await uploadStudentHistoryIndexRows(rows, context);
            } catch (error) {
                rememberStudentHistoryIndexUploadWarning(error, {
                    context,
                    uploaded: 0,
                    total: rows.length
                });
            }
        };
        window.setTimeout(run, 0);
    }

    function buildWorkspaceSplitUploadBundle(workspaceKey, payload) {
        const metaPayload = buildWorkspaceMetaPayload(payload, workspaceKey);
        const metaContent = packPayload(metaPayload);
        const sourceExams = payload?.COHORT_DB?.exams && typeof payload.COHORT_DB.exams === 'object'
            ? payload.COHORT_DB.exams
            : {};
        const currentExamId = getCurrentExamIdFromPayload(payload);
        const examRows = [];
        const seen = new Set();
        Object.entries(sourceExams).forEach(([examId, examPayload]) => {
            const exactExamId = String(examId || '').trim();
            if (!exactExamId || seen.has(exactExamId)) return;
            const shard = buildExamShardPayload(payload, exactExamId, examPayload);
            if (!shard) return;
            seen.add(exactExamId);
            examRows.push({ key: exactExamId, content: packPayload(shard), shard });
        });
        if (currentExamId && !seen.has(currentExamId)) {
            const shard = buildExamShardPayload(payload, currentExamId, buildCurrentExamEntry(payload, currentExamId));
            if (shard) examRows.push({ key: currentExamId, content: packPayload(shard), shard });
        }
        const contentHash = hashText([
            metaContent,
            ...examRows
                .slice()
                .sort((a, b) => a.key.localeCompare(b.key, 'zh-CN'))
                .map(row => `${row.key}:${hashText(row.content)}`)
        ].join('|'));
        return {
            mode: 'workspace-split',
            workspaceKey,
            metaPayload,
            metaContent,
            examRows,
            contentHash
        };
    }

    async function uploadWorkspaceBundle(bundle, syncedAt) {
        if (!bundle || bundle.mode !== 'workspace-split') return false;
        await assertWorkspaceBundleSafeForUpload(bundle);
        const historyIndexRows = buildStudentHistoryIndexRowsForBundle(bundle.metaPayload, bundle.examRows, syncedAt);
        const rows = [
            { key: bundle.workspaceKey, content: bundle.metaContent, updated_at: syncedAt },
            ...bundle.examRows.map(row => ({ key: row.key, content: row.content, updated_at: syncedAt }))
        ];
        await upsertSystemDataRecordChunks(rows, '工作区分片同步');
        scheduleStudentHistoryIndexUpload(historyIndexRows, 'workspace-split');
        return true;
    }

    async function assertWorkspaceBundleSafeForUpload(bundle) {
        const workspaceKey = String(bundle?.workspaceKey || '').trim();
        const cohortId = getBundleCohortId(bundle);
        if (!workspaceKey || !cohortId || workspaceKey !== `cohort::${cohortId}`) return true;

        const currentExamId = getCurrentExamIdFromPayload(bundle.metaPayload);
        const currentExamRow = getBundleCurrentExamRow(bundle, currentExamId);
        const currentRowCount = getPayloadRawRowCount(currentExamRow?.shard);
        if (!currentExamId || !currentExamRow || currentRowCount <= 0) {
            throw new Error('已阻止云端覆盖：当前考试没有有效成绩分片');
        }

        const localSummary = {
            currentExamId,
            rowCount: currentRowCount,
            recencyScore: getExamKeyOrderScore(currentExamId)
        };

        const rejectIfRemoteIsNewer = (remoteSummary) => {
            if (!remoteSummary?.currentExamId || remoteSummary.rowCount <= 0) return;
            if (extractCohortIdFromKey(remoteSummary.currentExamId) !== cohortId) return;
            if (remoteSummary.recencyScore > localSummary.recencyScore) {
                throw new Error(`已阻止云端覆盖：本地当前考试 ${localSummary.currentExamId} 早于云端 ${remoteSummary.currentExamId}`);
            }
        };

        const remoteWorkspaceRow = await fetchWorkspaceSnapshotRow(workspaceKey);
        if (remoteWorkspaceRow?.content) {
            let remotePayload = null;
            try {
                remotePayload = await parsePayloadOffMainThread(remoteWorkspaceRow.content);
            } catch (error) {
                console.warn('[CloudSync] remote workspace guard skipped:', error?.message || error);
            }
            if (remotePayload) {
                if (isGrade9WorkspacePayload(remotePayload)) {
                    const wouldEraseTargets = hasWorkspaceTargetConfig(remotePayload)
                        && !hasWorkspaceTargetConfig(bundle.metaPayload);
                    const wouldEraseIndicator = hasWorkspaceIndicatorParams(remotePayload)
                        && !hasWorkspaceIndicatorParams(bundle.metaPayload);
                    if (wouldEraseTargets || wouldEraseIndicator) {
                        throw new Error('已阻止云端覆盖：本地九年级指标配置为空，请先完成当前届别恢复');
                    }
                }
                rejectIfRemoteIsNewer(getPayloadCurrentExamSummary({
                    ...remotePayload,
                    updated_at: remoteWorkspaceRow.updated_at || ''
                }, workspaceKey));
            }
        }

        const latestExamRow = await fetchLatestCohortExamRow(cohortId);
        if (latestExamRow?.content) {
            let latestPayload = null;
            try {
                latestPayload = await parsePayloadOffMainThread(latestExamRow.content);
            } catch (error) {
                console.warn('[CloudSync] latest exam guard skipped:', error?.message || error);
            }
            if (latestPayload) {
                rejectIfRemoteIsNewer(getPayloadCurrentExamSummary({
                    ...latestPayload,
                    updated_at: latestExamRow.updated_at || ''
                }, latestExamRow.key));
            }
        }
        return true;
    }

    function mergeWorkspaceSplitPayload(metaPayload, examPayload, examKey) {
        const merged = clonePayloadFragment(metaPayload || {});
        delete merged.__CLOUD_WORKSPACE_SPLIT_VERSION;
        delete merged.__CURRENT_EXAM_KEY;
        delete merged.__EXAM_KEYS;
        delete merged.__META_UPDATED_AT;

        const current = examPayload && typeof examPayload === 'object' ? examPayload : {};
        [
            'RAW_DATA',
            'SCHOOLS',
            'SUBJECTS',
            'THRESHOLDS',
            'CONFIG',
            'MY_SCHOOL',
            'FINGERPRINT',
            'ARCHIVE_META',
            'ARCHIVE_LOCKED',
            'ARCHIVE_LOCKED_KEY',
            'CURRENT_TERM_ID',
            'CURRENT_TEACHER_TERM_ID'
        ].forEach((field) => {
            if (Object.prototype.hasOwnProperty.call(current, field)) {
                merged[field] = clonePayloadFragment(current[field]);
            }
        });

        const currentExamId = String(current.CURRENT_EXAM_ID || examKey || metaPayload?.__CURRENT_EXAM_KEY || metaPayload?.CURRENT_EXAM_ID || '').trim();
        const metaDb = merged.COHORT_DB && typeof merged.COHORT_DB === 'object' ? merged.COHORT_DB : {};
        const currentDb = current.COHORT_DB && typeof current.COHORT_DB === 'object' ? current.COHORT_DB : {};
        merged.COHORT_DB = {
            ...metaDb,
            ...currentDb,
            teachingHistory: {
                ...(metaDb.teachingHistory || {}),
                ...(currentDb.teachingHistory || {})
            },
            exams: {
                ...(metaDb.exams || {}),
                ...(currentDb.exams || {})
            },
            currentExamId: currentExamId || currentDb.currentExamId || metaDb.currentExamId || ''
        };
        merged.CURRENT_EXAM_ID = currentExamId || merged.COHORT_DB.currentExamId || '';
        return merged;
    }

    async function fetchLatestCohortExamRow(cohortId) {
        const cid = normalizeCohortId(cohortId || getCurrentCohortId());
        if (!cid) return null;
        const { data, error } = await selectSystemData({
            select: 'key,updated_at',
            kind: 'exam',
            cohortId: cid,
            order: 'updated_at',
            ascending: false,
            limit: COHORT_EXAM_LATEST_META_LIMIT
        });
        if (error) throw error;
        const best = (data || []).filter(row => {
            if (!row?.key) return false;
            if (isIgnoredExamKey(row.key)) return false;
            return extractCohortIdFromKey(row.key) === cid;
        }).sort(compareExamRowsByExamOrder)[0] || null;
        if (!best?.key) return null;
        return await fetchWorkspaceSnapshotRow(best.key, { preferCache: true });
    }

    async function hydrateSplitWorkspacePayload(key, metaPayload) {
        const currentExamKey = String(metaPayload?.__CURRENT_EXAM_KEY || metaPayload?.CURRENT_EXAM_ID || metaPayload?.COHORT_DB?.currentExamId || '').trim();
        let examRow = currentExamKey ? await fetchWorkspaceSnapshotRow(currentExamKey, { preferCache: true }) : null;
        if (!examRow?.content && !examRow?.payload) {
            examRow = await fetchLatestCohortExamRow(metaPayload?.CURRENT_COHORT_ID || getCurrentCohortId());
        }
        if (!examRow?.content && !examRow?.payload) return normalizeWorkspacePayload(metaPayload);
        const examPayload = examRow.payload || await parsePayloadOffMainThread(examRow.content);
        if (!examRow.cached && examRow.key && examPayload) {
            scheduleCachedWorkspaceSnapshotWrite(examRow.key, examPayload, { updatedAt: examRow.updated_at });
        }
        return normalizeWorkspacePayload(mergeWorkspaceSplitPayload(metaPayload, examPayload, examRow.key || currentExamKey || key));
    }

    function getWorkspaceMetaStorageKey(key) {
        const userPrefix = getIdbUserPrefix();
        return `${WORKSPACE_SYNC_META_PREFIX}${userPrefix}${encodeURIComponent(String(key || '').trim())}`;
    }

    function getWorkspaceSyncQueueStorageKey() {
        const userPrefix = getIdbUserPrefix();
        return userPrefix ? `${WORKSPACE_SYNC_QUEUE_KEY}::${userPrefix}` : WORKSPACE_SYNC_QUEUE_KEY;
    }

    function readStoredJson(key, fallbackValue) {
        try {
            if (storedJsonCache.has(key)) {
                return cloneStoredJsonValue(storedJsonCache.get(key), fallbackValue);
            }
            const raw = localStorage.getItem(key);
            const parsed = raw ? (JSON.parse(raw) || fallbackValue) : fallbackValue;
            storedJsonCache.set(key, parsed);
            return cloneStoredJsonValue(parsed, fallbackValue);
        } catch (_) {
            storedJsonCache.delete(key);
            return fallbackValue;
        }
    }

    function writeStoredJson(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            storedJsonCache.set(key, value);
        } catch (_) { }
        return value;
    }

    function cloneStoredJsonValue(value, fallbackValue) {
        if (!value || typeof value !== 'object') return value || fallbackValue;
        if (Array.isArray(value)) return value.slice();
        return { ...value };
    }

    function readWorkspaceSyncMeta(key) {
        return readStoredJson(getWorkspaceMetaStorageKey(key), {});
    }

    function writeWorkspaceSyncMeta(key, patch = {}) {
        const storageKey = getWorkspaceMetaStorageKey(key);
        const next = {
            ...(readWorkspaceSyncMeta(key) || {}),
            ...(patch && typeof patch === 'object' ? patch : {})
        };
        writeStoredJson(storageKey, next);
        return next;
    }

    function readWorkspaceSyncQueue() {
        return readStoredJson(getWorkspaceSyncQueueStorageKey(), {});
    }

    function writeWorkspaceSyncQueue(queue) {
        return writeStoredJson(getWorkspaceSyncQueueStorageKey(), queue && typeof queue === 'object' ? queue : {});
    }

    function ensureLocalCacheProfile() {
        try {
            let machineId = localStorage.getItem(CACHE_MACHINE_ID_KEY);
            if (!machineId) {
                machineId = `machine-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
                localStorage.setItem(CACHE_MACHINE_ID_KEY, machineId);
            }
            if (!localStorage.getItem(CACHE_READY_KEY)) {
                localStorage.setItem(CACHE_READY_KEY, new Date().toISOString());
            }
            return machineId;
        } catch (_) {
            return '';
        }
    }

    // Returns a short, stable prefix that scopes IDB cache keys to the current user.
    // Multiple accounts sharing the same browser will each read their own cache entries.
    // Falls back to '' (no prefix) when no user is logged in, preserving existing behaviour.
    function getIdbUserPrefix() {
        try {
            const user = typeof window.getCurrentUser === 'function'
                ? window.getCurrentUser()
                : (window.Auth && window.Auth.currentUser ? window.Auth.currentUser : null);
            const username = String(user?.username || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
            return username ? `u_${username}__` : '';
        } catch (_) {
            return '';
        }
    }

    // Expose the canonical user-prefix helper so other cache writers (cloud.js,
    // data-manager-core-runtime.js) can scope their IDB keys through ONE
    // implementation instead of keeping divergent copies. Read-only reference;
    // callers fall back to a local equivalent only if this is absent (load order).
    if (typeof window.getIdbUserCachePrefix !== 'function') {
        window.getIdbUserCachePrefix = getIdbUserPrefix;
    }

    function dispatchWorkspaceSyncEvent(stage, detail = {}) {
        if (typeof window.CustomEvent !== 'function') return;
        window.dispatchEvent(new CustomEvent('cloud-sync-state', {
            detail: {
                stage,
                ...(detail && typeof detail === 'object' ? detail : {})
            }
        }));
    }

    async function readCachedWorkspaceSnapshot(key) {
        ensureLocalCacheProfile();
        if (!(window.idbKeyval && typeof window.idbKeyval.get === 'function')) return null;
        try {
            const prefix = getIdbUserPrefix();
            const cached = await window.idbKeyval.get(`${prefix}cache_${key}`);
            return cached && typeof cached === 'object' ? cached : null;
        } catch (error) {
            console.warn('[CloudSync] read cache failed:', error);
            return null;
        }
    }

    async function readCachedWorkspaceSnapshotMeta(key) {
        ensureLocalCacheProfile();
        if (!(window.idbKeyval && typeof window.idbKeyval.get === 'function')) return null;
        try {
            const prefix = getIdbUserPrefix();
            const meta = await window.idbKeyval.get(`${prefix}cache_meta_${key}`);
            return meta && typeof meta === 'object' ? meta : null;
        } catch (error) {
            console.warn('[CloudSync] read cache meta failed:', error);
            return null;
        }
    }

    function isCachedWorkspaceSnapshotFresh(cachedMeta, remoteUpdatedAt) {
        const localTs = new Date(String(cachedMeta?.updatedAt || '').trim()).getTime() || 0;
        const remoteTs = new Date(String(remoteUpdatedAt || '').trim()).getTime() || 0;
        return !!localTs && !!remoteTs && localTs >= remoteTs - 1000;
    }

    async function writeCachedWorkspaceSnapshot(key, payload, meta = {}) {
        const machineId = ensureLocalCacheProfile();
        if (!(window.idbKeyval && typeof window.idbKeyval.set === 'function')) return false;
        try {
            const prefix = getIdbUserPrefix();
            await window.idbKeyval.set(`${prefix}cache_${key}`, payload);
            if (machineId) {
                await window.idbKeyval.set(`${prefix}cache_meta_${key}`, {
                    machineId,
                    key,
                    updatedAt: String(meta.updatedAt || meta.updated_at || new Date().toISOString()).trim(),
                    cachedAt: new Date().toISOString()
                });
            }
            return true;
        } catch (error) {
            console.warn('[CloudSync] write cache failed:', error);
            return false;
        }
    }

    function scheduleCachedWorkspaceSnapshotWrite(key, payload, meta = {}) {
        if (!key || !payload || typeof payload !== 'object') return;
        scheduleBackgroundCloudTask(() => {
            writeCachedWorkspaceSnapshot(key, payload, meta).catch((error) => {
                console.warn('[CloudSync] background cache write failed:', error);
            });
        }, 0, 5000);
    }

    let compareSelectorRefreshScheduled = false;
    function scheduleCompareSelectorsRefresh() {
        if (compareSelectorRefreshScheduled) return;
        compareSelectorRefreshScheduled = true;
        scheduleBackgroundCloudTask(async () => {
            try {
                await refreshCompareSelectors();
            } catch (error) {
                console.warn('[CloudSync] background compare selector refresh failed:', error);
            } finally {
                compareSelectorRefreshScheduled = false;
            }
        }, 0, 5000);
    }

    async function refreshCompareSelectorsForMode(background = false) {
        if (background) {
            scheduleCompareSelectorsRefresh();
            return;
        }
        await refreshCompareSelectors();
    }

    function buildWorkspaceApplySignature(key, payload, updatedAt = '', meta = {}) {
        const source = payload && typeof payload === 'object' ? payload : {};
        const fingerprint = String(source.FINGERPRINT || '').trim();
        const contentHash = String(meta.contentHash || meta.lastUploadedHash || '').trim();
        const remoteAt = String(updatedAt || meta.remoteUpdatedAt || meta.lastSyncedAt || meta.lastLocalSaveAt || '').trim();
        const examId = String(source.CURRENT_EXAM_ID || meta.currentExamId || '').trim();
        const rowCount = Array.isArray(source.RAW_DATA) ? source.RAW_DATA.length : 0;
        const cohortId = normalizeCohortId(source.CURRENT_COHORT_ID || getCurrentCohortId());
        return [
            String(key || '').trim(),
            cohortId,
            examId,
            contentHash,
            fingerprint,
            remoteAt,
            rowCount
        ].join('|');
    }

    function markWorkspaceSnapshotApplied(signature) {
        const text = String(signature || '').trim();
        if (text) window.__CLOUD_WORKSPACE_APPLIED_SIGNATURE__ = text;
    }

    function isWorkspaceSnapshotAlreadyApplied(signature) {
        const text = String(signature || '').trim();
        if (!text || window.__CLOUD_WORKSPACE_APPLIED_SIGNATURE__ !== text) return false;
        return Array.isArray(window.RAW_DATA) && window.RAW_DATA.length > 0;
    }

    let lastAppliedCachedNeedsIndicatorRefresh = false;

    function hasWorkspaceTargetConfig(payload) {
        return !!(payload && typeof payload === 'object' && payload.TARGETS && typeof payload.TARGETS === 'object' && Object.keys(payload.TARGETS).length > 0);
    }

    function hasWorkspaceIndicatorParams(payload) {
        const params = payload?.INDICATOR_PARAMS;
        if (!params || typeof params !== 'object') return false;
        // Consider the payload "populated" when ANY indicator field is present —
        // including highSchoolLine — so a params-only save is not needlessly
        // re-supplemented and overwritten on the next load.
        return (!!String(params.ind1 || '').trim() && !!String(params.ind2 || '').trim())
            || !!String(params.highSchoolLine
                || params.graduateHighSchoolLine
                || params.highSchoolAdmissionLine
                || params.highSchoolScoreLine
                || params['中考高中过线分数']
                || '').trim();
    }

    function hasWorkspaceHighSchoolLine(payload) {
        const params = payload?.INDICATOR_PARAMS;
        if (!params || typeof params !== 'object') return false;
        return !!String(params.highSchoolLine
            || params.graduateHighSchoolLine
            || params.highSchoolAdmissionLine
            || params.highSchoolScoreLine
            || params['中考高中过线分数']
            || '').trim();
    }

    function isGrade9WorkspacePayload(payload) {
        const meta = payload?.ARCHIVE_META || payload?.CONFIG || {};
        const grade = String(meta.grade || meta.gradeLabel || '').trim();
        const examId = String(payload?.CURRENT_EXAM_ID || '').trim();
        return grade === '9' || grade === '9年级' || /(?:^|[-_])9年级(?:[-_]|$)/.test(examId);
    }

    function readWorkspaceParamValue(input, fallback = '') {
        const current = String(fallback || '').trim();
        if (!input) return current;
        const value = String(input.value || '').trim();
        return value || current;
    }

    function needsWorkspaceIndicatorRefresh(payload) {
        if (!payload || typeof payload !== 'object') return false;
        return !hasWorkspaceTargetConfig(payload)
            || !hasWorkspaceIndicatorParams(payload)
            || (isGrade9WorkspacePayload(payload) && !hasWorkspaceHighSchoolLine(payload));
    }

    async function applyCachedWorkspaceSnapshot(key, payload, updatedAt = '') {
        if (!payload || typeof payload !== 'object') return false;
        let normalizedPayload = isSplitWorkspacePayload(payload)
            ? await hydrateSplitWorkspacePayload(key, payload)
            : normalizeWorkspacePayload(payload);
        normalizedPayload = await supplementIndicatorPayload(key, normalizedPayload);
        lastAppliedCachedNeedsIndicatorRefresh = needsWorkspaceIndicatorRefresh(normalizedPayload);
        const meta = readWorkspaceSyncMeta(key);
        const signature = buildWorkspaceApplySignature(key, normalizedPayload, updatedAt, meta);
        if (isWorkspaceSnapshotAlreadyApplied(signature)) return true;
        seedCurrentExamToCohortDb(normalizedPayload, key, updatedAt);
        if (typeof applySnapshotPayload === 'function') {
            const applied = applySnapshotPayload(normalizedPayload, { deferRender: true });
            if (applied === false) return false;
        }
        syncWorkspaceState({
            currentProjectKey: key,
            currentExamId: normalizedPayload?.CURRENT_EXAM_ID || ''
        });
        scheduleCompareSelectorsRefresh();
        markWorkspaceSnapshotApplied(signature);
        return true;
    }

    async function fetchWorkspaceSnapshotMeta(key) {
        const { data, error } = await selectSystemData({
            select: 'updated_at',
            keyEq: key,
            maybeSingle: true
        });
        if (error) throw error;
        return data || null;
    }

    async function fetchWorkspaceSnapshotRow(key, options = {}) {
        const exactKey = String(key || '').trim();
        let remoteUpdatedAt = '';
        if (options.preferCache === true) {
            const cachedPayload = await readCachedWorkspaceSnapshot(exactKey);
            const cachedMeta = cachedPayload ? await readCachedWorkspaceSnapshotMeta(exactKey) : null;
            const meta = exactKey ? await fetchWorkspaceSnapshotMeta(exactKey).catch(() => null) : null;
            remoteUpdatedAt = meta?.updated_at || '';
            if (cachedPayload && cachedMeta) {
                if (isCachedWorkspaceSnapshotFresh(cachedMeta, remoteUpdatedAt)) {
                    return {
                        key: exactKey,
                        payload: cachedPayload,
                        updated_at: remoteUpdatedAt || cachedMeta.updatedAt || '',
                        cached: true
                    };
                }
            }
        }
        const { data, error } = await selectSystemData({
            select: 'content,updated_at',
            keyEq: exactKey,
            maybeSingle: true,
            ...(remoteUpdatedAt ? { cacheVersion: remoteUpdatedAt } : {})
        });
        if (error) throw error;
        return data || null;
    }

    function queueWorkspaceSyncJob(key, job = {}) {
        const queue = readWorkspaceSyncQueue();
        queue[key] = {
            ...(queue[key] || {}),
            key,
            ...(job && typeof job === 'object' ? job : {})
        };
        writeWorkspaceSyncQueue(queue);
        dispatchWorkspaceSyncEvent('queued', queue[key]);
        return queue[key];
    }

    function scheduleBackgroundQueueFlush(manager) {
        if (!manager || manager._workspaceSyncFlushScheduled) return;
        manager._workspaceSyncFlushScheduled = true;
        scheduleBackgroundCloudTask(() => {
            manager._workspaceSyncFlushScheduled = false;
            manager.flushWorkspaceSyncQueue().catch((error) => {
                console.warn('[CloudSync] background flush failed:', error);
            });
        }, 4500, 12000);
    }

    function markFullCloudSyncComplete(syncedAt = '', message = '') {
        const stamp = String(syncedAt || '').trim() || new Date().toISOString();
        localStorage.setItem('CLOUD_SYNC_AT', stamp);
        if (message && typeof logAction === 'function') logAction('云端同步', message);
        if (typeof updateStatusPanel === 'function') updateStatusPanel();
        return stamp;
    }

    function scheduleWorkspaceRemoteRefresh(manager, key, cachedMeta = {}, options = {}) {
        const normalizedKey = String(key || '').trim();
        if (!normalizedKey) return;
        manager._workspaceRefreshTasks = manager._workspaceRefreshTasks || {};
        if (manager._workspaceRefreshTasks[normalizedKey]) return;
        const force = !!(options && options.force);

        manager._workspaceRefreshTasks[normalizedKey] = (async () => {
            if (!(await manager.ensureClientReady({ silent: true, timeoutMs: 3500 }))) return false;
            const remoteMeta = await fetchWorkspaceSnapshotMeta(normalizedKey);
            const remoteTs = Date.parse(String(remoteMeta?.updated_at || '')) || 0;
            const localTs = Date.parse(String(cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt || '')) || 0;
            if (!remoteMeta?.updated_at || (!force && remoteTs <= localTs + 1000)) return false;
            const row = await fetchWorkspaceSnapshotRow(normalizedKey);
            return fetchAndApplyWorkspaceSnapshot(manager, normalizedKey, row);
        })()
            .catch((error) => {
                console.warn('[CloudLoad] background remote refresh failed:', error);
                return false;
            })
            .finally(() => {
                delete manager._workspaceRefreshTasks[normalizedKey];
            });
    }

    async function shouldDeferPendingWorkspaceFlush(manager, key, cachedMeta = {}) {
        const normalizedKey = String(key || '').trim();
        if (!normalizedKey) return true;
        try {
            if (!(await manager.ensureClientReady({ silent: true, timeoutMs: 3500 }))) return true;
            const remoteMeta = await fetchWorkspaceSnapshotMeta(normalizedKey);
            const remoteTs = Date.parse(String(remoteMeta?.updated_at || '')) || 0;
            const localTs = Date.parse(String(cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt || '')) || 0;
            if (!remoteMeta?.updated_at || !remoteTs) return true;
            return remoteTs <= localTs + 1000;
        } catch (error) {
            console.warn('[CloudLoad] pending flush freshness check failed:', error);
            return true;
        }
    }

    async function fetchAndApplyWorkspaceSnapshot(manager, key, row) {
        if (!workspaceKeyMatchesCurrentCohort(key)) return false;
        const snapshotRow = row && typeof row === 'object' ? row : await fetchWorkspaceSnapshotRow(key);
        if (!snapshotRow || !snapshotRow.content) return false;

        let payload = await parsePayloadOffMainThread(snapshotRow.content);
        payload = isSplitWorkspacePayload(payload)
            ? await hydrateSplitWorkspacePayload(key, payload)
            : normalizeWorkspacePayload(payload);
        payload = await supplementIndicatorPayload(key, payload);

        seedCurrentExamToCohortDb(payload, key, snapshotRow.updated_at || '');
        if (typeof applySnapshotPayload === 'function') {
            const applied = applySnapshotPayload(payload, { deferRender: true });
            if (applied === false) return false;
        }

        const contentHash = hashText(snapshotRow.content);
        const cohortId = normalizeCohortId(payload?.CURRENT_COHORT_ID || getCurrentCohortId());

        scheduleCachedWorkspaceSnapshotWrite(key, payload, { updatedAt: snapshotRow.updated_at });
        writeWorkspaceSyncMeta(key, {
            contentHash,
            lastUploadedHash: contentHash,
            remoteUpdatedAt: snapshotRow.updated_at || '',
            lastSyncedAt: snapshotRow.updated_at || '',
            pendingCloudSync: false,
            pendingSyncSource: '',
            lastCloudError: '',
            currentProjectKey: key,
            currentExamId: payload?.CURRENT_EXAM_ID || ''
        });

        syncWorkspaceState({
            currentProjectKey: key,
            currentExamId: payload?.CURRENT_EXAM_ID || ''
        });
        localStorage.setItem('CLOUD_SYNC_AT', snapshotRow.updated_at || new Date().toISOString());
        markWorkspaceSnapshotApplied(buildWorkspaceApplySignature(key, payload, snapshotRow.updated_at || '', {
            contentHash,
            remoteUpdatedAt: snapshotRow.updated_at || '',
            currentExamId: payload?.CURRENT_EXAM_ID || ''
        }));

        scheduleCompareSelectorsRefresh();
        scheduleBackgroundCohortHistory(manager, cohortId);
        return true;
    }

    Object.assign(CloudManager, {
        save: async function (options = {}) {
            if (!(await this.ensureClientReady())) return false;
            setCloudStatus('syncing', '保存中');

            const role = getCurrentUserRole();
            if (!['admin', 'director', 'grade_director'].includes(role)) {
                safeToast('权限不足', 'warning');
                return false;
            }

            const mode = options?.mode === 'exam' ? 'exam' : 'workspace';
            const key = mode === 'exam'
                ? this.getKey()
                : (getWorkspaceSnapshotKey() || this.getKey());
            if (!key) {
                window.UI.alert(mode === 'exam' ? '请先完善考试信息' : '请先选择届别');
                return false;
            }

            safeLoading(true, '正在同步云端数据...');
            try {
                const ind1 = document.getElementById('dm_ind1_input');
                const ind2 = document.getElementById('dm_ind2_input');
                const highSchoolLineInput = document.getElementById('dm_high_school_line_input');
                if (typeof window.ensureSupportSysVars === 'function') window.ensureSupportSysVars();
                if (typeof window.setIndicatorState === 'function') {
                    const currentIndicator = typeof window.readIndicatorState === 'function'
                        ? window.readIndicatorState()
                        : { ind1: '', ind2: '', highSchoolLine: '' };
                    window.setIndicatorState({
                        ind1: readWorkspaceParamValue(ind1, currentIndicator.ind1),
                        ind2: readWorkspaceParamValue(ind2, currentIndicator.ind2),
                        highSchoolLine: readWorkspaceParamValue(highSchoolLineInput, currentIndicator.highSchoolLine)
                    });
                }
                if (typeof window.setTargetsState === 'function') {
                    window.setTargetsState((typeof ensureNormalizedTargets === 'function') ? ensureNormalizedTargets() : (window.TARGETS || {}));
                }
                if (typeof window.setSchoolAliasState === 'function') {
                    window.setSchoolAliasState((typeof ensureSchoolAliasStore === 'function') ? ensureSchoolAliasStore() : (typeof window.readSchoolAliasState === 'function' ? window.readSchoolAliasState() : []));
                }

                const payload = typeof getCurrentSnapshotPayload === 'function' ? getCurrentSnapshotPayload() : {};
                if (mode === 'workspace') normalizeWorkspacePayload(payload);
                const nowIso = new Date().toISOString();
                const currentExamId = getCurrentExamIdFromPayload(payload);
                const legacyShard = mode === 'exam' && currentExamId
                    ? buildExamShardPayload(payload, currentExamId, buildCurrentExamEntry(payload, currentExamId))
                    : null;
                const uploadPayload = legacyShard || payload;
                const content = packPayload(uploadPayload);
                const legacyHistoryIndexRows = legacyShard
                    ? buildStudentHistoryIndexRowsForExam(payload, currentExamId, legacyShard, nowIso)
                    : [];

                const { error } = await upsertSystemDataRecord({
                    key,
                    content,
                    updated_at: nowIso
                });
                if (error) throw error;
                scheduleStudentHistoryIndexUpload(legacyHistoryIndexRows, 'legacy-exam-save');

                if (mode === 'workspace') {
                    syncWorkspaceState({
                        currentProjectKey: key,
                        currentExamId: payload?.CURRENT_EXAM_ID || ''
                    });
                }
                localStorage.setItem('CLOUD_SYNC_AT', new Date().toISOString());
                if (window.idbKeyval) await idbKeyval.set(`${getIdbUserPrefix()}cache_${key}`, uploadPayload);
                if (typeof logAction === 'function') logAction('云端同步', `全量数据已同步：${key}`);
                if (typeof updateStatusPanel === 'function') updateStatusPanel();
                safeToast('云端同步成功', 'success');
                setCloudStatus('success', '已保存');
                return true;
            } catch (e) {
                console.error('Cloud save error:', e);
                window.UI.alert(`同步失败: ${e.message || e}`);
                setCloudStatus('error', e?.message ? String(e.message).slice(0, 24) : '保存失败');
                return false;
            } finally {
                safeLoading(false);
            }
        },

        load: async function () {
            if (!(await this.ensureClientReady())) return false;
            setCloudStatus('syncing', '拉取中');

            let key = getWorkspaceSnapshotKey() || getCurrentProjectKey() || this.getKey();
            try {
                key = await resolveCloudSnapshotKey(key);
                if (key && !workspaceKeyMatchesCurrentCohort(key)) return false;
                if (key) syncWorkspaceState({ currentProjectKey: key });
            } catch (e) {
                logCloudRuntimeIssue('Cloud load key lookup error:', e);
                setCloudStatus('error', e?.message ? String(e.message).slice(0, 24) : '加载失败');
                return false;
            }

            if (!key) return false;

            safeToast('正在检查云端数据...', 'info');
            try {
                const { data, error } = await selectSystemData({
                    select: 'content,updated_at',
                    keyEq: key,
                    maybeSingle: true
                });
                if (error) throw error;
                if (!data) return false;

                let payload = await parsePayloadOffMainThread(data.content);
                payload = isSplitWorkspacePayload(payload)
                    ? await hydrateSplitWorkspacePayload(key, payload)
                    : normalizeWorkspacePayload(payload);
                payload = await supplementIndicatorPayload(key, payload);
                seedCurrentExamToCohortDb(payload, key, data.updated_at);
                if (typeof applySnapshotPayload === 'function') {
                    const applied = applySnapshotPayload(payload, { deferRender: true });
                    if (applied === false) return false;
                }
                const cohortId = normalizeCohortId(payload?.CURRENT_COHORT_ID || getCurrentCohortId());
                scheduleCompareSelectorsRefresh();
                scheduleBackgroundCohortHistory(this, cohortId);
                if (typeof logAction === 'function') logAction('云端加载', `已加载全量数据：${key}`);
                safeToast('数据已同步到本地', 'success');
                setCloudStatus('success', '已拉取');
                return true;
            } catch (e) {
                logCloudRuntimeIssue('Cloud load error:', e);
                safeToast('加载失败', 'error');
                setCloudStatus('error', e?.message ? String(e.message).slice(0, 24) : '拉取失败');
                return false;
            }
        },

        fetchCohortExamsToLocal: async function (cohortId, options = {}) {
            const cid = normalizeCohortId(cohortId || getCurrentCohortId());
            const initialCurrentCohortId = getCurrentCohortId();
            // 登录会话锁定的届别是最强信号：CURRENT_COHORT_ID/localStorage 可能被别届的旧工作区指针
            // 污染（跨设备/切届残留），若此时拒绝为锁定届别拉考试，恢复流程会停在空工作区。
            const lockedCohortId = normalizeCohortId(typeof window.getRuntimeCohortGuardId === 'function' ? window.getRuntimeCohortGuardId() : '');
            const allowCrossCohort = options.allowCrossCohort === true || (!!lockedCohortId && lockedCohortId === cid);
            if (initialCurrentCohortId && cid && cid !== initialCurrentCohortId && !allowCrossCohort) {
                return { success: false, skipped: true, staleCohort: true, cohortId: cid, currentCohortId: initialCurrentCohortId };
            }
            if (!cid) return { success: false, message: '无法确定届别' };
            const hasSessionUser = !!(window.AuthState && typeof window.AuthState.hasActiveSession === 'function'
                ? window.AuthState.hasActiveSession(window.Auth && Auth.currentUser)
                : (window.Auth && Auth.currentUser));
            if (!hasSessionUser && !options.force) {
                return { success: false, skipped: true, message: '未登录，跳过自动拉取' };
            }
            if (!this._cohortExamSyncTasks) this._cohortExamSyncTasks = {};
            if (!this._cohortExamSyncTaskOptions) this._cohortExamSyncTaskOptions = {};
            const forceSync = Boolean(options.force);
            const minCount = Math.max(1, Number(options.minCount || 2));
            const maxFetch = Math.max(0, Number(options.maxFetch || 0));
            const latestOnly = options.latestOnly === true || maxFetch === 1;
            const backgroundLatestOnly = options.background === true && !forceSync;
            const latestMetaOnly = latestOnly || backgroundLatestOnly || maxFetch > 0;
            if (this._cohortExamSyncTasks[cid]) {
                const activeOptions = this._cohortExamSyncTaskOptions[cid] || {};
                const activeMinCount = Math.max(1, Number(activeOptions.minCount || 2));
                const activeMaxFetch = Math.max(0, Number(activeOptions.maxFetch || 0));
                const activeLatestOnly = activeOptions.latestOnly === true || activeMaxFetch === 1;
                const needsUpgrade = !forceSync
                    && (minCount > activeMinCount
                        || (activeLatestOnly && !latestOnly)
                        || (activeMaxFetch > 0 && maxFetch === 0)
                        || (activeMaxFetch > 0 && maxFetch > activeMaxFetch));
                if (!needsUpgrade) return this._cohortExamSyncTasks[cid];
                return this._cohortExamSyncTasks[cid].then(() => this.fetchCohortExamsToLocal(cid, {
                    ...options,
                    latestOnly: false,
                    maxFetch: undefined,
                    minCount
                }));
            }
            this._cohortExamSyncTaskOptions[cid] = { ...options, minCount, latestOnly };

            this._cohortExamSyncTasks[cid] = (async () => {
                if (!(await this.ensureClientReady())) return { success: false, message: '云端未连接' };
                setCloudStatus('syncing', '拉取考试');
                if (typeof CohortDB === 'undefined' || typeof CohortDB.ensure !== 'function') {
                    return { success: false, message: 'CohortDB 未初始化' };
                }

                const db = CohortDB.ensure();
                db.exams = db.exams || {};
                const currentCohortBeforeFetch = getCurrentCohortId();
                if (currentCohortBeforeFetch && cid !== currentCohortBeforeFetch && !allowCrossCohort) {
                    return { success: false, skipped: true, staleCohort: true, cohortId: cid, currentCohortId: currentCohortBeforeFetch };
                }
                const cacheKey = getCohortSyncCacheKey(cid);
                const shouldRefreshSelectors = options.refreshSelectors !== false;
                const lastSyncAt = Number(localStorage.getItem(cacheKey) || 0);
                const localExamCount = countCachedCohortExams(db, cid);

                if (!forceSync && localExamCount >= minCount && lastSyncAt && (Date.now() - lastSyncAt) < AUTO_COHORT_SYNC_COOLDOWN_MS) {
                    if (shouldRefreshSelectors) await refreshCompareSelectorsForMode(options.background === true);
                    markFullCloudSyncComplete(new Date(lastSyncAt).toISOString());
                    setCloudStatus('success', '使用缓存');
                    return { success: true, count: localExamCount, updated: 0, cached: true };
                }

                try {
                    const candidates = await fetchCohortExamMetaRows(this, cid, {
                        force: forceSync,
                        latestOnly: latestMetaOnly,
                        minCount
                    });

                    const keysToFetch = [];
                    for (const row of candidates) {
                        const remoteTs = new Date(row.updated_at).getTime() || 0;
                        const localTs = db.exams[row.key] ? Math.max(new Date(db.exams[row.key].updatedAt || 0).getTime(), Number(db.exams[row.key].createdAt || 0)) : 0;
                        if (!db.exams[row.key] || remoteTs > localTs + 1000) {
                            keysToFetch.push(row.key);
                        }
                    }

                    if (keysToFetch.length === 0 && localExamCount < minCount && candidates.length > 0) {
                        keysToFetch.push(candidates[candidates.length - 1].key);
                    }

                    const backgroundContentLimit = options.background === true && !forceSync ? minCount : 0;
                    const maxKeysToFetch = maxFetch > 0 ? maxFetch : (latestOnly ? 1 : backgroundContentLimit);
                    if (maxKeysToFetch > 0 && keysToFetch.length > maxKeysToFetch) {
                        const candidateByKey = new Map(candidates.map(row => [row.key, row]));
                        keysToFetch.sort((left, right) => {
                            const leftRow = candidateByKey.get(left) || {};
                            const rightRow = candidateByKey.get(right) || {};
                            return compareExamRowsByExamOrder(
                                { key: left, updated_at: leftRow.updated_at },
                                { key: right, updated_at: rightRow.updated_at }
                            );
                        });
                        keysToFetch.length = maxKeysToFetch;
                    }

                    if (keysToFetch.length === 0) {
                        const syncedAt = new Date().toISOString();
                        promoteCachedCohortExamIfMissing(db, cid, candidates.map(row => row.key));
                        localStorage.setItem(cacheKey, String(Date.now()));
                        if (shouldRefreshSelectors) await refreshCompareSelectorsForMode(options.background === true);
                        markFullCloudSyncComplete(syncedAt, `全量考试已检查：${cid}`);
                        setCloudStatus('success', '已最新');
                        return { success: true, count: candidates.length, updated: 0 };
                    }

                    const contentRows = await fetchVersionedExamContentRows(keysToFetch, candidates, { latestOnly, maxFetch });
                    const rowMap = new Map((contentRows || []).map(r => [r.key, r]));

                    const currentCohortBeforeApply = getCurrentCohortId();
                    if (currentCohortBeforeApply && cid !== currentCohortBeforeApply && !allowCrossCohort) {
                        return { success: false, skipped: true, staleCohort: true, cohortId: cid, currentCohortId: currentCohortBeforeApply };
                    }

                    let loadedCount = 0;
                    const loadedKeys = [];
                    // Hydrate one exam row per task, yielding to the main thread
                    // between rows. Each row can carry a large RAW_DATA payload
                    // whose LZ decompress + upsert is a long synchronous step; a
                    // yield between them lets the browser paint/respond so the
                    // cohort pull no longer blocks the UI as one macrotask.
                    for (let rowIndex = 0; rowIndex < keysToFetch.length; rowIndex += 1) {
                        const key = keysToFetch[rowIndex];
                        const row = rowMap.get(key);
                        if (!row) continue;
                        // Re-check cohort after each yield: a mid-hydration cohort
                        // switch must not merge stale exams into the new workspace.
                        const cohortDuringApply = getCurrentCohortId();
                        if (cohortDuringApply && cid !== cohortDuringApply && !allowCrossCohort) {
                            return { success: false, skipped: true, staleCohort: true, cohortId: cid, currentCohortId: cohortDuringApply };
                        }
                        try {
                            const payload = await parsePayloadOffMainThread(row.content);
                            if (!payload) continue;
                            // Schedule IndexedDB persistence asynchronously so foreground hydration
                            // does not stall waiting on serial disk writes between exam rows.
                            scheduleCachedWorkspaceSnapshotWrite(row.key, payload, { updatedAt: row.updated_at });
                            const beforeCount = loadedCount;
                            loadedCount += upsertCloudExamSnapshot(db, row.key, payload, row.updated_at, deriveExamLabel(row.key));
                            loadedCount += hydrateBundledCohortExams(db, payload, row.updated_at);
                            if (loadedCount > beforeCount) loadedKeys.push(row.key);
                        } catch (rowErr) {
                            console.warn('[CloudExams] parse row failed:', rowErr);
                        }
                        if (rowIndex < keysToFetch.length - 1) await yieldToMain();
                    }

                    window.COHORT_DB = db;
                    promoteCachedCohortExamIfMissing(db, cid, loadedKeys.length ? loadedKeys : candidates.map(row => row.key));
                    const syncedAt = new Date().toISOString();
                    localStorage.setItem(cacheKey, String(Date.now()));
                    if (shouldRefreshSelectors) await refreshCompareSelectorsForMode(options.background === true);
                    markFullCloudSyncComplete(syncedAt, `全量考试已同步：${cid}，更新 ${loadedCount} 期`);

                    if (loadedCount > 0) safeToast(`已从云端加载 ${loadedCount} 期历史考试`, 'success');
                    setCloudStatus('success', loadedCount > 0 ? `更新${loadedCount}期` : '已最新');
                    return { success: true, count: candidates.length, updated: loadedCount };
                } catch (e) {
                    logCloudRuntimeIssue('[CloudExams] failed:', e);
                    setCloudStatus('error', '考试拉取失败');
                    return { success: false, message: e.message || String(e) };
                }
            })().finally(() => {
                delete this._cohortExamSyncTasks[cid];
                delete this._cohortExamSyncTaskOptions[cid];
            });

            return this._cohortExamSyncTasks[cid];
        },

        fetchAllCohortExams: async function (options = {}) {
            const hasSessionUser = !!(window.AuthState && typeof window.AuthState.hasActiveSession === 'function'
                ? window.AuthState.hasActiveSession(window.Auth && Auth.currentUser)
                : (window.Auth && Auth.currentUser));
            if (!hasSessionUser && !options.force) {
                return { success: false, skipped: true, message: '未登录，跳过自动拉取' };
            }
            const cid = normalizeCohortId(getCurrentCohortId());
            if (!cid) return;
            return this.fetchCohortExamsToLocal(cid, options);
        }
    });

    CloudManager.save = async function (options = {}) {
        const opts = options && typeof options === 'object' ? { ...options } : {};
        const background = Boolean(opts.background);
        const sourceLabel = String(opts.sourceLabel || '').trim() || (opts.mode === 'exam' ? 'exam-save' : 'workspace-save');
        window.__LAST_CLOUD_SAVE_ERROR__ = '';

        if (!(await this.ensureClientReady({ silent: background, timeoutMs: background ? 4000 : 8000 }))) {
            const message = '云端连接未就绪，请重新登录或稍后重试';
            window.__LAST_CLOUD_SAVE_ERROR__ = message;
            if (!background && window.UI && typeof window.UI.alert === 'function') {
                window.UI.alert(`同步失败: ${message}`);
            }
            setCloudStatus('error', '连接未就绪');
            return false;
        }

        const role = getCurrentUserRole();
        if (!['admin', 'director', 'grade_director'].includes(role)) {
            window.__LAST_CLOUD_SAVE_ERROR__ = `权限不足：当前角色 ${role || '未识别'} 不能同步云端`;
            safeToast('权限不足', 'warning');
            return false;
        }

        const mode = opts.mode === 'exam' ? 'exam' : 'workspace';
        let key = mode === 'exam'
            ? this.getKey()
            : (getWorkspaceSnapshotKey() || this.getKey());
        if (!key) {
            window.__LAST_CLOUD_SAVE_ERROR__ = mode === 'exam' ? '请先完善考试信息' : '请先选择届别';
            window.UI.alert(mode === 'exam' ? '请先完善考试信息' : '请先选择届别');
            return false;
        }

        try {
            setCloudStatus('syncing', background ? '后台同步' : '保存中');

            const ind1 = document.getElementById('dm_ind1_input');
            const ind2 = document.getElementById('dm_ind2_input');
            const highSchoolLineInput = document.getElementById('dm_high_school_line_input');
            if (typeof window.ensureSupportSysVars === 'function') window.ensureSupportSysVars();
            if (typeof window.setIndicatorState === 'function') {
                const currentIndicator = typeof window.readIndicatorState === 'function'
                    ? window.readIndicatorState()
                    : { ind1: '', ind2: '', highSchoolLine: '' };
                window.setIndicatorState({
                    ind1: readWorkspaceParamValue(ind1, currentIndicator.ind1),
                    ind2: readWorkspaceParamValue(ind2, currentIndicator.ind2),
                    highSchoolLine: readWorkspaceParamValue(highSchoolLineInput, currentIndicator.highSchoolLine)
                });
            }
            if (typeof window.setTargetsState === 'function') {
                window.setTargetsState((typeof ensureNormalizedTargets === 'function') ? ensureNormalizedTargets() : (window.TARGETS || {}));
            }
            if (typeof window.setSchoolAliasState === 'function') {
                window.setSchoolAliasState((typeof ensureSchoolAliasStore === 'function')
                    ? ensureSchoolAliasStore()
                    : (typeof window.readSchoolAliasState === 'function' ? window.readSchoolAliasState() : []));
            }

            let payload = typeof getCurrentSnapshotPayload === 'function' ? getCurrentSnapshotPayload() : {};
            if (mode === 'workspace') normalizeWorkspacePayload(payload);
            if (mode === 'exam') {
                key = String(opts.examKey || '').trim() || getCurrentExamIdFromPayload(payload) || String(window.CURRENT_EXAM_ID || '').trim() || key;
                const examShardPayload = buildExamShardPayload(payload, key, buildCurrentExamEntry(payload, key));
                if (examShardPayload) payload = examShardPayload;
            }

            const nowIso = new Date().toISOString();
            const currentMeta = readWorkspaceSyncMeta(key);
            let contentHash = '';
            if (mode === 'workspace') {
                // Workspace: always compute hash so both foreground and background saves
                // can skip the upload when the payload has not changed since last sync.
                contentHash = buildWorkspaceSplitUploadBundle(key, payload).contentHash;
            } else if (!background) {
                // Exam foreground: compute full-pack hash for dedup.
                contentHash = hashText(packPayload(payload));
            }
            // Exam background: skip hash computation — shard payloads can be very large
            // and background exam saves are rare (only triggered after import).

            const cacheWritten = await writeCachedWorkspaceSnapshot(key, payload);
            writeWorkspaceSyncMeta(key, {
                contentHash: contentHash || currentMeta.contentHash || '',
                pendingCloudSync: background ? true : Boolean(currentMeta.pendingCloudSync),
                pendingSyncSource: background ? sourceLabel : (currentMeta.pendingSyncSource || ''),
                currentProjectKey: key,
                currentExamId: payload?.CURRENT_EXAM_ID || '',
                lastLocalSaveAt: nowIso
            });

            if (mode === 'workspace') {
                syncWorkspaceState({
                    currentProjectKey: key,
                    currentExamId: payload?.CURRENT_EXAM_ID || ''
                });
            }

            if (!background && !opts.forceUpload && currentMeta.lastUploadedHash && currentMeta.lastUploadedHash === contentHash && !currentMeta.pendingCloudSync) {
                const syncedAt = currentMeta.lastSyncedAt || nowIso;
                writeWorkspaceSyncMeta(key, {
                    pendingCloudSync: false,
                    pendingSyncSource: '',
                    lastCloudError: '',
                    lastSyncedAt: syncedAt
                });
                dispatchWorkspaceSyncEvent('skipped', {
                    key,
                    mode,
                    sourceLabel,
                    syncedAt
                });
                if (typeof updateStatusPanel === 'function') updateStatusPanel();
                setCloudStatus('success', '已同步');
                return true;
            }

            const queueJob = {
                key,
                mode,
                sourceLabel,
                contentHash: contentHash || currentMeta.contentHash || '',
                queuedAt: nowIso,
                currentExamId: payload?.CURRENT_EXAM_ID || ''
            };
            if (!cacheWritten && payload && typeof payload === 'object' && !background && opts.forceUpload === true) {
                workspaceSyncInlinePayloads.set(key, payload);
            }
            if (!cacheWritten && mode === 'exam' && payload && typeof payload === 'object') {
                // Guard: only inline payload when it fits safely in localStorage.
                // A compact exam shard for ~5 000 rows is typically 1–2 MB serialized.
                // Storing two shards inline would exhaust the 5 MB per-origin limit.
                const INLINE_PAYLOAD_MAX_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
                try {
                    const serialized = JSON.stringify(payload);
                    if (serialized.length <= INLINE_PAYLOAD_MAX_BYTES) {
                        queueJob.inlinePayload = payload;
                    } else {
                        console.warn('[CloudSync] exam shard too large for inline queue storage — skipping inlinePayload fallback', {
                            key,
                            estimatedBytes: serialized.length
                        });
                    }
                } catch (_) {
                    // serialization failed (circular ref or similar) — skip inline payload
                }
            }
            queueWorkspaceSyncJob(key, queueJob);

            if (background) {
                if (typeof updateStatusPanel === 'function') updateStatusPanel();
                scheduleBackgroundQueueFlush(this);
                return true;
            }

            const flushOk = await this.flushWorkspaceSyncQueue({ targetKey: key, forceUpload: opts.forceUpload === true });
            if (!flushOk) {
                const nextMeta = readWorkspaceSyncMeta(key);
                const message = nextMeta.lastCloudError || '云端同步失败';
                window.__LAST_CLOUD_SAVE_ERROR__ = message;
                throw new Error(message);
            }

            if (typeof updateStatusPanel === 'function') updateStatusPanel();
            safeToast('云端同步成功', 'success');
            setCloudStatus('success', '已保存');
            window.__LAST_CLOUD_SAVE_ERROR__ = '';
            return true;
        } catch (error) {
            console.error('Cloud save error:', error);
            const message = error?.message || String(error);
            window.__LAST_CLOUD_SAVE_ERROR__ = message;
            if (!background) {
                window.UI.alert(`同步失败: ${message}`);
            }
            setCloudStatus('error', message ? String(message).slice(0, 24) : '保存失败');
            return false;
        }
    };

    CloudManager.flushWorkspaceSyncQueue = async function (options = {}) {
        const opts = options && typeof options === 'object' ? { ...options } : {};
        const targetKey = String(opts.targetKey || '').trim();
        // Depth guard: cap background promise chains so rapid autosaves cannot
        // accumulate an unbounded queue of pending flushWorkspaceSyncQueue calls.
        // Manual saves pass a targetKey and must still rerun after an active
        // background flush so the newly queued overwrite is uploaded.
        const MAX_FLUSH_DEPTH = 4;
        if (this._workspaceSyncFlushTask) {
            if (targetKey) {
                return this._workspaceSyncFlushTask.then(() => this.flushWorkspaceSyncQueue(opts));
            }
            const depth = Number(this._workspaceSyncFlushDepth) || 0;
            if (depth >= MAX_FLUSH_DEPTH) {
                return this._workspaceSyncFlushTask;
            }
            this._workspaceSyncFlushDepth = depth + 1;
            return this._workspaceSyncFlushTask.then(() => {
                this._workspaceSyncFlushDepth = Math.max(0, (Number(this._workspaceSyncFlushDepth) || 1) - 1);
                return this.flushWorkspaceSyncQueue(opts);
            });
        }

        this._workspaceSyncFlushTask = (async () => {
            let queue = readWorkspaceSyncQueue();
            const entries = Object.values(queue)
                .filter(item => item && typeof item === 'object' && String(item.key || '').trim())
                .sort((a, b) => {
                    const aKey = String(a?.key || '').trim();
                    const bKey = String(b?.key || '').trim();
                    if (targetKey && aKey === targetKey && bKey !== targetKey) return -1;
                    if (targetKey && bKey === targetKey && aKey !== targetKey) return 1;
                    return String(a.queuedAt || '').localeCompare(String(b.queuedAt || ''));
                });

            if (!entries.length) return !targetKey;
            if (!(await this.ensureClientReady({ silent: true, timeoutMs: 4000 }))) {
                const message = '云端连接未就绪，请重新登录或稍后重试';
                entries.forEach((job) => {
                    const cacheKey = String(job?.key || '').trim();
                    if (!cacheKey || (targetKey && cacheKey !== targetKey)) return;
                    writeWorkspaceSyncMeta(cacheKey, {
                        pendingCloudSync: true,
                        pendingSyncSource: String(job.sourceLabel || '').trim(),
                        lastCloudError: message,
                        lastFailedSyncAt: new Date().toISOString()
                    });
                    dispatchWorkspaceSyncEvent('error', {
                        key: cacheKey,
                        mode: job.mode || 'workspace',
                        sourceLabel: String(job.sourceLabel || '').trim(),
                        message
                    });
                });
                setCloudStatus('error', '连接未就绪');
                return false;
            }

            let targetOk = !targetKey;
            for (const job of entries) {
                const cacheKey = String(job.key || '').trim();
                if (!cacheKey) continue;

                const payload = await readCachedWorkspaceSnapshot(cacheKey)
                    || (workspaceSyncInlinePayloads.has(cacheKey) ? workspaceSyncInlinePayloads.get(cacheKey) : null)
                    || ((job.mode || 'workspace') === 'exam' && job.inlinePayload && typeof job.inlinePayload === 'object'
                        ? job.inlinePayload
                        : null);
                if (!payload) {
                    if (targetKey && cacheKey === targetKey) {
                        writeWorkspaceSyncMeta(cacheKey, {
                            pendingCloudSync: true,
                            pendingSyncSource: String(job.sourceLabel || '').trim(),
                            lastCloudError: '本地同步缓存不可用，请刷新后重试',
                            lastFailedSyncAt: new Date().toISOString()
                        });
                    }
                    delete queue[cacheKey];
                    writeWorkspaceSyncQueue(queue);
                    continue;
                }

                const uploadBundle = (job.mode || 'workspace') === 'workspace'
                    ? buildWorkspaceSplitUploadBundle(cacheKey, payload)
                    : null;
                const packedContent = uploadBundle ? '' : packPayload(payload);
                const contentHash = uploadBundle ? uploadBundle.contentHash : hashText(packedContent);
                const syncedAt = new Date().toISOString();
                const currentMeta = readWorkspaceSyncMeta(cacheKey);

                if (!opts.forceUpload && currentMeta.lastUploadedHash && currentMeta.lastUploadedHash === contentHash) {
                    delete queue[cacheKey];
                    workspaceSyncInlinePayloads.delete(cacheKey);
                    writeWorkspaceSyncQueue(queue);
                    writeWorkspaceSyncMeta(cacheKey, {
                        contentHash,
                        pendingCloudSync: false,
                        pendingSyncSource: '',
                        lastCloudError: '',
                        lastSyncedAt: currentMeta.lastSyncedAt || syncedAt,
                        currentProjectKey: cacheKey,
                        currentExamId: payload?.CURRENT_EXAM_ID || ''
                    });
                    if (job.mode === 'workspace') {
                        syncWorkspaceState({
                            currentProjectKey: cacheKey,
                            currentExamId: payload?.CURRENT_EXAM_ID || ''
                        });
                    }
                    dispatchWorkspaceSyncEvent('skipped', {
                        key: cacheKey,
                        mode: job.mode || 'workspace',
                        sourceLabel: String(job.sourceLabel || '').trim(),
                        syncedAt: currentMeta.lastSyncedAt || syncedAt
                    });
                    if (cacheKey === targetKey) targetOk = true;
                    continue;
                }

                try {
                    if (uploadBundle) {
                        await uploadWorkspaceBundle(uploadBundle, syncedAt);
                    } else {
                        const { error } = await upsertSystemDataRecord({
                            key: cacheKey,
                            content: packedContent,
                            updated_at: syncedAt
                        });
                        if (error) throw error;
                    }

                    delete queue[cacheKey];
                    writeWorkspaceSyncQueue(queue);
                    writeWorkspaceSyncMeta(cacheKey, {
                        contentHash,
                        lastUploadedHash: contentHash,
                        remoteUpdatedAt: syncedAt,
                        lastSyncedAt: syncedAt,
                        lastSyncSource: String(job.sourceLabel || '').trim(),
                        pendingCloudSync: false,
                        pendingSyncSource: '',
                        lastCloudError: '',
                        currentProjectKey: cacheKey,
                        currentExamId: payload?.CURRENT_EXAM_ID || ''
                    });

                    if (job.mode === 'workspace') {
                        syncWorkspaceState({
                            currentProjectKey: cacheKey,
                            currentExamId: payload?.CURRENT_EXAM_ID || ''
                        });
                    }
                    clearCohortExamMetaMemoryCache(
                        this,
                        payload?.CURRENT_COHORT_ID || payload?.cohortId || readWorkspaceCohortId()
                    );
                    localStorage.setItem('CLOUD_SYNC_AT', syncedAt);
                    if (typeof logAction === 'function') {
                        logAction('云端同步', `全量数据已同步：${cacheKey}`);
                    }
                    if (typeof updateStatusPanel === 'function') updateStatusPanel();
                    setCloudStatus('success', '已保存');
                    dispatchWorkspaceSyncEvent('success', {
                        key: cacheKey,
                        mode: job.mode || 'workspace',
                        sourceLabel: String(job.sourceLabel || '').trim(),
                        syncedAt
                    });
                    if (targetKey && cacheKey === targetKey) targetOk = true;
                } catch (error) {
                    console.error('[CloudSync] queue flush error:', error);
                    const message = error?.message || String(error);
                    writeWorkspaceSyncMeta(cacheKey, {
                        pendingCloudSync: true,
                        pendingSyncSource: String(job.sourceLabel || '').trim(),
                        lastCloudError: message,
                        lastFailedSyncAt: syncedAt
                    });
                    setCloudStatus('error', message ? String(message).slice(0, 24) : '同步失败');
                    dispatchWorkspaceSyncEvent('error', {
                        key: cacheKey,
                        mode: job.mode || 'workspace',
                        sourceLabel: String(job.sourceLabel || '').trim(),
                        message
                    });
                    if (targetKey && cacheKey === targetKey) targetOk = false;
                } finally {
                    if (!targetKey || cacheKey === targetKey) workspaceSyncInlinePayloads.delete(cacheKey);
                }
            }

            return targetOk;
        })().finally(() => {
            this._workspaceSyncFlushTask = null;
        });

        return this._workspaceSyncFlushTask;
    };

    CloudManager.load = async function () {
        let requestedKey = getWorkspaceSnapshotKey() || getCurrentProjectKey() || this.getKey();
        let cachedPayload = requestedKey ? await readCachedWorkspaceSnapshot(requestedKey) : null;
        let cachedMeta = requestedKey ? readWorkspaceSyncMeta(requestedKey) : {};
        let appliedCached = false;

        if (requestedKey && !workspaceKeyMatchesCurrentCohort(requestedKey)) {
            return false;
        }

        if (requestedKey && cachedPayload) {
            try {
                appliedCached = await applyCachedWorkspaceSnapshot(
                    requestedKey,
                    cachedPayload,
                    cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt || ''
                );
                if (cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt) {
                    markFullCloudSyncComplete(cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt);
                }
                setCloudStatus('syncing', '本地已就绪');
            } catch (error) {
                console.warn('[CloudLoad] apply cached snapshot failed:', error);
            }
        }

        if (requestedKey && cachedMeta.pendingCloudSync && !lastAppliedCachedNeedsIndicatorRefresh
            && await shouldDeferPendingWorkspaceFlush(this, requestedKey, cachedMeta)) {
            scheduleBackgroundQueueFlush(this);
            setCloudStatus('success', '本地已就绪');
            return true;
        }

        if (appliedCached) {
            scheduleWorkspaceRemoteRefresh(this, requestedKey, cachedMeta, {
                force: lastAppliedCachedNeedsIndicatorRefresh
            });
            setCloudStatus('success', '本地已就绪');
            return true;
        }

        if (!(await this.ensureClientReady({ silent: appliedCached }))) {
            return appliedCached;
        }

        let key = requestedKey;
        try {
            key = await resolveCloudSnapshotKey(key);
            if (key && !workspaceKeyMatchesCurrentCohort(key)) return appliedCached;
            if (key) syncWorkspaceState({ currentProjectKey: key });
        } catch (error) {
            logCloudRuntimeIssue('Cloud load key lookup error:', error);
            if (appliedCached) {
                setCloudStatus('success', '缓存可用');
                return true;
            }
            setCloudStatus('error', error?.message ? String(error.message).slice(0, 24) : '加载失败');
            return false;
        }

        if (!key) return appliedCached;

        if (key !== requestedKey) {
            requestedKey = key;
            if (!workspaceKeyMatchesCurrentCohort(key)) return appliedCached;
            cachedPayload = await readCachedWorkspaceSnapshot(key);
            cachedMeta = readWorkspaceSyncMeta(key);
            if (!appliedCached && cachedPayload) {
                try {
                    appliedCached = await applyCachedWorkspaceSnapshot(
                        key,
                        cachedPayload,
                        cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt || ''
                    );
                    if (cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt) {
                        markFullCloudSyncComplete(cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt);
                    }
                    setCloudStatus('syncing', '本地已就绪');
                } catch (error) {
                    console.warn('[CloudLoad] apply resolved cached snapshot failed:', error);
                }
            }
            if (cachedMeta.pendingCloudSync && !lastAppliedCachedNeedsIndicatorRefresh
                && await shouldDeferPendingWorkspaceFlush(this, key, cachedMeta)) {
                scheduleBackgroundQueueFlush(this);
                setCloudStatus('success', '本地已就绪');
                return true;
            }
            if (appliedCached) {
                scheduleWorkspaceRemoteRefresh(this, key, cachedMeta, {
                    force: lastAppliedCachedNeedsIndicatorRefresh
                });
                setCloudStatus('success', '本地已就绪');
                return true;
            }
        }

        try {
            if (!appliedCached) {
                const row = await fetchWorkspaceSnapshotRow(key);
                if (!row || !row.content) {
                    setCloudStatus('success', 'no cloud data');
                    return false;
                }

                const loaded = await fetchAndApplyWorkspaceSnapshot(this, key, row);
                if (!loaded) return false;

                if (typeof logAction === 'function') logAction('Cloud load', `Loaded workspace data: ${key}`);
                safeToast('Data synced locally', 'success');
                setCloudStatus('success', 'loaded');
                return true;
            }

            const remoteMeta = await fetchWorkspaceSnapshotMeta(key);
            if (!remoteMeta?.updated_at) {
                setCloudStatus('success', appliedCached ? '本地已就绪' : '暂无云端');
                return appliedCached;
            }

            const remoteTs = Date.parse(String(remoteMeta.updated_at || '')) || 0;
            const localTs = Date.parse(String(cachedMeta.remoteUpdatedAt || cachedMeta.lastSyncedAt || '')) || 0;
            const remoteIsNewer = remoteTs > (localTs + 1000);

            if (appliedCached && !remoteIsNewer) {
                const cohortId = normalizeCohortId(cachedPayload?.CURRENT_COHORT_ID || getCurrentCohortId());
                scheduleBackgroundCohortHistory(this, cohortId);
                setCloudStatus('success', '已最新');
                return true;
            }

            if (appliedCached && remoteIsNewer) {
                if (!this._workspaceRefreshTasks) this._workspaceRefreshTasks = {};
                if (!this._workspaceRefreshTasks[key]) {
                    this._workspaceRefreshTasks[key] = fetchWorkspaceSnapshotRow(key)
                        .then(row => fetchAndApplyWorkspaceSnapshot(this, key, row))
                        .finally(() => {
                            delete this._workspaceRefreshTasks[key];
                        });
                }
                this._workspaceRefreshTasks[key].catch((error) => {
                    console.warn('[CloudLoad] background refresh failed:', error);
                });
                setCloudStatus('success', '本地已就绪');
                return true;
            }

            const row = await fetchWorkspaceSnapshotRow(key);
            if (!row || !row.content) return appliedCached;

            const loaded = await fetchAndApplyWorkspaceSnapshot(this, key, row);
            if (!loaded) return appliedCached;

            if (typeof logAction === 'function') logAction('云端加载', `已加载全量数据：${key}`);
            safeToast('数据已同步到本地', 'success');
            setCloudStatus('success', '已拉取');
            return true;
        } catch (error) {
            logCloudRuntimeIssue('Cloud load error:', error);
            if (appliedCached) {
                setCloudStatus('success', '缓存可用');
                return true;
            }
            safeToast('加载失败', 'error');
            setCloudStatus('error', error?.message ? String(error.message).slice(0, 24) : '拉取失败');
            return false;
        }
    };

    const originalFetchCohortExamsToLocal = CloudManager.fetchCohortExamsToLocal;
    const originalWorkspaceLoad = CloudManager.load;

    async function runCohortExamSync(manager, cohortId, options = {}) {
        const nextOptions = options && typeof options === 'object' ? { ...options } : {};
        const background = Boolean(nextOptions.background);
        const run = async () => {
            const firstResult = await originalFetchCohortExamsToLocal.call(manager, cohortId, nextOptions);
            const message = String(firstResult?.message || '').toLowerCase();
            const transientFailure = firstResult?.success === false
                && /failed to fetch|network|timeout|abort|connection/.test(message);
            if (!transientFailure || nextOptions.retryAttempt === true) return firstResult;

            await new Promise(resolve => window.setTimeout(resolve, 400));
            return originalFetchCohortExamsToLocal.call(manager, cohortId, {
                ...nextOptions,
                force: true,
                retryAttempt: true
            });
        };
        if (!background) return run();

        const previousToast = window.UI && typeof window.UI.toast === 'function'
            ? window.UI.toast
            : null;
        const previousSetCloudSyncStatus = typeof window.setCloudSyncStatus === 'function'
            ? window.setCloudSyncStatus
            : null;

        if (window.UI && typeof window.UI.toast === 'function') {
            window.UI.toast = function () { };
        }
        if (typeof window.setCloudSyncStatus === 'function') {
            window.setCloudSyncStatus = function () { };
        }

        try {
            return await run();
        } finally {
            if (window.UI && previousToast) {
                window.UI.toast = previousToast;
            }
            if (previousSetCloudSyncStatus) {
                window.setCloudSyncStatus = previousSetCloudSyncStatus;
            }
        }
    }

    CloudManager.fetchCohortExamsToLocal = function (cohortId, options = {}) {
        return runCohortExamSync(this, cohortId, options);
    };

    CloudManager.load = async function () {
        const manager = this;
        const previousFetch = manager.fetchCohortExamsToLocal;

        manager.fetchCohortExamsToLocal = function (cohortId, options = {}) {
            scheduleBackgroundCloudTask(() => {
                runCohortExamSync(manager, cohortId, {
                    ...(options || {}),
                    background: true,
                    refreshSelectors: options.refreshSelectors === true
                }).catch((syncError) => {
                    console.warn('[CloudExams] background sync failed:', syncError);
                });
            }, 1800);
            return Promise.resolve({ success: true, queued: true, background: true });
        };

        try {
            return await originalWorkspaceLoad.call(manager);
        } finally {
            manager.fetchCohortExamsToLocal = previousFetch;
        }
    };

    window.addEventListener('DOMContentLoaded', () => {
        scheduleBackgroundCloudTask(() => {
            if (!Object.keys(readWorkspaceSyncQueue()).length) return;
            CloudManager.flushWorkspaceSyncQueue().catch((error) => {
                console.warn('[CloudSync] startup queue flush failed:', error);
            });
        }, 3500);
    });

    // Test-only surface: expose the save-side teaching-history bundler so unit
    // tests can verify behaviour without a live browser/cloud. Gated behind an
    // explicit test switch so it is NEVER present on a normal production visit
    // (schoolsystem.com.cn). Exposes read-only function references only — no
    // writable production state and no auto-execution.
    function shouldExposeCloudWorkspaceTestHooks() {
        try {
            if (window.__SCHOOL_SYSTEM_TEST_MODE__ === true) return true;
            if (window.localStorage && window.localStorage.getItem('SCHOOL_SYSTEM_TEST_HOOKS') === 'true') return true;
            const search = window.location && typeof window.location.search === 'string' ? window.location.search : '';
            if (/[?&]testHooks=1(?:&|$)/.test(search)) return true;
        } catch (_) { /* location/localStorage may be unavailable */ }
        return false;
    }
    if (shouldExposeCloudWorkspaceTestHooks()) {
        window.__CloudWorkspaceRuntimeTestHooks = {
            buildWorkspaceMetaPayload,
            protectGrade9SupportBeforeUpload,
            bundleCompatibleTeachingHistory,
            deriveBundleCurrentTeacherTermId,
            extractBundleTermYearGrade
        };
    }

    window.__CLOUD_WORKSPACE_RUNTIME_PATCHED__ = true;
})();
