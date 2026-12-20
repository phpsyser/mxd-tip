# 部署

这是静态前端：React + Ant Design，截图、OCR、图像匹配、统计和提醒均在访问者自己的浏览器内执行。服务器只分发页面、模型与 WASM，不接收游戏画面。

## 本地运行

需要 Node.js 22。

```powershell
npm ci --registry=https://registry.npmjs.org
npm run dev
```

访问 `http://localhost:5173`。本机 localhost 可使用窗口共享；其他电脑通过公网域名访问时必须启用 HTTPS。

## 生产构建

```powershell
npm run check
npm run build
npm run preview
```

构建产物是 `dist/`，包含原版模型、运行文件与静态目录。部署整个目录，保留 `/models`、`/runtime`、`/assets`、`/catalog` 路径，并以网站根路径提供。首次连接游戏窗口时加载模型；后续由浏览器缓存复用。不要把缺失的 `.wasm`、模型或目录请求重写成 `index.html`。

## Docker + Caddy

仓库提供唯一的一套自托管配置，Caddy 自动申请和续期 HTTPS 证书。

1. 将域名的 DNS 指向服务器。
2. 开放 TCP 80、443；UDP 443 用于 HTTP/3。
3. 复制 `.env.example` 为 `.env`，把 `SITE_ADDRESS` 改为真实域名。
4. 执行：

```sh
docker compose up -d --build
```

更新代码后再次执行同一条命令。证书保存在命名卷中。没有部署位置时无需运行这些步骤。

## 每台电脑的使用方式

用桌面 Chrome 或 Edge 打开 HTTPS 站点，点击「选择游戏窗口」，在浏览器弹窗中选择本机冒险岛窗口。首次加载模型后自动定位 HUD。需要时通过「识别校准」调整选区。

掉台提醒需要框选小地图地形，然后站在安全台面点击「校准台面」。换地图或窗口尺寸变化后重新校准。通知与音量在「提醒设置」调整。

系统通知需要先在提醒设置中开启并授予浏览器权限；可使用独立测试按钮验证。Windows 需允许 Chrome / Edge 发送通知，勿扰模式可能隐藏横幅。

Bark 在提醒设置内粘贴完整 HTTPS 推送链接、保存并启用。网页直接向对应服务的 `/push` 发起 JSON POST，密钥仅放在请求正文；服务必须允许当前站点跨域请求（POST、Content-Type）。官方 `api.day.app` 已验证支持跨域。自建服务若被浏览器拒绝，需配置服务端 CORS。Caddy 主页面 CSP 的 `connect-src` 已允许 HTTPS Bark 服务，OCR Worker 仍仅访问本机资源。测试按钮只在服务返回 HTTP 200 且业务 `code: 200` 后显示「服务已接受」，手机是否收到需实际确认。

浏览器必须保持运行，游戏窗口必须有新画面。关闭网页或停止窗口共享后无法继续监控。各电脑的选区、图标和偏好独立保存在本机 IndexedDB 中；没有跨设备账号或同步服务。

### 局域网提醒

在 A 电脑启动新版 nono 主控，允许局域网电脑访问 TCP 8766。监控、登录、下载、模型和更新使用 HTTPS 8765。HTTP 8766 仅提供健康检查、提醒服务标识和事件接收，不需要账号或签名，限可信局域网使用。

B 电脑在 GitHub Pages 的「提醒设置」中查找主控。可指定单个私有 IPv4 地址或一个私有 /24 网段。网页只请求该范围内的 `GET /v1/identity`，通过 `service=nono-alert`、协议版本和提醒能力确认设备。选择设备后，四类异常提醒直接发往其 `POST /v1/alerts`。网页核对本次请求回执，主控按来源和事件编号去重，IP 对应的设备发生变化时拒绝接收。画面、聊天和 Bark 密钥均不发送给主控。

主控允许的浏览器来源为 `https://phpsyser.github.io`。浏览器需支持并允许本地网络访问。若改用其他站点，需同步配置主控允许的站点来源和网页 CSP 的 `connect-src`，限制为实际主控的 HTTP 地址与端口。

## 交付验收

- HTTPS 页面、模型与 WASM 请求均成功，浏览器控制台无加载错误。
- 首次连接显示加载阶段，随后显示识别结果。
- 经验、HP/MP 与游戏中可见数字一致。
- 同一异常持续出现只触发一次；恢复后再次出现可重新提醒。
- 停止共享后识别停止，重新连接可以继续使用。

离线验证入口为 `/validation.html`，固定状态 UI 验证为 `/ui-validation.html`，连续录像帧验证为 `/replay-validation.html`（须先生成测试帧）。它们在开发服务器或 `npm run build:validation` 输出的 `dist-validation/` 中提供，`npm run build` 的 `dist/` 不包含这些入口。

已用 Caddy 2.11.9 在本机运行验证产物并执行真实 OCR。主页面 CSP 不允许 JavaScript eval；只有原版 Emscripten 运行所需的 OCR / 帧处理 Worker 响应允许 `unsafe-eval`。模型和 WASM 均走同源。Dockerfile 锁定同版 Caddy，容器本身尚未实际启动；公网 HTTPS 和跨电脑共享等待部署位置提供后验收。
