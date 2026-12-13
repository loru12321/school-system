// Isolated browser regression with synthetic scores, no account or network required.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
    const browser = await chromium.launch({ channel: process.env.SMOKE_BROWSER_CHANNEL || 'chrome' });
    try {
        const page = await browser.newPage({ viewport: { width: 980, height: 600 } });
        const section = fs.readFileSync('src/index.html', 'utf8').match(/<section id="smDistribution"[\s\S]*?<\/section>/)[0];
        await page.setContent('<div id="student-overview" class="section card-box analysis-workspace active">' + section + '</div>');
        await page.addStyleTag({ path: 'dist/' + fs.readdirSync('dist').find(f => /^style-.*\.css$/.test(f)) });
        await page.addScriptTag({ path: 'dist/assets/js/student-overview-runtime.js' });
        await page.evaluate(() => {
            window.normalizeClass = String;
            window.SUBJECTS = ['数学', '语文'];
            const rawData = [0, 10, 20, 30, 30, 30, 38, 65, 80, null, ''].map(total =>
                ({ total, school: '甲校', class: '1', scores: { 数学: 75 } }));
            rawData.push({ total: 300, school: '乙校', class: '1' }, { total: 400, school: '甲校', class: '2' });
            smRenderDistribution({ rawData, context: { schoolValue: '甲校', classValue: '1', schoolText: '甲校', classText: '1 班' } });
        });
        const plot = page.locator('.sm-plot');
        const panel = page.locator('#smBandDetail');
        const bar = plot.locator('button').nth(3);
        assert.match(await page.locator('output').innerText(), /9 人/);
        assert.equal(await plot.locator('button').count(), 8);
        assert.equal(await plot.locator('button').last().getAttribute('aria-label'), '70 ≤ 分数 ≤ 80，1 人，占 11.1%');
        const width = (await plot.boundingBox()).width;
        await bar.click();
        assert.ok((await plot.boundingBox()).width < width);
        assert.match(await panel.innerText(), /4 人 · 占 44.4%/);
        assert.match(await panel.innerText(), /32.0 分/);
        assert.equal(await bar.getAttribute('aria-pressed'), 'true');
        assert.match(await panel.innerText(), /低于本段 3 人 · 高于本段 2 人/);
        const share = page.getByRole('button', {name:'显示分段占比'});
        await share.click();
        assert.equal(await bar.locator('span').first().innerText(), '44.4%');
        assert.ok(await panel.isVisible());
        await share.press('Escape');
        assert.ok(await bar.evaluate(el => document.activeElement === el));
        await share.click();
        assert.equal(await bar.locator('span').first().innerText(), '4');
        await bar.click();
        await panel.locator('button').click();
        assert.ok(await panel.isHidden());
        await page.setViewportSize({ width: 375, height: 650 });
        await page.evaluate(() => document.body.classList.add('dark-mode'));
        await plot.locator('button').last().click();
        assert.ok((await panel.boundingBox()).y > (await plot.boundingBox()).y);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.equal(await bar.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
        await page.selectOption('select', '数学');
        assert.ok(await panel.isHidden());
        assert.equal(await plot.locator('button').count(), 1);
        await page.selectOption('select', '语文');
        assert.equal(await plot.locator('button').count(), 0);
        console.log('Student score distribution passed');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
