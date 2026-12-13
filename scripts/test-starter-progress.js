// Exercise the real checklist with synthetic completion states, without signing in.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
    const browser = await chromium.launch({ channel: process.env.SMOKE_BROWSER_CHANNEL || 'chrome' });
    try {
        const page = await browser.newPage({ viewport: { width: 375, height: 720 } });
        const html = fs.readFileSync('src/index.html', 'utf8');
        const checklist = html.match(/<div class="starter-progress">[\s\S]*?<\/ul>/)[0];
        await page.setContent('<div id="starter-hub" class="section active">' + checklist + '</div>');
        await page.addStyleTag({ path: 'dist/' + fs.readdirSync('dist').find(f => /^style-.*\.css$/.test(f)) });
        await page.addScriptTag({ path: 'dist/assets/js/starter-status-runtime.js' });
        const tasks = page.locator('#starter-task-list .task-item');
        const count = await tasks.count();
        const update = n => tasks.evaluateAll((items, done) => {
            items.forEach((el, i) => el.classList.toggle('done', i < done));
            updateStarterProgress(items);
        }, n);
        await update(2);
        assert.equal(await page.locator('progress').evaluate(el => el.value), 2);
        await page.getByRole('button', { name: '只看待办' }).click();
        assert.equal(await page.locator('li:visible').count(), count - 2);
        await update(count);
        assert.equal(await page.locator('li:visible').count(), 0);
        assert.equal(await page.locator('output').innerText(), '全部完成');
        await page.getByRole('button', { name: '显示全部' }).press('Enter');
        assert.equal(await page.locator('li:visible').count(), count);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        console.log('Starter progress and filter recovery passed');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
