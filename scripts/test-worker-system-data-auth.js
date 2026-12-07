const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const root = path.resolve(__dirname, '..');

function prepareEsmWorkerModules() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-system-data-auth-'));
  const srcDir = path.join(root, 'src');
  for (const name of fs.readdirSync(srcDir)) {
    if (!name.endsWith('.js')) continue;
    const sourcePath = path.join(srcDir, name);
    const targetPath = path.join(tempDir, name.replace(/\.js$/, '.mjs'));
    const source = fs.readFileSync(sourcePath, 'utf8')
      .replace(/from '(\.\/[^']+)\.js'/g, "from '$1.mjs'");
    fs.writeFileSync(targetPath, source);
  }
  return tempDir;
}

function createD1Mock() {
  const rows = new Map();
  const calls = { batch: 0, run: 0, all: 0 };

  function statement(sql) {
    let bindings = [];
    return {
      bind(...values) {
        bindings = values;
        return this;
      },
      async all() {
        calls.all += 1;
        return {
          results: Array.from(rows.values()).map((row) => ({ ...row }))
        };
      },
      async run() {
        calls.run += 1;
        if (/DELETE FROM/i.test(sql)) {
          for (const key of bindings) rows.delete(key);
        }
        return { success: true };
      },
      _sql: sql,
      _bindings: () => bindings.slice()
    };
  }

  return {
    rows,
    calls,
    prepare: statement,
    async batch(statements) {
      calls.batch += 1;
      for (const stmt of statements) {
        const bindings = stmt._bindings();
        const key = bindings[0];
        rows.set(key, {
          key,
          content_text: bindings[1] || '',
          object_key: bindings[2] || '',
          created_at: bindings.length === 12 ? bindings[9] : new Date().toISOString(),
          updated_at: bindings.length === 12 ? bindings[10] : bindings[9],
          size_bytes: bindings.length === 12 ? bindings[11] : bindings[10]
        });
      }
      return [];
    }
  };
}

