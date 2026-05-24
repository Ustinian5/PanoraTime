# 全景拾光 PanoraTime

基于 360° 全景照片的 AI 智能取景与生活记录原型。项目无账号、数据库或云存储，核心闭环是：导入全景图、调用 Seedream 4.0 从全景图中寻找最美视角，并输出自然透视的普通平面图。

## 运行

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:5173/`。该命令会同时启动本地 AI 后端和 Vite 前端。

如果要分开启动：

```bash
npm run server
npm run dev:web
```

## 环境变量

复制 `.env.example` 为 `.env`，填入：

```bash
ARK_API_KEY=your-ark-api-key
ARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
ARK_MODEL=doubao-seedream-4-0-250828
```

API Key 只在本地 Node 后端读取，不会暴露给浏览器。

也支持 OpenAI：

```bash
OPENAI_API_KEY=sk-your-api-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4.1-mini
```

如果 `.env` 中同时存在 `ARK_*` 和 `OPENAI_*`，系统优先使用 `ARK_*`。推荐接入火山 Ark 时使用 `ARK_API_KEY` 和 `ARK_MODEL`。为了兼容旧配置，如果你已经把 Ark Key 写在 `OPENAI_API_KEY`，且 `OPENAI_MODEL` 是 `doubao` 或 `seedream` 模型名，系统也会自动按 Ark 处理。

当前核心功能会调用 Ark 的 Seedream 图像生成接口：`POST https://ark.cn-beijing.volces.com/api/v3/images/generations`。前端会把 360 全景图压缩成 JPEG data URL，后端把它作为 `image` 传给 `doubao-seedream-4-0-250828`，并要求模型生成 16:9、自然透视、无鱼眼畸变的最美视角平面图。

也可以在页面中的“本地配置真实多模态模型”面板里输入 Key 并保存。该操作只会写入当前项目目录的 `.env`，用于本地 Demo。

## 功能

- 上传本地 360° 全景图或使用内置 Demo 全景图
- 兼容影石/Insta360 常见 2:1 等距柱状 JPG/PNG 导出图
- 拖动浏览 360° 全景空间
- 调用 Seedream 4.0 从全景图中生成最美视角平面图
- 输出并下载推荐视角对应的 1280x720 平面图
- 生成朋友圈/小红书风格分享卡片
- 下载分享卡片 PNG

## 验证

```bash
npm test -- --run
npm run build
npm run verify:server
npm run verify:render
npm run verify:real-ai
```

`verify-render` 会拦截本地 Seedream 接口，用结构化响应验证前端是否向后端发送全景图，并展示 1280x720 平面输出。真实 Seedream 生成需要 `.env` 中配置有效 `ARK_API_KEY`。
`verify-real-ai` 不拦截接口；只有配置真实 API Key 后才会实际调用 Seedream 4.0 并验证平面切片输出。
