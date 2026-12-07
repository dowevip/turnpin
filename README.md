# <img src="./docs/assets/turnpin-icon.png" width="36" height="36" alt="" /> Turnpin

**English** · [简体中文](./README.zh-CN.md)

Turnpin is a Chrome extension for the ChatGPT web app. It adds a searchable conversation timeline, keyboard shortcuts for saved prompts, bookmarks for questions and answers, and a view of your available usage limits.

[Website](https://chatgpt-ether.shuspace.cn/) · [Changelog](./CHANGELOG.md) · [Privacy](./PRIVACY.md) · [Release archive](https://github.com/dowevip/turnpin/releases)

## What you can do

- **Navigate long conversations.** Open the timeline at the right edge of ChatGPT. Click or search for a message to jump to it. When an older message has yet to render, Turnpin scrolls the conversation and waits for ChatGPT to load earlier messages. It highlights the matching paragraph when it can identify it.
- **Reuse prompts without losing your draft.** Type `//` at the start of the ChatGPT composer or after a space. Use the arrow keys to choose a prompt and `Enter` or `Tab` to insert it. A single `/` opens ChatGPT’s own command menu. Open the Turnpin prompt and bookmark palette with `Alt+K`, `⌘⇧P` on macOS, or `Ctrl+Shift+P` on Windows and Linux. The vault supports `{{variables}}`, tags, favorites, and JSON import and export.
- **Bookmark questions and answers.** Star messages from the timeline or the controls that appear when you hover over a message. Open a bookmark from the palette, extension popup, or settings page to return to its conversation. The hover controls can also save a message as a prompt.
- **Check usage limits.** Open the indicator at the top of ChatGPT, the extension popup, or **Settings → Usage limits**. If ChatGPT provides quota data, Turnpin displays available windows, reset times, and model or Codex limits. Counts for the past 3, 5, and 24 hours reflect messages detected by this browser.
- **Configure the workspace.** Open the gear icon in the extension popup to manage page features, appearance, language, prompts, bookmarks, backup and sync, and usage limits. The interface supports English and Simplified Chinese.

## Install or update from source

This README describes the current code on `main`. GitHub Releases currently contains the earlier ChatGPT Ether `v1.0.0-beta` package. Build from source to use the features above.

```bash
git clone https://github.com/dowevip/turnpin.git
cd turnpin
bun install --frozen-lockfile
bun run build:chrome
```

With Node.js and npm, you can run `npx --yes bun install --frozen-lockfile` and then `npm run build:chrome`.

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select the generated `dist_chrome` directory.
3. Open or refresh a ChatGPT tab to load the extension.

For an existing source installation, run `git pull --ff-only`, repeat the install and build commands in the same checkout, and click **Reload** on the existing Turnpin card. Refresh any open ChatGPT tabs afterward. In-place upgrades retain stored prompts and bookmarks. Keep a copy of any older backup you need for legacy folders, conversation indexes, or notes. Those features were retired in this rework.

## Backup and privacy

**Settings → Backup and sync** lets you authorize Google Drive, upload manually, or download and merge a backup. After authorization, you can enable automatic upload when prompts or bookmarks change. Backups live in your Drive `appDataFolder` and contain saved prompts, bookmarks with short excerpts, and supported extension settings.

Timeline, search, and quota use the current ChatGPT page and its authenticated requests to `chatgpt.com`. The extension does not back up complete conversations or attachments. Text you choose to save as a prompt becomes part of the vault and is included in prompt backups. See the [privacy notice](./PRIVACY.md) for details.

## Development

```bash
npm run dev:chrome
npm run typecheck
npm test
npx eslint src
npm run build:chrome
```

## License and credits

Licensed under [GPL-3.0](./LICENSE). Turnpin is an independent project based on [gemini-voyager](https://github.com/Nagi-ovo/gemini-voyager). The timeline was also inspired by [chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline). See [Credits](./CREDITS.md) and [Notice](./NOTICE.md).
