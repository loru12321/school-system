// 登录类脚本默认访问生产站点，所以口令只能来自环境变量，绝不提供默认值。
function requireSmokePassword(env = process.env) {
    const password = String(env.SMOKE_PASS || '').trim();
    if (!password) {
        throw new Error('SMOKE_PASS is required: set it in the environment (GitHub Actions: repository secret SMOKE_PASS). There is no default password.');
    }
    return password;
}

module.exports = { requireSmokePassword };
