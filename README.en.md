<p align="center"><img src="assets/icon.svg" width="88" alt=""></p>
<h1 align="center">UpSpeed</h1>
<p align="center">Remembers the playback speed you like for each creator on YouTube, Bilibili, TikTok, AcFun and Twitch (recordings).<br><a href="README.md">简体中文</a></p>

Some creators are best at 2×, others at 1.25×. Pick a speed once while watching, and every video by that creator starts at that speed.

UpSpeed comes in two forms with the same features: an extension for Chrome and Edge, and a userscript for Tampermonkey.

| Popup | Manager |
| --- | --- |
| <img src="docs/screenshots/popup-auto-en-light.png" width="300" alt="Popup with the current speed, slider, presets, and the platform and creator defaults"> | <img src="docs/screenshots/manager-en-light.png" width="560" alt="Manager with all rules, default speeds, preferences, import and export"> |

## Supported sites

| Site | Pages | Creators are recognised by |
| --- | --- | --- |
| YouTube | regular video pages, the site's own mini player | Channel ID |
| Bilibili | `/video/` pages, `/list/` playlist pages | UID |
| TikTok | the For You feed, pages of single videos | user ID (not the @name) |
| AcFun | `/v/ac…` video pages | UID |
| Twitch | recordings (`/videos/…`), not live streams or clips | channel ID |

Desktop sites only. Douyin, Xiaohongshu and Vimeo are not supported for now: they asked for a login or a human check during testing, so it could not be confirmed on real pages that UpSpeed works there.

## Features

- **One speed per creator.** Creators are recognised by the site's own permanent ID, so renames do not break rules.
- **Only the current video in a feed.** While you scroll through TikTok, each video gets the speed of its own creator; the ones before and after are left alone.
- **Saved automatically, unless you turn it off.** The panel has an “Auto-save for creator” checkbox, on by default.
  - On: every speed you choose is saved for the creator you are watching, including those chosen with the site's own menu and shortcuts.
  - Off: a change affects only the current video and never alters a saved speed. Turning it off keeps what was saved; turning it on again saves the current speed at once.
  - Only your own changes are saved. Speeds from ads, player resets, the site itself, hold-to-speed-up, or before the creator is identified never are.
  - When updating from 0.1, the checkbox stays off if it was off and you had changed any preference, because 0.1 did not record whether you had turned it off yourself.
- **Optional default speeds.** The panel shows the platform's and the creator's default together, and one click makes the current speed the platform default. A default for all platforms can be set in the manager. None are set initially.
- **One page for all rules**: search, filter by platform, add by link, edit, delete with undo, JSON import and export.
- **A small button in the player** opens the same panel as the popup. You can turn it off.
- Chinese and English, light and dark mode, usable by keyboard.

Which speed wins: temporary speed for this video > creator rule > platform default > global default > leave the player alone.

When you move to another creator, the previous speed is dropped before the new creator is even identified. Ads and live streams are never sped up.

## Install

The userscript can be installed from Greasy Fork. The extension is not in any store yet, so [build it](#build) first.

**Extension (Chrome / Edge 123 or later)**

1. Open `chrome://extensions` (`edge://extensions` in Edge) and turn on Developer mode.
2. Choose “Load unpacked” and select the `dist/extension` folder.
3. Reload any video pages that are already open.

**Userscript (Tampermonkey)**

1. With Tampermonkey installed, open [UpSpeed on Greasy Fork](https://greasyfork.org/en/scripts/613596-upspeed-playback-speed-per-creator) and click install. Or build it yourself, paste the contents of `dist/upspeed.user.js` into a new script, and save.
2. Open the panel from the button in the player and choose “Manage rules”, or use the Tampermonkey menu.

Enable only one of the two. Their data is separate; use an exported JSON file to move rules between them.

## Build

Requires Node.js 22 and pnpm.

```sh
pnpm install
pnpm build    # creates dist/extension and dist/upspeed.user.js
pnpm check    # type check, unit tests and build
```

The scripts in `tests/live/` start a real Chromium with a temporary profile and check a build against the real sites. Usage is described at the top of each file.

Code layout: `src/core` holds the site-independent rules, storage and speed logic; `src/platforms` has one adapter per site; `src/ui` is the shared interface; `src/extension` and `src/userscript` are the two entry points. Supporting another site mostly means adding an adapter.

## Privacy

- Rules and settings are stored only in your browser (extension storage or Tampermonkey storage). There is no server, analytics, advertising or remote code.
- Only when you add a creator by link in the manager does UpSpeed request that one page from the site it belongs to (`www.youtube.com`, `www.bilibili.com`, `www.tiktok.com` or `www.acfun.cn`), to read the creator's ID and name. Twitch's pages do not contain these, so its data service `gql.twitch.tv` is asked instead, with the public client ID of Twitch's website. No cookies are sent.
- Extension permissions: `storage` to keep your rules, and access to those sites to recognise the creator, control the player and look up links you paste.

## Importing from the older script

Import also accepts data from the earlier “YouTube speed memory” userscript, as shown on the Storage tab of the Tampermonkey editor:

```json
{ "globalSpeed": 1.5, "channelSpeeds": { "UC…": { "name": "…", "speed": 2 } } }
```

Its general speed becomes the YouTube default. Old rules saved under an `@handle` instead of a Channel ID cannot be matched directly; they are listed during import so you can add them by link.

## Known limits

- Not supported: YouTube Shorts, players embedded in other sites, mobile sites, Bilibili series, courses, live and event pages, AcFun series, and Twitch live streams and clips.
- On TikTok, the overlay player that opens from a profile, Explore or search is not supported. Open the video's address in a new tab instead; the page of a single video is supported.
- The speed shown by TikTok's own player does not follow UpSpeed; go by the UpSpeed button.
- Joint uploads count for the main uploader.
- With no rule and no default, the site keeps its own behaviour. For example, a speed you set by hand on YouTube may carry over to the next video.
- Do not combine UpSpeed with other extensions or scripts that remember or control speed (such as “记忆倍速” in Bilibili Evolved); they overwrite each other.
- Short links such as `b23.tv` and `vm.tiktok.com` cannot be read. Open the link and copy the full address.
- A redesign of a site can break things until UpSpeed is updated.

## License

[MIT](LICENSE). UpSpeed is an independent project and is not affiliated with YouTube, Bilibili, TikTok, AcFun or Twitch.
