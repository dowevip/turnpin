<div align="center">

<img src="./docs/assets/turnpin-icon.png" width="72" height="72" alt="句签 Turnpin 图标" />

# 句签 Turnpin

**在 ChatGPT 长对话中快速定位重点、用键盘调用常用提示词、收藏有价值的回答，并随时掌握可用额度。**

[English](./README.md) · **简体中文**

[![官网](https://img.shields.io/badge/官网-turnpin.shuspace.cn-111019?style=flat-square)](https://turnpin.shuspace.cn/zh/)
[![Chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://github.com/dowevip/turnpin/blob/main/README.zh-CN.md#%E4%BB%8E%E6%BA%90%E7%A0%81%E5%AE%89%E8%A3%85%E6%88%96%E6%9B%B4%E6%96%B0)
[![许可证: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-22c55e?style=flat-square)](./LICENSE)

[官网](https://turnpin.shuspace.cn/zh/) · [变更记录](./CHANGELOG.md) · [隐私说明](./PRIVACY.zh-CN.md) · [历史发布包](https://github.com/dowevip/turnpin/releases)

</div>

---

## 核心功能

- **可搜索的对话时间轴** — 在 ChatGPT 页面右侧展开时间轴，按关键词搜索或点击任意节点直达目标消息。旧消息尚未渲染时，扩展会自动向上滚动并等待 ChatGPT 分批加载历史分页，定位后高亮对应段落。
- **键盘优先的提示词库** — 在输入框开头或空格后输入 `//` 即可唤起提示词联想，按方向键选择并插入光标处，不覆盖已有草稿（单个 `/` 完整保留给 ChatGPT 原生命令菜单）。支持 `{{变量}}` 模板、标签、置顶与 JSON 导入导出。
- **收藏提问与 AI 回答** — 在右侧时间轴上即可一键收藏重要提问或 AI 回复；之后可从命令面板、扩展弹窗或设置页随时跳回原对话精准定位。
- **实时查看使用额度** — 在 ChatGPT 顶部状态胶囊、扩展弹窗或「设置 → 使用额度」中查看可用额度窗口、重置倒计时与模型/Codex 附加额度，同时统计本机近 3 / 5 / 24 小时发送次数。
- **清晰的工作台与设置** — 自动跟随 ChatGPT 浅色/深色主题（也可手动指定），支持简体中文与英语，将偏好设置、提示词库、收藏消息、云同步与使用额度整合到独立设置页。

## 快捷键一览

| 快捷键 | 功能 |
| --- | --- |
| 输入框敲 `//` | 唤起行内提示词速搜（行首或空格后触发） |
| `↑` / `↓` 后按 `Enter` 或 `Tab` | 选中并插入提示词，保留当前草稿 |
| `Alt + K` | 打开 / 关闭句签提示词与收藏面板 |
| `⌘ + ⇧ + P`（macOS）/ `Ctrl + Shift + P`（Win/Linux） | 打开 / 关闭句签提示词与收藏面板 |
| 输入框敲 `/` | 保留给 ChatGPT 原生命令菜单 |

## 从源码安装或更新

> [!NOTE]
> 本文档对应当前 `main` 分支代码。GitHub Releases 目前保留的是曾以 ChatGPT 以太发布的早期 `v1.0.0-beta` 归档包，如需体验最新句签功能请从源码构建。

### 1. 构建产物

```bash
git clone https://github.com/dowevip/turnpin.git
cd turnpin
bun install --frozen-lockfile
bun run build:chrome
```

> 如果使用 Node.js 和 npm，可以先执行 `npx --yes bun install --frozen-lockfile`，再执行 `npm run build:chrome`。

### 2. 加载到 Chrome

1. 打开 `chrome://extensions/`，开启右上角「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择生成的 `dist_chrome` 目录。
3. 打开或刷新任意 `chatgpt.com` 页面即可生效。

### 3. 更新已有安装

```bash
git pull --ff-only
bun install --frozen-lockfile
bun run build:chrome
```

随后在 `chrome://extensions/` 中点击句签扩展卡片的「重新加载」，并刷新已打开的 ChatGPT 标签页。

> [!TIP]
> 原位升级会自动保留已保存的提示词、收藏记录以及 Google Drive 云备份兼容性。旧版文件夹、对话索引与备注功能已在本次重构中下线，如需留存请先保留旧版备份文件。

## 备份与隐私

句签默认**本地优先**：你的提示词、收藏与偏好设置都保存在本机浏览器中。

在「设置 → 备份与同步」中，你可以按需授权自己的 Google Drive，将数据备份到私有的 `appDataFolder`（支持手动合并与变更后自动上传）：

- **同步范围：** 已保存的提示词与标签、收藏元数据与短摘要（最多 280 字符），以及支持同步的扩展设置。
- **绝不上传或收集：** 完整聊天记录、附件、截图、ChatGPT 登录凭据、额度快照或浏览历史；无任何统计埋点或第三方追踪。

时间轴、搜索与额度仅作用于当前打开的 `chatgpt.com` 页面及其同源登录态请求。详见完整[隐私说明](./PRIVACY.zh-CN.md)。

## 开发验证

```bash
npm run dev:chrome    # Chrome 开发监听构建
npm run typecheck     # TypeScript 类型检查
npm test              # 运行 Vitest 单元测试
npx eslint src        # ESLint 代码检查
npm run build:chrome  # 生成正式产物到 dist_chrome/
```

## 许可证与致谢

本项目采用 [GPL-3.0](./LICENSE) 开源许可证。

句签是基于 [gemini-voyager](https://github.com/Nagi-ovo/gemini-voyager) 改造的独立开源项目，时间轴定位也参考了 [chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline)。详见[开源致谢](./CREDITS.zh-CN.md)与[声明](./NOTICE.zh-CN.md)。
