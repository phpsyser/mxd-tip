# 图标目录数据

选择器采用与原站相同的技能 / 道具分类、关键词搜索、职业过滤和每页 20 条结果。2026-12-19 通过原站正常页面确认目录可用，其图标来自小册子 `https://mxdc.dvg.cn`。该站公开目录无需登录，技能 738 条、物品 20,059 条、地图 7,242 条；来源页面和原始响应保存在 `.reference/booklet/`。技能目录与 730 张 PNG、物品目录与 20,021 张 PNG 已接入并通过解码校验；8 条技能和 38 条物品的原始图标路径为空。地图索引、怪物图标与详情已编译为同源静态文件，详见 [验收记录](validation/catalog-2026-12-19.md)。

为保持纯静态部署，已预留同源目录文件。数据只在首次打开对应选择器时读取，搜索、筛选和分页在本地完成。图标按需加载，选中后转换为本地图像并保存到 IndexedDB。

`scripts/sync-catalog.ps1 data` 获取公开目录快照，每两秒最多请求一页，已保存的页面不会再次下载。遇到 HTTP 错误即停止，保留已取得的页面。随后按类别执行：

```powershell
node scripts/compile-catalog.mjs skills --prepare
./scripts/sync-catalog.ps1 images -Selection skills
node scripts/compile-catalog.mjs skills
```

道具类别使用 `items`。编译器只有在全部指定图标通过 PNG 解码后才写入目录，同时保存每个资源的 SHA-256、尺寸和来源；不在应用运行时访问第三方接口。原始目录未提供图标的条目保留为 `icon: null` 并明确禁用，不生成替代图标。

目录输出为 `public/catalog/skills.json` 与 `public/catalog/items.json`。两者使用相同格式：

```json
{
  "version": 1,
  "items": [
    {
      "key": "目录内唯一键",
      "id": "来源中的唯一编号",
      "name": "名称",
      "icon": "/catalog/icons/编号.png",
      "category": "分类",
      "description": "说明",
      "jobId": "技能所属职业编号",
      "jobName": "职业名称"
    }
  ]
}
```

道具无需 `jobId` 和 `jobName`。技能编号 1000 同时对应「蜗牛投掷术」与「初心者」，因此技能键为 `jobId-id`，道具键为 `id`；展示与搜索仍保留原始编号。图标文件必须一起放在本站。

公开来源是小册子页面使用的 `/api/skill-list.php`、`/api/item_list.php` 和 `/api/map-list.php`。没有使用枫记部署时的 API 凭据。

## 地图资料

地图卡片与详情抽屉读取同源静态资料，地图名称使用 NFKC 统一罗马数字和全角字符，不做相似地名猜测。存在同名地图时需要在卡片中选择。只有识别到地图名称后才加载索引；详情按地图懒加载，内存最多保留 16 份。

`public/catalog/maps.json` 格式：`{ "version": 1, "items": MapInfo[] }`。
`MapInfo` 字段：`id`、`name`、`street`、`image`（同源路径或 `null`）、`town`、`npcCount`、`spawnCount`、`minLevel`、`maxLevel`、`monsters`。来源中没有小地图图片的记录显示原版城镇卷轴空态图标。
怪物字段：`id`、`name`、`level`、`spawnCount`、`icon`，可选 `exp`、`tooltip: { title, lines }`。

`public/catalog/maps/<id>.json` 格式：`{ "version": 1, "mapId": number, "monsters": Monster[], "drops": Drop[] }`。
掉落字段：`id`、`name`、`category`（`equipment` 或 `scroll`）、`icon`（可为 `null`）、`tooltip: { title, lines }`；可选 `sellPrice`、`sources: [{ monsterId, monsterName, dropRate, confirmed }]`。详情可按怪物筛选掉落。来源的「待确认」标记保留在提示中。完全相同的源记录去重，不同掉落率保留为不同来源记录。图片必须随目录部署在本站。

地图维护命令：

```powershell
node scripts/compile-maps.mjs --prepare
./scripts/sync-catalog.ps1 images -Selection maps
./scripts/sync-catalog.ps1 monsters
node scripts/compile-maps.mjs
```

怪物详情按唯一编号抓取；同一怪物被多张地图引用时不重复下载。每个页面校验编号、等级、公布的掉落条目总数；HTML 只在离线编译阶段解析，不执行其中脚本。`--check-cached` 仅验证已经取得的页面，不发布不完整地图目录。

## 拾取识别目录

`node scripts/compile-pickup-items.mjs` 从相同快照生成 `pickup-items.json`，包含 20,059 个编号、名称、英文别名（源数据存在时）、NPC 售价以及图标可用状态。不可出售条目的价格为 `null`。`vendor-pickup-catalog.mjs` 提取原版 `pickupCatalog`、`keyName`、`oneLetter` 函数，保留匹配、别名、片段、地图确认和字形验证规则；本地适配只替换数据传输与价格/图标元数据读取。

目录在 Worker 首次需要时读取一次，查询最多缓存 128 项；地图名称使用较小的 `map-names.json`，完整掉落候选按地图读取 `map-drops/<id>.json`，最多缓存 16 张地图。静态数据已经完整取得，无需原版网络 API 的三页查询上限。

拾取候选包含材料、药水等全部已核验掉落；地图卡片仅显示装备和 204 类装备卷轴。来源标记「待确认」的旧资料不作为名称校正证据。若掉落引用了来源物品目录中不存在的编号，对应地图表明确标记 `complete: false`；原版匹配器报告 `incomplete-page`，不使用其部分候选推断唯一物品。UI 保留来源名称及资料缺失提示，不伪造价格或图标。

参考经验效率来自原站服务端聚合数据，纯静态应用无法自行获得其跨用户样本；当前显示「暂无参考效率」，未生成虚构效率数据。
