# juwp_shuati-and-richang

江西水利电力大学校园助手（JUWPHub）的**刷题**模块与日常工具集合。

- `web/` 刷题页本体（纯静态，双击 `index.html` 也能用）
- `hot/` 热更新源：`version.json` + 题库压缩包（App 启动时比对这里）
- 数据来自官方题库，构建产物由 `tools/` 下的脚本生成

## 一、直接预览刷题页

开启 GitHub Pages 后访问：

```
https://smart289.github.io/juwp_shuati-and-richang/web/
```

（Settings → Pages → Source: Deploy from a branch → `main` / `(root)`）

## 二、热更新怎么用

App 里「侧栏 → 帮助 → 检查更新」会拉这个地址：

```
https://smart289.github.io/juwp_shuati-and-richang/hot/version.json
```

`version.json` 结构：

```json
{
  "version": "202612082130",
  "url": "shuati-202612082130.zip",
  "sha256": "c5eb05b1…",
  "size": 2749921,
  "files": 141
}
```

更新题库时：

1. 本地跑 `node tools/make-hotupdate.js <新版本号>`，生成新的 zip + `version.json`
2. 把这两个文件覆盖到 `hot/`（旧的 zip 可以删）
3. 提交推送，等 Pages 发布（约 1 分钟）

App 下次打开刷题页就会拉新包。版本号必须变化，否则不会更新。

## 三、目录说明

| 目录 | 内容 | 谁在用 |
|---|---|---|
| `web/` | index.html / app.js / style.min.css / data/ / assets/ | 浏览器、Pages 预览 |
| `hot/` | version.json + shuati-*.zip | App 热更新 |
| `.nojekyll` | 关掉 Jekyll，避免下划线目录被忽略 | Pages |

## 四、体积

- `web/`：141 个文件，7.3 MB（不含 Python 运行时）
- `hot/*.zip`：2.6 MB

## 五、许可提醒

刷题页代码随 JUWPHub（GPL-3.0）一起分发时需按 GPL 开源；题库内容版权归原出处。
