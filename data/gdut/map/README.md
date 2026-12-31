# 广工大学城地图数据

原始几何与业务记录分开维护。快照来自同目录 campus.overpassql，使用 OSM 基准时间命名。
经纬度按 WGS-84 经度、纬度排列。校区使用 relation/13970407 的全部外环和内环，
在 UTM 49N 米制坐标下外扩 200 米后裁切背景。校内完整建筑独立统计，周边建筑仅标记为 context。
道路保留步行限制、层级及桥隧标签。只给未经裁切的道路折线附原始 node_ids，
禁止用裁切端点推断通行关系。导航施工前仍需检查拓扑、门禁和现场通行情况。

## 首次构建与复核

在仓库根目录安装 requirements-dev.txt 后离线执行以下命令。生产应用无需安装地图编译依赖。

```sh
python scripts/build_gdut_map.py
python -m pytest -q tests/test_gdut_map.py
```

输出到 static/data/gdut-map/campus.<SHA-256 前 16 位>.geojson。
脚本不读取系统时间，不请求网络。新版本通过复核后再移除已不被页面引用的旧资源。
主建筑和部件共用 b 编号，部件仅在由唯一母建筑完整包含时关联。
e 为建筑出入口候选，g 为门禁候选（不一定是校门），p 为业务地点。
校内餐饮候选从 app/nearby_food.json 按真实边界筛选，仅 OSM 类型与对象号均相同才关联，
其余作为独立地点保留。分类沿用餐饮源分组，不作为地点是否在校内的判据。

OSM 门点仅为线索。初始仅在点恰好位于唯一建筑边界时关联，均未现场确认。
导航需主入口属于该建筑、入口已核实且有核查日期、建筑状态正常。
高度优先用米制 height，其次用 building:levels 乘类别层高，最后才读 overrides.json
中对应内部 ID 的 height_m 字段。人工值须同时记录依据与日期。无数据时 height_m 为 null，只绘制平面。

## 每学期开学前及专项更新

1. 新楼启用、校门变化或施工时也执行 python scripts/fetch_gdut_map.py。脚本禁止覆盖同日快照。
2. 核对响应完整性和 OSM 基准日期，更新 metadata.json 的 snapshot 和 snapshot_date。
3. 运行构建，按差异复核新增、移除和重绘对象。维护者在 buildings.json、entrances.json、places.json 手工更新映射。
   按前缀取历史最大编号递增，保留既有 ID。改名只向 aliases 追加名称，不改变 ID。
   删除时把 ID 登记到 metadata.json 的 retired_ids，永不复用。重绘时核对实体再改 osm_ref。
4. 核对新旧入口、母建筑、店铺、食堂与 OSM 引用，复查未命名对象和高度来源。
   若上游有真实变化，在 PR 中说明差异并更新基线测试，禁止为凑数量补数据。
5. 连跑两次构建比对摘要，执行完整测试，提交快照、业务记录及发布产物。
   地图接入后同步更新页面引用和 SW 版本。署名及发布前复核见 LICENSE-OSM.md。
