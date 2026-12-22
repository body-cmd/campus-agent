# Day 17 · 2026-12-22

新增面向公众的数据可信度透明页（`/trust`）与对应接口（`/campus/trust`），所有数字由产品实际读取的数据文件实时计算，避免文档与数据漂移。深度核实仍为 97/100（74 所两项齐全、14 所只核实图书馆时段、9 所只核实校历节点、3 所未核实），校园实拍 100/100（95 所本地存图），四语档案 100/100，档案来源 100/100（94 条来自公开百科，其余来自校方页面）。

## 3 所硬骨头重试结果

按“只收官方来源、不绕过 HTTP 412 / 登录墙、不关闭 TLS 校验、不拿旧版 FAQ 充数”的规则复查，三所仍诚实标注为未核实，且详情页不显示倒计时。明细已写入 `app/campus_unverified.json`，并同步展示在 `/trust` 页面。

| 学校 | 已尝试的官方入口与结果 | 结论 |
|---|---|---|
| 重庆大学 (`cqu`) | `jwc.cqu.edu.cn/xl.htm`、`office.cqu.edu.cn/info/1021/2967.htm`、`ugs.cqu.edu.cn/info/1003/2621.htm`、`study.cqu.edu.cn/zxxx/shfw/tsgdsy.htm` 均返回 HTTP 412（脚本验证）；`lib.cqu.edu.cn` 可打开但时段由脚本渲染；`www.cqu.edu.cn` 校历入口指向上述 412 页面 | 仍未核实 |
| 兰州大学 (`lzu`) | `www.lzu.edu.cn`、`jwc.lzu.edu.cn`、`lib.lzu.edu.cn`、`news.lzu.edu.cn` 均返回 HTTP 412（脚本验证）；检索仅见第三方转载摘要，无法在官方页面核对 | 仍未核实 |
| 中国农业大学 (`cau`) | `lib.cau.edu.cn` 开馆时间页（typeId=3445489）最后更新于 2022-01-18 且未区分学期/假期；`www.lib.cau.edu.cn`（typeId=3445486）TLS 证书校验失败，未关闭校验；`yt.cau.edu.cn/art/2026/7/7/art_43337_1121543.html` 无法连接（HTTP 000）；`news.cau.edu.cn` 首页无 2026-2027 校历或开馆时段公告；`jwc.cau.edu.cn` 校历入口跳转至需统一身份认证登录的 `one.cau.edu.cn` | 仍未核实 |

> 注：检索摘要曾出现第三方站点对上述高校寒假日期的转载或概括，因无法在官方页面直接核验，均未收录。

## 公开透明页（`/trust`）

- **后端**：新增 `app/trust.py`（`trust_report()`）与 `app/campus_unverified.json`；`app/main.py` 新增 `/trust` 页面路由与 `/campus/trust` API。
- **前端**：新增 `static/trust.html`、`static/trust.js`、`static/trust.css`，沿用纸墨风（`glass.css` / `ink-entry.css` / `school-atlas.css`），仅使用 `textContent` 渲染数据并给外部来源链接加 `rel="noopener"`。
- **导航接入**：首页（`static/index.html`，`chat-copy.js` 补齐 7 种语言 `trust` 文案）、高校目录（`static/schools.html`）、学校聚合页（`static/campus-hub.html`）均已接入 `/trust` 入口。
- **内容区块**：
  1. 覆盖一览：深度核实 97/100（74 两项 / 14 仅图书馆 / 9 仅校历 / 3 未核实）、校园实拍 100/100（95 本地）、四语档案 100/100、评测用例 60/60、档案来源 100/100（94 百科）。
  2. 判断规则：6 条（只收官方来源、读不到标未核实、冲突不收、推算不充数、写清范围、按当地时区计算）。
  3. 仍未核实的学校：列出重庆大学、兰州大学、中国农业大学的原因、已尝试入口与核对日期；并折叠列出 14 所仅核实图书馆时段、9 所仅核实校历节点的学校。
  4. 评测用例：引用 `eval/results/day17_multischool.json`（手写检索链与 LangChain 检索链原始 60 题均 60/60，52 条有目标网址的题中前三来源命中 49/52），并列出历次演进（Day 2 35/60 → Day 3 44/60 → Day 6 53/60 → Day 8 60/60）与局限说明。
  5. 逐校来源：100 所学校可按名称搜索、按核实状态筛选，每条时段、校历节点、闭馆公告、实拍与档案均附来源链接。
- **修复**：`static/trust.css` 为 `#partial` 增加 `margin: 16px 0 8px`，避免 `.atlas-note` 的负上边距贴紧未核实学校卡片底部边框。

## 截图与视觉检查

目录：`docs/screenshots/day17/`（Playwright 截取，全部 `scrollWidth == clientWidth`，无控制台报错）：

- `trust-1440.png`、`trust-540.png`、`trust-en-540.png`：数据可信度透明页（中/英，1440 与 540 均无横向溢出，已按修复后的间距重截）。
- `directory-1440.png`：高校目录页顶部新增“数据可信度”导航入口。
- `imperial-1440.png`、`imperial-540.png`：帝国理工（英文，校历倒计时、Abdus Salam 馆 24 小时常规时段、Wikimedia Commons 署名及导航入口）。
- `zju-1440.png`、`zju-540.png`：浙江大学（中文，寒假倒计时 2027-01-16、主馆 08:30–22:30、Wikimedia Commons 署名及导航入口）。

## 测试

新增 `tests/test_trust.py`（5 项）与 `tests/trust.test.mjs`（3 项），与既有跨午夜图书馆时段测试一并跑通。
