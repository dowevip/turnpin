# <img src="./docs/assets/turnpin-icon.png" width="36" height="36" alt="" /> 句签 Turnpin

[English](./README.md) · **简体中文**

句签是一款用于 ChatGPT 网页端的 Chrome 扩展。它为长对话提供可搜索的时间轴，让你用键盘调用常用提示词、收藏提问和回答，并查看当前账号的可用额度。

[官网](https://chatgpt-ether.shuspace.cn/zh/) · [变更记录](./CHANGELOG.md) · [隐私说明](./PRIVACY.zh-CN.md) · [历史发布包](https://github.com/dowevip/turnpin/releases)

## 主要功能

- **时间轴与对话搜索。** 在 ChatGPT 页面右侧点击时间轴条目，或先搜索关键词再跳转。旧消息还没渲染时，扩展会自动向上翻找，并等待 ChatGPT 分批加载历史消息。能匹配到具体正文段落时，会滚动到该段并高亮。
- **键盘调用提示词。** 在 ChatGPT 输入框开头或空格后输入 `//`。用方向键选择，按 `Enter` 或 `Tab` 插入，已有草稿会保留。单个 `/` 打开 ChatGPT 自带的命令菜单。按 `Alt+K`、macOS 的 `⌘⇧P`，或 Windows 和 Linux 的 `Ctrl+Shift+P`，可打开句签的提示词与收藏面板。提示词库支持 `{{变量}}`、标签、置顶和 JSON 导入导出。
- **收藏提问与回答。** 在时间轴上或悬停消息时即可收藏。之后从命令面板、扩展弹窗或设置页打开收藏，可以回到原对话定位。悬浮操作也可以把一条消息存为提示词。
- **查看使用额度。** ChatGPT 顶部、扩展弹窗以及「设置 → 使用额度」均可查看。账号提供额度数据时会显示可用窗口、重置时间及模型或 Codex 附加额度。近 3、5、24 小时发送次数按本浏览器检测到的消息统计。
- **集中管理设置。** 点击扩展弹窗右上角的齿轮，可管理页面功能、外观与语言，以及提示词库、收藏消息、备份与同步和使用额度。界面支持简体中文和英语。

## 从源码安装或更新

这份说明对应 `main` 分支。GitHub Releases 目前提供的是曾以 ChatGPT以太发布的 `v1.0.0-beta` 安装包。要使用上面的功能，请从源码构建。

```bash
git clone https://github.com/dowevip/turnpin.git
cd turnpin
bun install --frozen-lockfile
bun run build:chrome
```

如果使用 Node.js 和 npm，可以先执行 `npx --yes bun install --frozen-lockfile`，再执行 `npm run build:chrome`。

1. 打开 `chrome://extensions/`，开启「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择生成的 `dist_chrome` 目录。
3. 打开或刷新 ChatGPT 网页。

如果之前从源码安装，请在原目录执行 `git pull --ff-only`，重新安装依赖并构建，在现有扩展卡片上点击「重新加载」，随后刷新已打开的 ChatGPT 标签页。原位升级会继续读取已保存的提示词和收藏。旧版文件夹、对话索引和备注已退出新版功能。如果需要留存这些数据，请先保留旧版备份。

## 备份与隐私

在「设置 → 备份与同步」授权 Google Drive 后，可以手动上传备份，或从云端下载并合并。也可选择在提示词或收藏变动时自动上传。备份保存在你自己的 Google Drive `appDataFolder`，内容包括已保存的提示词、附带短摘要的收藏和部分扩展设置。

时间轴、搜索与额度功能使用当前 ChatGPT 页面及发往 `chatgpt.com` 的登录态请求。扩展不会备份完整对话记录或附件。主动「存为提示词」的文字属于提示词库，会随提示词一同备份。详见[隐私说明](./PRIVACY.zh-CN.md)。

## 开发验证

```bash
npm run dev:chrome
npm run typecheck
npm test
npx eslint src
npm run build:chrome
```

## 许可证与致谢

本项目采用 [GPL-3.0](./LICENSE) 许可证。句签是基于 [gemini-voyager](https://github.com/Nagi-ovo/gemini-voyager) 改造的独立项目，时间轴定位也参考了 [chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline)。详见[开源致谢](./CREDITS.zh-CN.md)与[声明](./NOTICE.zh-CN.md)。
