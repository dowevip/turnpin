# Privacy notice

**English** · [简体中文](./PRIVACY.zh-CN.md)

This notice describes the current source version of Turnpin, an independent Chrome extension for the ChatGPT web app.

## ChatGPT page and account data

Turnpin reads the currently open conversation on `chatgpt.com` to build the timeline, search messages, jump to them, and provide bookmark and prompt actions. It can use ChatGPT's internal web endpoints for the current conversation and quota data. These requests use the existing ChatGPT session and go to `chatgpt.com`. Session credentials used by these features are held in page memory and are not written to extension storage or sent to Google Drive. Browser-managed cookies may accompany same-origin ChatGPT requests. Turnpin does not read cookie values or browsing history and does not request access to all websites.

Current-conversation text and structured responses are processed in memory. Turnpin does not automatically scan your conversation history or store it as a transcript archive.

## Browser storage

Turnpin stores your prompts, bookmarks, preferences, Google Drive sync state, and the latest quota snapshot. The local usage counter uses detected send times and model labels when available. Bookmarks include a conversation title and URL, message identifiers, and a short excerpt of up to 280 characters.

If you explicitly save message text as a prompt, that text is stored in the prompt vault and treated like any other saved prompt.

## Optional Google Drive backup

After you authorize Google Drive, you can upload manually or download and merge an existing backup. If you also enable automatic upload, prompt or bookmark changes can trigger a background upload. The extension stores its backup in your own Google Drive `appDataFolder` and uses the Drive API for its own backup file.

The backup includes saved prompts and tags, bookmark metadata and excerpts, and supported extension settings. It does not include ChatGPT session credentials, quota snapshots, local send statistics, attachments, screenshots, or raw conversation transcripts. Content you deliberately saved as a prompt is included with the rest of your vault.

Turnpin does not send your data to advertising or analytics services or sell user data.
