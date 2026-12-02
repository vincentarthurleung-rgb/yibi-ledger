# 一笔 · 私人小账本

手机优先的个人记账网站。GitHub 管理代码，Cloudflare Workers 提供网页和 API，D1 保存账单。支持收入/支出、分类、备注、编辑/删除、月份及关键词筛选、分类统计、预算、月度 CSV 和完整 JSON 备份/合并导入。

## 部署到自己的 Cloudflare

需要 Node.js 22+。在项目目录执行：

```sh
npm ci
npx wrangler login
npx wrangler d1 create yibi-ledger-db
```

把创建结果中的真实 `database_id` 填入 `wrangler.jsonc`，保留绑定名 `DB`。

在本机生成登录密码的哈希（终端输入可见，不要在公开屏幕下运行）：

```sh
npm run password
npx wrangler secret put LEDGER_PASSWORD_HASH
```

第二条命令提示时，粘贴上一条输出的 `盐:哈希` 整行。不要把密码或哈希提交到 GitHub。建议至少 12 位强密码。

```sh
npm run deploy
```

部署命令先把 schema 迁移应用到远程 D1，再发布 Worker。运行结束后使用 Wrangler 返回的实际 URL。不能把本项目当成纯静态 Pages 部署；API 需要 Worker 和 D1。

## GitHub 自动部署

Cloudflare 控制台 Workers & Pages → 创建 Worker → 导入此 GitHub 仓库：

- 安装：`npm ci`
- 构建：留空（本项目无需编译）
- 部署命令：`npm run deploy`
- 先创建 D1，并提交填好真实 database_id 的 wrangler.jsonc。
- 在 Worker 的 Settings → Variables and Secrets 中添加 Secret `LEDGER_PASSWORD_HASH`。
- 确认 D1 binding 的变量名为 `DB`。

也可以用 Wrangler 完成首次部署，再连接 GitHub Builds。账单存在 D1，不在 GitHub；重新发布网页不会清空账单。

## 本机开发和检查

```sh
npm ci
npx wrangler d1 migrations apply DB --local
```

创建不提交的 `.dev.vars`，写入本机生成的 `LEDGER_PASSWORD_HASH="盐:哈希"`，然后：

```sh
npm run dev
npm test
npx wrangler deploy --dry-run
```

测试使用隔离的本机 D1，覆盖鉴权、来源检查、金额/日期、幂等更新、账单增改删、预算和退出，不操作远程账单。

## 数据与使用边界

- 单个私人账本，所有知道账本密码的人共用同一份数据；尚未提供多人独立账号。
- 金额按人民币“分”存整数；日期按使用设备的本地日期。月度 CSV 导出当月全部账单。
- 保存收到后端确认后才显示成功；离线无法记账。没有浏览器本地账单缓存，不承诺离线保存。
- JSON 导入会合并账单，相同编号更新，预算保留当前值；中断可重试。最多 10000 条、5 MB。
- 手机浏览器可使用“添加到主屏幕”；这是网页应用，不是原生 Android 安装包。
- 登录有 IP 尝试次数限制，Cookie 使用 HttpOnly、Secure、SameSite=Strict；会话 7 天到期。
- 更换密码哈希后，若需立即撤销旧登录，请在 D1 控制台执行 `DELETE FROM sessions;`。
- 定期下载完整 JSON 备份。当前未对账单提供端到端加密，也未实现多人并发冲突处理。

## 首次上线验收

打开实际部署 URL，设置密码后登录，新增一笔账单，刷新确认，再在另一台设备登录核对同一条数据。确认编辑、删除、预算及导出正常。首次上线前账本应为空，不应出现演示账单。

## 手机配置密码

最新部署完成后，访问账本站点的 `/password-setup.html`，在浏览器内生成密码哈希。密码与生成过程均不上传服务器。将生成的完整值保存为 Cloudflare Production 的 Secret `LEDGER_PASSWORD_HASH`，然后部署该配置。使用自己设置的原密码登录账本，而不是哈希值。

若页面返回 404，请检查 Cloudflare GitHub 应用已授权本仓库，确认最新 main 提交已构建部署成功。

## 月度余额、存钱与每日额度

每月余额从零开始，按当月收入减支出计算。上月及更早月份的净结余自动计入“存钱”，不重复生成收入账单；历史月份超支抵扣存钱，不足部分单列为缺口。修改或删除历史记录后会重算，因此重复刷新不会重复结算。

每日额度 = max(0, 本月余额) ÷ 本月剩余天数（包含今天），精确到分并向下取整。未来日期的账单在其记录日期到达后才计入可用余额。按北京时间划分日期与月份；页面打开、重新显示以及跨午夜时会更新计算。无需手动填写月初余额或预算。

结算由 Cloudflare API 和前端共用同一个计算模块，基于 D1 中的收支记录生成；全部原始账单仍可导出与备份。首页点击“存钱”可以查看各月结算明细。

## 个人离线版

运行 `node scripts/build-local.mjs`，生成 `release/Yibi_Local.html`（不提交构建产物）。这是可下载的单文件离线网页，不是 Android APK 或鸿蒙 HAP 安装包；需要浏览器支持运行本地 HTML 和本机存储，具体手机须实测。

界面、样式和脚本全部内嵌，无外部网络依赖。移除云端登录和 API；使用 IndexedDB 保存个人账单，不支持时尝试 localStorage。存储不可用时会阻止保存并明确报错，不会假称保存成功。备份导入会先整体校验再原子合并；切换存储实现不会静默隐藏已有账本。

请固定使用同一浏览器与同一份文件。账单保存在浏览器数据区，不会写回 HTML；发送空白 HTML 给别人不会分享自己的账单。清理数据、卸载浏览器或更换设备前，请下载完整 JSON 备份，使用导入恢复。不要用无痕模式；部分聊天软件和文件管理器只会预览 HTML，不能作为应用使用。

此版本独立于云端账本，首次打开为空，不读取或修改 D1 账单。每日额度、月度余额和存钱规则与云端版相同。
