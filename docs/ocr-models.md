# 原版 OCR 与识别算法

截至本次开发提取的枫记经典服预设为 `mxdc`，version 14，layoutVersion 1。原站公开 JavaScript source map 的源代码经 TypeScript 转译保存于 `src/vendor/maple`；来源快照保留于开发目录 `.reference`，不进入部署产物。

## 模型与运行时

使用枫记所列的官方 TAR 推理包，不使用之前参考项目中的 RapidOCR ONNX 转换版。

| 部件 | 版本 / 模型 | 本地文件 |
|---|---|---|
| 检测模型 | PP-OCRv6_tiny_det | `public/models/detection.tar` |
| 识别模型 | PP-OCRv6_small_rec | `public/models/recognition.tar` |
| OCR SDK | PaddleOCR.js 0.4.2，原站补丁版 | `src/vendor/paddleocr/index.mjs` |
| ONNX Runtime Web | 1.29.0 | `public/runtime/ort-wasm-simd-threaded.jsep.*` |
| OpenCV.js | 4.10.0-release.1 | npm 锁定依赖，打包进入 Worker |

配置与原版一致：WASM、SIMD、单线程，检测和识别 batch size 均为 1。部署时模型与运行文件从本站加载，不上传截图。

| 文件 | SHA-256 |
|---|---|
| detection.tar | `ff6ab415b0a6e0c488550f2fb5d5046f1719848df220b2dc21b56402a65bc05d` |
| recognition.tar | `d267ab077a44a0eedb1ea8f8c542d263f211de8e9d7a029bf9fcfff7e5a88fb1` |
| JSEP mjs | `3d68fa7af88c48894d4b0c8629de12018ab73b77519bc0b05dc8d908ad82749f` |
| JSEP wasm | `db816fadbab47a755170c08f933961e231412ac17f5981f9a62e519708a44dea` |

`npm run build` 会校验上述资源的哈希。独立执行：`npm run verify:assets`。

官方模型地址：

```text
https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_tiny_det_onnx_infer.tar
https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_small_rec_onnx_infer.tar
```

## 保留的原版处理

- HUD 自动定位、布局验证、各指标 ROI、OCR 图像增强。
- EXP 数字校验、冲突确认、血蓝读数、等级、地图和职业确认。
- ReadingValidator、GameStateEngine、SessionEngine 及其经验、时间、连续性、升级与损失处理。
- BuffVisionEngine、BuffTracker、数字字形、时间序列估计、BuffSpeechQueue、同周期去重和证据过期暂停。
- PickupTracker、PickupTotals、拾取信息的行定位、文本与数字处理。
- 快捷栏定位、图标相似度、数量字形、QuantityConfirmation、ConsumptionLedger；按原版 BarMonitor 保留数字区域缓存、后缀残留、异常跳变和两张独立源帧 OCR 确认。
- AuxiliaryOcr 的紧急时限排序与空闲调度，以及 selectExperienceReadout 的显示、暂存和过期规则。
- VideoFrameSource、FrameScheduler、源帧身份、解码计数、后台心跳和 15 秒停滞检测。
- 拾取分组、bigint 估值、原版数量编辑闭包；编辑期间新增拾取继续累计。
- 聊天框定位、新消息解析与顺序、旅程曲线的导航和展示计算。

## Web 宿主适配

`src/vision` 负责 React 应用与原版算法之间的衔接，改动不涉及模型权重：

1. 原站 SDK 原本从 DOM canvas 读图；当前 Worker 已有 RGBA ImageData，直接交给 OpenCV，避免多次画布复制。
2. OpenCV 通过静态模块引入，等待 WASM 初始化，避免其非标准 thenable 对象在动态 import 下发生 Promise 同化。
3. OCR 在专用 Worker 中运行；提醒与帧处理、HUD 定位各自独立。原版 SDK 自建 Worker 已关闭，避免重复调度。OpenCV 打包为单个共享模块资源。
4. 原站模型下载和报告服务改为本站静态路径及有界本地诊断。js-yaml 使用兼容的安全修订版。
5. 共享事件采用原版默认 30 FPS，可选择 4 / 8 / 10 / 20 FPS。新增测谎、掉台、卷轴图像扫描独立限制为最多 4 FPS，掉线弹窗每秒最多检查一次；不降低拾取和聊天的事件帧频率。主 OCR 使用原版 default 性能配置，每秒处理一次，指标间隔为经验/金币 1 秒、HP/MP/地图 2 秒、等级 4 秒、职业 30 秒；高事件帧率不会增加主 OCR 调用频率。原版配置中的 captureFps=2 属于识别配置元数据，与事件帧率不同。始终只有一个在途帧，不积压。模型首次连接时加载，画布和 OpenCV 临时矩阵复用。
6. 暂停恢复保留原版经验校验检查点；快捷栏账本在会话边界断开基线，手动快捷格使用原版 120 维图标签名。拾取使用原版 PickupTotals 和 SessionMesos，保留 2400 ms 定位保持、360 ms 区域变化确认、800 ms 采样间断、紧凑通知栏修正、地图像素证据和两秒收尾。Worker 串行处理传入帧，不再复制原站为主线程回调准备的第二层帧队列。
7. 辅助 OCR 与主识别共享模型实例，在原版 onOcrIdle 回调调度，避免额外加载一套模型。暂停或结束时先等待主识别与当前辅助批次，阻止新辅助任务抢占模型，再在原版两秒总预算内清空已捕获拾取；超时保留缺口。渲染端仅接收数据，不传输像素诊断。
8. React 宿主使用 SpeechSynthesis 与 AudioContext 播放系统语音和 IndexedDB 中的自定义音频；原站 Manbo 云生成服务未接入。指定音色或音频不可用时显示错误，不切换来源。音频按原版限制为单文件 2 MB、10 秒，总库 20 MB；最多缓存 4 份解码结果。
9. 拾取账本仅在变化时发送到 UI；聊天保留有界记录和可见窗口，战利品详情关闭后卸载。页面闲置时不刷新记录时钟。断开共享会释放模型线程、帧回调和音频队列。

