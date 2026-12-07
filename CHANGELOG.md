# Changelog

## 2026-12-07

### Added

- Rebuilt the in-page workspace with a searchable conversation timeline and a keyboard-first prompt and bookmark palette.
- Added assistant-reply bookmarks, message hover actions, prompt variables, and draft-preserving prompt insertion.
- Added a quota indicator and popup overview for available account windows, reset times, and local 3-, 5-, and 24-hour send counts.
- Rebuilt the settings page with separate views for preferences, prompts, bookmarks, backup and sync, and usage limits.

### Changed

- Renamed ChatGPT Ether to Turnpin (句签), replaced the extension and website icon, and moved the project’s GitHub links to `dowevip/turnpin`.
- Timeline and search use the current conversation response alongside live message elements. Jumping to an older message waits for ChatGPT to load earlier pages and keeps scrolling while history is loading.
- Google Drive backups cover saved prompts, bookmarks, and supported preferences. Manual merge is available alongside optional automatic uploads after prompt or bookmark changes.
- Retired the floating launcher, conversation folders and notes, diagnostics, and automatic time-context insertion. Existing prompts and bookmarks retain their storage keys.
- Updated the project guides and privacy notices to describe authenticated requests to ChatGPT and the current backup scope.

### Fixed

- Reserved `/` for ChatGPT’s native command menu. Ether’s prompt picker now opens with `//` at the start of the composer or after a space.
- Added support for the current ChatGPT transcript and message identifiers, including exact message and paragraph highlighting.
- The options page now loads the shared styles and supports light, dark, and automatic themes.

## 2026-06-27

### Added

- Added outside-click dismissal for the ChatGPT Ether floating workspace panel while keeping the existing top-right close button behavior.

### Fixed

- Fixed TypeScript typecheck failures in sync payload sanitization, captured ChatGPT timeline nodes, injected conversation capture, timeline message locating, popup starred-message conversation checks, and shared storage keys.
- Fixed `GoogleDriveSyncService.signOut()` so the cached Chrome identity token is removed once while still revoking the token.
- Updated language tests to match the current supported language set: Simplified Chinese and English.
- Updated Google Drive sync authentication tests to match the current Chrome native `identity.getAuthToken` flow.

### Changed

- Cleaned `bun.lock` so it matches the current `package.json` dependency set and removes stale dependencies that are no longer used by the extension.

### Verified

- `bun install --frozen-lockfile`
- `bun run test`
- `bun run typecheck`
- `bun run build:chrome`
