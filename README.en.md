<div align="center">

<img src="./docs/assets/turnpin-icon.png" width="72" height="72" alt="Turnpin icon" />

# Turnpin

**Find your place in long ChatGPT conversations, reuse prompts from the keyboard, bookmark key replies, and keep an eye on your usage limits.**

[简体中文](./README.md) · **English**

[![Website](https://img.shields.io/badge/Website-turnpin.shuspace.cn-111019?style=flat-square)](https://turnpin.shuspace.cn/)
[![Latest Release](https://img.shields.io/github/v/release/dowevip/turnpin?style=flat-square&label=Release&color=4285F4)](https://github.com/dowevip/turnpin/releases/latest)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-22c55e?style=flat-square)](./LICENSE)

[Website](https://turnpin.shuspace.cn/) · [Latest Release](https://github.com/dowevip/turnpin/releases/latest) · [Changelog](./CHANGELOG.md) · [Privacy](./PRIVACY.md)

</div>

---

## Features

- **Searchable conversation timeline** — Browse and search every message in a long ChatGPT thread from the right-edge drawer. Clicking an older message automatically scrolls and waits for ChatGPT to load earlier pages, then highlights the matching paragraph.
- **Keyboard-first prompt vault** — Type `//` at the start of the composer or after a space to search and insert saved prompts without overwriting your draft (single `/` stays reserved for ChatGPT’s native command menu). Supports `{{variables}}`, tags, favorites, and JSON import/export.
- **Bookmarks for questions and answers** — Star any AI reply or your own question right from the timeline. Reopen bookmarks from the command palette, extension popup, or settings page to jump straight back to the original conversation.
- **Usage limits at a glance** — Check available quota windows, reset countdowns, and model/Codex limits from the top status bar, extension popup, or **Settings → Usage limits**, alongside local 3h / 5h / 24h send counts.
- **Clean workspace & settings** — Automatically follows ChatGPT’s light/dark theme (or overrides it), supports English and Simplified Chinese, and organizes preferences, prompts, bookmarks, sync, and quota into one dedicated settings page.

## Shortcuts

| Shortcut | Action |
| --- | --- |
| `//` in composer | Open inline prompt picker (at start of line or after a space) |
| `↑` / `↓` then `Enter` or `Tab` | Select and insert a prompt while keeping your draft |
| `Alt + K` | Toggle the Turnpin prompt & bookmark palette |
| `⌘ + ⇧ + P` (macOS) / `Ctrl + Shift + P` (Win/Linux) | Toggle the Turnpin prompt & bookmark palette |
| `/` in composer | ChatGPT’s native command menu (untouched) |

## Install and update

### Option 1: Download from GitHub Releases (Recommended)

1. Go to the [latest GitHub Release](https://github.com/dowevip/turnpin/releases/latest), download `turnpin-v1.0.0-chrome.zip`, and unzip it.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.
4. Open or refresh any `chatgpt.com` tab.

### Option 2: Install or update from source

```bash
git clone https://github.com/dowevip/turnpin.git
cd turnpin
bun install --frozen-lockfile
bun run build:chrome
```

> Using Node.js / npm instead of Bun? Run `npx --yes bun install --frozen-lockfile` followed by `npm run build:chrome`, then load the generated `dist_chrome` folder in `chrome://extensions/`.

**Update an existing source installation:**

```bash
git pull --ff-only
bun install --frozen-lockfile
bun run build:chrome
```

Then click **Reload** on the existing Turnpin card in `chrome://extensions/` and refresh open ChatGPT tabs.

> [!TIP]
> In-place upgrades keep your saved prompts, bookmarks, and Google Drive sync compatibility. Legacy conversation folders, indexes, and notes were retired in `v1.0.0`—keep a copy of any older backup if you still need them.

## Backup and privacy

Turnpin is **local-first**: your prompts, bookmarks, and preferences stay in your browser by default.

In **Settings → Backup and sync**, you can optionally authorize your own Google Drive to back up to the private `appDataFolder` (with manual merge and optional automatic uploads on change):

- **Included in backups:** saved prompts and tags, bookmark metadata and short excerpts (up to 280 characters), and supported extension settings.
- **Never backed up or collected:** full conversation transcripts, attachments, screenshots, ChatGPT session credentials, quota snapshots, or browsing history. No analytics or third-party tracking.

Timeline, search, and quota read the currently open `chatgpt.com` tab and its authenticated same-origin requests. See the full [Privacy Notice](./PRIVACY.md) for details.

## Development

```bash
npm run dev:chrome    # Watch mode build for Chrome
npm run typecheck     # TypeScript type check
npm test              # Vitest unit tests
npx eslint src        # Lint source files
npm run build:chrome  # Production build to dist_chrome/
```

## License and credits

Licensed under [GPL-3.0](./LICENSE).

Turnpin is an independent open-source project originally based on [gemini-voyager](https://github.com/Nagi-ovo/gemini-voyager), with timeline inspiration from [chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline). See [Credits](./CREDITS.md) and [Notice](./NOTICE.md).
