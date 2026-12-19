# 枫记控制面板

React + TypeScript + Ant Design 静态站点。控制面板参考枫记，新增测谎、掉台、掉线和地面卷轴提醒。访问者在自己的电脑上选择游戏窗口，识别与统计在本机浏览器执行。

不包含广告赞助、伤害测试、游戏录制和远程分享。服务端只需要分发静态文件，不接收游戏画面。

## 运行

需要 Node.js 22，使用桌面版 Chrome 或 Edge。

```sh
npm ci --registry=https://registry.npmjs.org
npm run dev
```

开发地址：`http://localhost:5173`。其他电脑使用窗口共享需要 HTTPS。

```sh
npm run check
npm run build
```

`dist/` 是部署产物，项目提供 Docker + Caddy 自动 HTTPS 配置。部署位置待确定，操作见 [部署说明](docs/deployment.md)。

## 识别实现

- 原版 PP-OCRv6 tiny detection / small recognition 模型、PaddleOCR.js 补丁版、ONNX Runtime 1.29.0。
- 原版经典服预设、HUD 定位、数字预处理、经验校验、角色状态合并和会话统计。
- 原版 BUFF 图标、数字、时间追踪、提醒规则与语音队列；支持系统中文音色和本地自定义音频。
- 原版拾取行解析、事件账本、估值与编辑期间的增量累计；原版快捷栏定位、图标、数量识别与消耗修正。
- 原版帧调度、新帧去重、后台心跳和停滞检测；主 OCR 与事件采样分开，单模型、单在途帧。
- 同源技能目录 738 条、20,059 条物品目录和 7,242 张地图目录已随站点部署；技能支持搜索、职业筛选和分页，拾取识别使用本地名称、价格和地图掉落候选。
- 新提醒使用 `mxd-automation` 的模板与 OpenCV 判定规则。

来源、宿主适配及当前集成边界见 [OCR 与算法来源](docs/ocr-models.md)。

## 验证

`npm run check` 执行 TypeScript 检查与 84 项离线规则、统计、生命周期和调度测试。`/validation.html` 使用项目内截图运行真实浏览器模型，不需要窗口共享，不会操作游戏；也提供本地音频及系统语音检查（必须同时收到开始与完成事件）。`/ui-validation.html` 使用明确标注的固定数据检查界面与断点。这些入口只在开发和 `npm run build:validation` 的独立验证产物中存在。

真实浏览器已确认 EXP 448303 / 95.70%、HP 972 / 1380、MP 2945 / 2945、Lv.45、地图名称，以及手动绑定快捷栏 207 / 3059。生产构建的 1024 帧验证中位耗时 54–56 ms，P95 67–69 ms。报告在 `docs/validation/`。

当前机器的应用系统语音测试已收到开始与完成事件；播放适配在浏览器缺少 `onstart` 时会观察 `speechSynthesis.speaking`，并保证开始回调幂等。本地自定义音频 4 项检查通过。浏览器原生诊断按钮仍可能只返回结束事件，因此只用于记录浏览器差异，不作为应用播放路径的判断依据。职业截图尚未通过原版解析器；真实录像的 244 帧回放已完成：拾取初轮确认 217 金币、3 件野猪尖牙；带追踪的 4 FPS 复验和 10 FPS 对照均确认 217 金币、4 件野猪尖牙，与人工核对一致，但仍有歧义标记。聊天片段完成 15 条消息的读取，部分文字仍有 OCR 错字。详见 [回放验收](docs/validation/replay-2026-12-19.md)。完整 UI 的已观测区域与 390px / 1024px 断点已复核；长时间真实窗口共享、公网 HTTPS 和跨硬件性能仍需在实际部署环境验收，当前不把固定截图与本机验证扩大为全链路承诺。性能设计和验证范围见 [性能说明](docs/performance.md)。

连续帧验证入口为 `/replay-validation.html`。先用 Python + OpenCV 运行 `scripts/extract-replay-fixtures.py H:/nono/mxd-automation/record`，从已有录像提取 4 FPS 和原生 10 FPS 的原尺寸 PNG；生成帧仅进入独立验证构建。回放在本机进行，保留源录像、时间偏移和帧哈希，不操作游戏。
