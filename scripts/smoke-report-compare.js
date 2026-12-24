const { requireSmokePassword } = require('./smoke-credentials');
const { selectSmokeLoginCohort } = require('./select-smoke-login-cohort');
try {
    require.resolve('playwright');
} catch (e) {
    console.error('playwright is required for smoke-report-compare. Run: npm install --no-save playwright');
    process.exit(1);
}

const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1800 } });
    const baseUrl = process.env.SMOKE_URL || 'https://schoolsystem.com.cn/';
    const user = process.env.SMOKE_USER || 'admin';
    const pass = requireSmokePassword();

    await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });
    await page.fill('#login-user', user);
    await page.fill('#login-pass', pass);
    await selectSmokeLoginCohort(page);
    // 登录按钮此前靠内联 onclick 定位，内联事件收敛为声明式绑定后该选择器失效
    // （本脚本不在 CI 工作流里，所以一直没暴露）。改用与其他 smoke 一致的 id 选择器。
    await page.click('#login-submit-button');
    await page.waitForTimeout(10000);

    const result = await page.evaluate(async () => {
        const cohortId = localStorage.getItem('CURRENT_COHORT_ID') || window.CURRENT_COHORT_ID || '';
        const fetchRes = await window.CloudManager.fetchCohortExamsToLocal(cohortId);
        if (typeof window.switchTab === 'function') window.switchTab('report-generator');
        await new Promise(resolve => setTimeout(resolve, 1200));
        if (typeof window.updateReportCompareExamSelects === 'function') window.updateReportCompareExamSelects();

        const schools = Object.keys(window.SCHOOLS || {});
        const school = schools[0];
        const student = window.SCHOOLS?.[school]?.students?.[0] || null;
        return {
            cohortId,
            fetchRes,
            compareExamCount: typeof window.listAvailableExamsForCompare === 'function'
                ? window.listAvailableExamsForCompare().length
                : -1,
            sampleStudent: student ? { school, name: student.name, class: student.class } : null
        };
    });

    console.log(JSON.stringify(result, null, 2));
    await browser.close();
})();