function makeRequest(method, url, token, body) {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  return new Request(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

async function json(response) {
  return response.json();
}

async function run() {
  const tempDir = prepareEsmWorkerModules();
  const [{ handleSystemDataProxy }, { signLocalSession }] = await Promise.all([
    import(pathToFileURL(path.join(tempDir, 'worker-system-data.mjs')).href),
    import(pathToFileURL(path.join(tempDir, 'worker-crypto.mjs')).href)
  ]);

  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const env = {
      APP_SESSION_SECRET: 'test-secret',
      CLOUD_SYSTEM_DATA_MODE: 'primary',
      CLOUD_SYSTEM_DATA_DB: createD1Mock()
    };
    const now = Math.floor(Date.now() / 1000);
    const adminToken = await signLocalSession(env, { username: 'admin', roles: ['admin'], exp: now + 3600 });
    const directorToken = await signLocalSession(env, { username: 'director', roles: ['director'], school: 'A校', exp: now + 3600 });
    const gradeDirectorToken = await signLocalSession(env, { username: 'grade-director', roles: ['grade_director'], school: 'A校', exp: now + 3600 });
    const teacherToken = await signLocalSession(env, { username: 'teacher', roles: ['teacher'], school: 'A校', exp: now + 3600 });
    const expiredToken = await signLocalSession(env, { username: 'old', roles: ['admin'], exp: now - 1 });
    const baseUrl = 'https://schoolsystem.com.cn/sb/rest/v1/system_data';

    let response = await handleSystemDataProxy(makeRequest('GET', baseUrl, '', undefined), env, new URL(baseUrl));
    assert.strictEqual(response.status, 401, 'GET without token should require app session');

    const proxyEnv = {
      APP_SESSION_SECRET: 'test-secret',
      CLOUD_SYSTEM_DATA_MODE: 'supabase',
      SUPABASE_ORIGIN: 'https://example.supabase.co',
      SUPABASE_REST_API_KEY: 'anon-key'
    };
    fetchCount = 0;
    response = await handleSystemDataProxy(makeRequest('GET', baseUrl, '', undefined), proxyEnv, new URL(baseUrl));
    assert.strictEqual(response.status, 401, 'proxy-mode GET without token should be blocked before upstream fetch');
    assert.strictEqual(fetchCount, 0, 'unauthenticated proxy-mode requests must not reach upstream');

    response = await handleSystemDataProxy(makeRequest('GET', baseUrl, expiredToken, undefined), env, new URL(baseUrl));
    assert.strictEqual(response.status, 401, 'expired app session should be rejected');

    response = await handleSystemDataProxy(makeRequest('GET', baseUrl, directorToken, undefined), env, new URL(baseUrl));
    assert.strictEqual(response.status, 200, 'director GET should retain the leadership analytics read path');
    assert.deepStrictEqual(await json(response), [], 'leadership read should keep the existing packed archive response shape');

    const manyKeys = Array.from({ length: 101 }, (_, index) => `key.eq.EXAM_${index}`).join(',');
    const oversizedUrl = `${baseUrl}?select=key&or=(${manyKeys})`;
    response = await handleSystemDataProxy(makeRequest('GET', oversizedUrl, directorToken, undefined), env, new URL(oversizedUrl));
    assert.strictEqual(response.status, 400, 'an or= filter beyond the binding limit is a client error, not a 500');
    assert.strictEqual((await json(response)).error, 'SYSTEM_DATA_FILTER_TOO_LARGE');
    const boundedKeys = Array.from({ length: 100 }, (_, index) => `key.eq.EXAM_${index}`).join(',');
    const bareUrl = `${baseUrl}?select=key&or=${manyKeys}`;
    response = await handleSystemDataProxy(makeRequest('GET', bareUrl, directorToken, undefined), env, new URL(bareUrl));
    assert.strictEqual(response.status, 400, 'the bare or= form used by the in-house client is capped too');
    const boundedUrl = `${baseUrl}?select=key&or=(${boundedKeys})`;
    response = await handleSystemDataProxy(makeRequest('GET', boundedUrl, directorToken, undefined), env, new URL(boundedUrl));
    assert.strictEqual(response.status, 200, 'filters within the limit keep working');

    const metadataUrl = `${baseUrl}?select=key,updated_at`;
    response = await handleSystemDataProxy(makeRequest('GET', metadataUrl, directorToken, undefined), env, new URL(metadataUrl));
    assert.strictEqual(response.status, 200);
    const clientCacheControl = response.headers.get('Cache-Control') || '';
    assert.ok(/\bprivate\b/.test(clientCacheControl) && !/\bpublic\b/.test(clientCacheControl),
      `signed-in score data must not be marked publicly cacheable (got "${clientCacheControl}")`);

    response = await handleSystemDataProxy(makeRequest('GET', baseUrl, gradeDirectorToken, undefined), env, new URL(baseUrl));
    assert.strictEqual(response.status, 200, 'grade director GET should retain the scoped analytics read path');

    const parentToken = await signLocalSession(env, { username: 'student1', roles: ['parent'], school: 'A校', class_name: '8.1', exp: now + 3600 });

    response = await handleSystemDataProxy(makeRequest('GET', baseUrl, teacherToken, undefined), env, new URL(baseUrl));
    assert.strictEqual(response.status, 200, 'teacher GET should succeed with school-scope redaction for own-school analytics');

    response = await handleSystemDataProxy(makeRequest('GET', baseUrl, parentToken, undefined), env, new URL(baseUrl));
    assert.strictEqual(response.status, 403, 'parent GET must not expose packed cohort archives');
    assert.strictEqual((await json(response)).error, 'INSUFFICIENT_ROLE');

    response = await handleSystemDataProxy(
      makeRequest('POST', baseUrl, teacherToken, { key: 'cohort::2022', content: '{}' }),
      env,
      new URL(baseUrl)
    );
    assert.strictEqual(response.status, 403, 'teacher writes should be blocked');
    assert.strictEqual((await json(response)).error, 'INSUFFICIENT_ROLE');

    response = await handleSystemDataProxy(
      makeRequest('POST', baseUrl, directorToken, { key: 'GLOBAL_CONFIG', content: '{}' }),
      env,
      new URL(baseUrl)
    );
    assert.strictEqual(response.status, 403, 'non-admin generic/global writes should be blocked');
    assert.strictEqual((await json(response)).error, 'INSUFFICIENT_ROLE');

    response = await handleSystemDataProxy(
      makeRequest('POST', baseUrl, directorToken, { key: 'cohort::2022', content: '{"ok":true}' }),
      env,
      new URL(baseUrl)
    );
    assert.strictEqual(response.status, 403, 'director writes must not mutate packed cohort archives');
    assert.strictEqual((await json(response)).error, 'INSUFFICIENT_ROLE');

    response = await handleSystemDataProxy(
      makeRequest('POST', baseUrl, adminToken, { key: 'GLOBAL_CONFIG', content: '{}' }),
      env,
      new URL(baseUrl)
    );
    assert.strictEqual(response.status, 201, 'admin global writes should remain allowed');

    response = await handleSystemDataProxy(
      makeRequest('DELETE', `${baseUrl}?key=eq.cohort::2022`, teacherToken, undefined),
      env,
      new URL(`${baseUrl}?key=eq.cohort::2022`)
    );
    assert.strictEqual(response.status, 403, 'teacher delete should be blocked');
    assert.strictEqual((await json(response)).error, 'INSUFFICIENT_ROLE');

    response = await handleSystemDataProxy(
      makeRequest('DELETE', `${baseUrl}?key=eq.GLOBAL_CONFIG`, directorToken, undefined),
      env,
      new URL(`${baseUrl}?key=eq.GLOBAL_CONFIG`)
    );
    assert.strictEqual(response.status, 403, 'director global delete should be blocked');
    assert.strictEqual((await json(response)).error, 'INSUFFICIENT_ROLE');

    response = await handleSystemDataProxy(
      makeRequest('DELETE', `${baseUrl}?key=eq.cohort::2022`, directorToken, undefined),
      env,
      new URL(`${baseUrl}?key=eq.cohort::2022`)
    );
    assert.strictEqual(response.status, 403, 'director deletes must not mutate packed cohort archives');
    assert.strictEqual((await json(response)).error, 'INSUFFICIENT_ROLE');

    response = await handleSystemDataProxy(
      makeRequest('DELETE', `${baseUrl}?key=like.cohort%`, directorToken, undefined),
      env,
      new URL(`${baseUrl}?key=like.cohort%`)
    );
    assert.strictEqual(response.status, 400, 'unsupported delete filters should remain invalid before any archive mutation');
    assert.strictEqual((await json(response)).error, 'SYSTEM_DATA_DELETE_FILTER_MISSING');

    console.log('worker system_data auth tests passed');
  } finally {
    globalThis.fetch = originalFetch;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