## 新增提醒

来源：`H:/nono/mxd-automation`。

- 测谎使用原模板、四分之一灰度图、多尺度匹配、中央搜索范围和五秒去重。
- 掉台沿用唯一黄点、地图变化检测和两次连续观测规则；需要校准小地图与安全高度。
- 卷轴沿用颜色容差、11×11 boxFilter、轮廓尺寸、卷边几何、描边以及 Canny / morphology 背包排除规则。
- 掉线先检测中央米黄色弹窗，小弹窗两倍插值，再使用共享 OCR 和完整连接失败短语；置信度门槛 0.7。

## 验收边界

已通过 84 项离线规则、原版会话统计、快捷栏绑定、拾取连续性、音频队列、共享竞态与帧调度测试。生产 CSP 下完成真实模型验证：EXP 448303 / 95.70%、HP 972 / 1380、MP 2945 / 2945、Lv.45、北部森林训练场Ⅲ；测谎模板约 0.961。手动绑定快捷栏确认 207 / 3059，改变绑定签名后旧数量清空。

1024 帧报告 `validation/recognition-sustained-2026-12-19.json`：两张图各 512 帧，中位耗时 56 / 54 ms，P95 69 / 67 ms。生命周期检查通过。模型释放后所观察的 Chrome 进程 Private Memory 从运行中的约 756 MB 降至约 125 MB；这是短时固定截图测试，不能代替长时间真实共享的内存验收。

分频后的 256 帧报告 `validation/recognition-cadence-2026-12-19.json` 中 12 项识别/会话检查全部通过；两张图帧耗时中位数 52 / 50 ms，P95 70 / 68 ms。此前 `recognition-audio-2026-12-19.json` 的系统语音检查只等待结束回调，不能证明播放已开始，已撤销这项通过结论。严格报告 `validation/audio-strict-2026-12-19.json` 记录了修复前的系统中文语音事件缺失；当前 `BuffPlayback` 在浏览器未触发 `onstart` 时观察 `speechSynthesis.speaking`，并以幂等方式发出开始回调。本机 `/validation.html` 的系统中文音色测试已收到一次 `started` 和一次 `completed`，4 项本地音频检查仍全部通过；`validation/audio-native-2026-12-19.json` 仍可作为直接调用浏览器原生 API 的历史诊断，不代表应用播放适配的结果。BUFF、消耗品、战利品编辑、聊天展示和角色状态隐藏恢复已接入；金币卡片关闭识别后的隐藏、旅程图键盘跨范围定位与焦点恢复、地图抽屉分组和筛选已接入；390px 布局的弹层与卡片边界已检查。

职业原图为“法师（冰，雷）”，OCR 得到“法师 雷)”，原版解析器拒绝，未猜测补字。通过正常页面确认目录来源后，已取得小册子公开技能目录 738 条并部署 730 张原始图标，分页、搜索、职业筛选与添加检查通过；8 条记录原始图标路径为空。拾取目录、NPC 单价和地图资料已经编译并接入；跨用户经验效率不适用于纯静态应用，详见 `catalog.md` 与 `validation/catalog-2026-12-19.md`。244 帧真实录像回放已完成：拾取初轮确认 217 金币、3 件野猪尖牙；4 FPS 复验和 10 FPS 对照均确认 217 金币、4 件野猪尖牙，但仍有歧义标记。聊天片段 15 条消息均从 reading 更新为 read，部分文字有 OCR 错字；仍未达到完整准确率验收，见 `validation/replay-2026-12-19.md`。长时间后台共享待验收，当前不能声明全链路 1:1 完成。
