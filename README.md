# Message Push Web

部署在 **Cloudflare Pages** 的轻量级消息推送控制台，使用 **Vue 3 + Vite + 原生 CSS**。支持指定设备和数字主题推送、ACK 回执、短期投递状态、连接统计与 Cloudflare 免费额度展示。

[![Deploy to Cloudflare Pages](https://github.com/open-null-hk/message-push-web/actions/workflows/deploy.yml/badge.svg)](https://github.com/open-null-hk/message-push-web/actions/workflows/deploy.yml)

## 在线地址

[https://message-push-web.pages.dev](https://message-push-web.pages.dev)

默认 API：

```text
https://message-push-worker.shanxuns.workers.dev
```

## 功能

- 向完整 32 字节设备 ID 推送消息。
- 向 Varint 数字主题推送消息。
- UTF-8 原始文本 payload，不使用 JSON 或 Base64 包装消息内容。
- 设置 0–300 秒离线有效期。
- 可选数字覆盖键，只保留同键最新状态。
- 可选设备 ACK，查询短期回执。
- 显示在线设备、活动连接、离线队列、累计发送和每日出站估算。
- 显示 Workers 请求、Durable Objects 请求及活跃时长额度。
- 显示 Pages 构建额度信息和 UTC 重置时间。
- API 地址可在页面中修改，并仅保存到浏览器 `localStorage`。
- 静态资源由 Cloudflare Pages 全球分发。

## 架构

```text
浏览器 Vue 控制台
      │ 二进制 HTTP API / JSON 状态查询
      ▼
Cloudflare Worker
      │
      ▼
Durable Object
      │ WSS 二进制帧
      ▼
Android 设备
```

前端不保存设备主密钥、Cloudflare API Token 或设备证明。消息推送请求直接发送到 Worker，不经过 Pages Function。

## 本地开发

要求 Node.js 24 及以上。

```bash
npm ci
npm run dev
```

Vite 默认开发地址：

```text
http://localhost:5173
```

本地页面调用生产 Worker 时，需要确保 Worker 的 `ALLOWED_ORIGINS` 包含开发 Origin：

```text
http://localhost:5173,http://127.0.0.1:5173
```

## 构建与预览

```bash
npm run build
npm run preview
```

生产文件输出到：

```text
dist/
```

## Cloudflare Pages 部署

```bash
npx wrangler pages deploy dist --project-name message-push-web --branch main
```

推送 `main` 或在 Actions 手动运行时，工作流会：

1. 安装 Node.js 24 与依赖。
2. 执行 `npm run build`。
3. 使用 Wrangler 将 `dist/` 发布到 Cloudflare Pages。

GitHub 仓库配置：

| 类型 | 名称 | 说明 |
| --- | --- | --- |
| Secret | `CLOUDFLARE_API_TOKEN` | 部署 Pages 的 Cloudflare Token |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID |

前端不需要 `CF_ANALYTICS_TOKEN`。额度查询由 Worker 在服务端完成，Token 不会暴露到浏览器。

## 页面数据

### 推送与回执

- `/v1/messages`：发送二进制推送请求。
- `/v1/receipts`：使用 16 字节回执 ID 查询投递状态。
- 回执仅用于短期观测，离线消息超时后允许丢弃。

### 状态与额度

- `/v1/status`：服务状态、连接统计和 Cloudflare 用量。
- `/v1/stats`：Durable Object 当前统计。
- Analytics 数据可能有短暂延迟或缓存。
- Pages 静态资源请求免费且不限量，构建额度与 Workers/DO 用量分开统计。

## 主要文件

```text
src/
├── App.vue       # 控制台、消息表单、回执与额度面板
├── api.js        # 二进制编码、推送、回执和状态请求
├── main.js       # Vue 入口
└── style.css     # 原生 CSS 与响应式布局

vite.config.js    # Vite 配置，base 为 /
```

## 相关仓库

- [Cloudflare Worker 后端](https://github.com/open-null-hk/message-push-worker)
- [Android 客户端](https://github.com/open-null-hk/message-push-android)
- [open-null-hk 组织](https://github.com/open-null-hk)
