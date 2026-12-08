# juwp_shuati-and-richang

江西水利电力大学校园助手 **JUWPHub** 的**刷题模块**发布仓库（含静态页面与热更新源）。

- 功能参考：微信小程序「江水小助手」
- 视觉参考：JUWPHub 原生界面（蓝白 / 圆角 14 / 细描边 / 无阴影）
- 许可证：GPL-3.0（JUWPHub 为 GPL-3.0 衍生作品，本模块同样开源）

---

## 1. 这个仓库里有什么

| 目录 | 内容 | 说明 |
|---|---|---|
| `web/` | 刷题页本体 | 纯静态 HTML/CSS/JS，无构建步骤；`web/index.html` 可直接打开 |
| `hot/` | 热更新源 | `version.json` + 题库 ZIP，App 启动后比对并下载 |
| `项目总结.md` | 项目总结 | 需求、实现、验证数据、遗留问题 |

页面能力：4 套题库 8198 题 / 929 套试卷；单选、判断、填空（多空）、操作题；考试、错题本、收藏、标记、统计、搜索；深色模式；离线 Python 判分。

---

## 2. 在线预览

GitHub Pages 开启后访问：

```
https://smart289.github.io/juwp_shuati-and-richang/web/
```

首次需在仓库 **Settings → Pages** 选择 `Deploy from a branch` → `main` → `/(root)`。

> 注意：直接用 `file://` 打开时，操作题的 Python 运行会失败（浏览器禁止 `fetch(file://)`）。
> 想在本机跑操作题，请用任意静态服务器，例如 `python -m http.server 8099`。

---

## 3. 目录结构（web/）

```
web/
├─ index.html            入口（含 file:// fetch 兼容垫片）
├─ app.js                全部页面与逻辑（约 160 KB）
├─ style.css / style.min.css
├─ version.txt           内置资源版本号（与 App 内 bundle.stamp 比对）
├─ data/
│  ├─ index.js           题库目录（<1 KB，首屏只加载它）
│  ├─ bank-python.js     按需加载：题、卷、知识点
│  ├─ bank-computer.js
│  ├─ bank-ai.js
│  ├─ bank-computer_basic.js
│  ├─ op-python.js       操作题源码/采分点
│  ├─ op-*.js
│  └─ img/               题图（webp 为主，共 129 张）
└─ vendor/pyodide/       Python 运行时（13.1 MB，不进热更包）
```

---

## 4. 热更新怎么用

App 内「检查更新」拉取：

```
https://smart289.github.io/juwp_shuati-and-richang/hot/version.json
```

`version.json` 结构：

```json
{
  "version": "202612090117",
  "url": "shuati-202612090117.zip",
  "sha256": "…",
  "size": 2749921,
  "files": 141
}
```

更新题库或页面：

```bash
# 1) 重新生成 hot/ 下的 zip 与 version.json
node tools/make-hotupdate.js

# 2) 提交并推送
git add hot && git commit -m "hot: 202612090117" && git push
```

App 侧行为：下载 → 校验 sha256 → 解压到 `staging` → 原子替换 `current` → 保留 `previous` 供回滚。

> 热更包**不含** `vendor/pyodide`；Python 运行时随 APK 走，首次启动从 assets 补到本地副本。

---

## 5. 版本与资源刷新规则（避免“源码新、手机旧”）

JUWPHub 里有两套版本标记，互不覆盖：

| 文件 | 写入方 | 用途 |
|---|---|---|
| `files/quiz/version.txt` | 热更新 | 记录热更下载的版本 |
| `files/quiz/bundle.stamp` | 安装包首次解压 | 记录**内置资源**版本 |

规则：`assets/shuati/version.txt` 与 `bundle.stamp` 不一致 → 重新解压内置资源并覆盖本地副本。
因此每次出 APK 只需更新 `assets/shuati/version.txt`，用户升级后一定看到新页面。

---

## 6. 如何在 App 里跑起来（JUWPHub 接入）

```
JUWPHub
└─ 侧边栏「刷题 · 题库」
   └─ SubpageActivity(SubpageScreen.QUIZ)
      └─ QuizWebScreen（Compose + WebView + WebViewAssetLoader）
```

关键点：

1. 页面必须通过 `WebViewAssetLoader` 以 `https://appassets.androidplatform.net` 提供，
   否则 Pyodide 的 `fetch()` 在 `file://` 下被拒绝，操作题「运行」会失败。
2. 加载顺序：本地副本存在且版本一致 → 读 `/quiz/current/index.html`；
   否则读内置 `/assets/shuati/index.html`（秒开，不等待解压）。
3. 返回键：Tab 根页退出并展开侧栏；二级页回上一级（JS `window.__onBack()` 决策）。
4. 唯一新增依赖：`androidx.webkit:webkit:1.12.1`。

---

## 7. 题库与数据

- 原始包：`https://tk.20070729.xyz/shuati/manifest.json`（JSTK 封装 + ChaCha20 解密）
- 构建脚本：`tools/fetch-banks.js` → `data-raw/*.json` → `tools/build-shuati-data.js` → `web/data/`
- 校验脚本：
  - `tools/audit-data.js`：题库完整性、题位缺失、答案合法性
  - `tools/audit-fidelity.js`：每库抽样 300 题与原始包逐字段比对，并校验题图可读

当前数据：

```
4 套题库 / 8198 题 / 929 套试卷 / 题位缺失 0
题图 129 张（webp 112 + jpg 17），合计 1.11 MB
```

---

## 8. 验收

```bash
node tools/smoke-test-shuati.js     # 20 条冒烟
node tools/check-css.js             # 检查用到的类是否都有样式
node tools/audit-data.js            # 题库完整性
node tools/audit-fidelity.js        # 抽样保真度
```

链路回归：本地起静态服务后打开 `_regress.html`（19 条）与 `_regress2.html`（14 条）。

最近一次结果：

```
冒烟 20/20 · 主链路 19/19 · 补充回归 14/14 · 题库审计通过
冷启动 1239 ms · 滑动 138 帧/1 卡顿帧 · JS 异常 0
```

---

## 9. 已知限制

- 发布包为 debug 签名；正式分发需自备 keystore 出 release APK
- 首页在“不滚动 + 保留四宫格 + 保留全部内容”三条约束下，底部约有 60 px 留白
- 热更服务器是 GitHub Pages，国内访问可能较慢，但不影响离线使用（下载失败会继续用本地副本）
