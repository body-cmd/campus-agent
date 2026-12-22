# Day 21 · 首页与广工学校页间距审计

用本机 design-systems Skill 加载[六套设计系统摘录](design-systems.md)。在 T3 浏览器检查中文默认首页 / 和 /campus/gdut，视口 1440×960、540×960，根字号 16px。读取可见 flex/grid 元素的计算样式，合并重复选择器。两页两档宽度均无横向溢出。只检查 gap，未调整页面。未展开的聊天界面、弹窗和其他语言不在范围内。

按共享规则 3 选 4px 基准。建议值对应 Fluent size40/80/120/160/200 和 Atlassian space.050/.100/.150/.200/.250。规则 1 用小间距组织同组元素，规则 2 给不同组留白，规则 5 在断点换档。下表单位均为 px，除末行外两种宽度相同。

| 页面 | 位置（static 下） | 现值 → 建议 | 理由 |
|---|---|---|---|
| 共享 | bento.css:9 · #board section | 13 → 12 | 规则 3，六张卡内部一致 |
| 共享 | bento.css:22 · #days 行距 | 3 → 4 | 规则 1，保留周行分组 |
| 首页 | index.html:34 · .brand | 12.8 → 12 | 规则 1，图文成组 |
| 首页 | ink-entry.css:26 · .front .masthead-actions | 18 → 16 | 规则 3，导航项同级 |
| 首页 | index.html:42 · .language-control | 5.6 → 4 | 规则 1，标签与控件靠近 |
| 首页 | ink-entry.css:32 · #entry .choose | 5 → 4 | 规则 1，选择与确认操作成组 |
| 学校 | planner.css:20 · .brand | 10.4 → 12 | 规则 1，与首页品牌一致 |
| 学校 | planner.css:23 · .masthead-tools 行距 | 7.2 → 8 | 规则 3，列距 12 保留，换行时才有行距 |
| 学校 | planner.css:22 · 页头 nav | 4.8 → 4 | 规则 1，同级链接 |
| 学校 | ink-entry.css:12 · .hub-header | 10 → 12 | 规则 2，分隔标题与操作 |
| 学校 | campus-hub.css:15 · .hub-eyebrow | 6.4 → 8 | 规则 6，圆点与文字可另做光学校准 |
| 学校 | school-atlas.css:3 · #school-profile nav | 10 → 12 | 规则 3，来源链接统一 |
| 学校 | campus-hub.css:91 · .hub-card-cta | 5.6 → 4 | 规则 6，仅有文字节点时无实际间隙，先确认图标 |
| 学校 540 | school-atlas.css:32 · #school-profile | 14 → 16 | 规则 5，950px 以下单列，桌面 24 保留 |

14 处为偏离所选基准的声明，不等同于 14 处可见缺陷。Fluent 对图标对齐允许 2、6、10，Atlassian 也有 6。若视觉复核后保留特例，应记录原因。共享卡片网格 16、卡头 8、费用分摊 12 和学校资源网格 20 均符合本次基准。首页实际导航间距由 .front 覆盖，未把被覆盖的 5px 重复计入。
