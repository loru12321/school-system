async function selectSmokeLoginCohort(page, requestedYear = process.env.SMOKE_COHORT_YEAR || '') {
    const active = page.locator('#login-cohort-select');
    if (!(await active.isVisible())) return;

    const activeYears = await active.locator('option').evaluateAll(
        (options) => options.map((option) => option.value).filter(Boolean)
    );
    if (activeYears.includes(requestedYear)) {
        await active.selectOption(requestedYear);
        return;
    }

    const graduate = page.locator('#login-graduate-cohort-select');
    if (requestedYear && await graduate.isVisible()) {
        const graduateYears = await graduate.locator('option').evaluateAll(
            (options) => options.map((option) => option.value)
        );
        if (graduateYears.includes(requestedYear)) {
            await graduate.selectOption(requestedYear);
            await page.locator('#login-graduate-cohort-button').click();
            return;
        }
    }

    if (activeYears.length) await active.selectOption(activeYears[0]);
}

module.exports = { selectSmokeLoginCohort };
