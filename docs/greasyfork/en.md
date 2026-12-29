# UpSpeed – playback speed per creator

Some creators are best at 2×, others at 1.25×. UpSpeed adds a speed button to the YouTube and Bilibili players and remembers a playback speed for each creator.

## How to use it

1. Open a video, move the mouse over the player, and click the button in the control bar that shows the current speed (for example “1x”).
2. Pick a speed. Videos by that creator will start at that speed from then on.

“Auto-save for creator” is on by default. Untick it and a change affects only the current video: nothing is saved, and speeds saved earlier stay as they are.

## Features

- **One speed per creator.** Creators are recognised by YouTube Channel ID or Bilibili UID, so renames do not matter.
- **Ways to set a speed:** a slider (0.25–3×), preset buttons, or any number from 0.1 to 16.
- **Auto-save, on by default.** Speeds you choose in the panel or with the site’s own speed menu and shortcuts are saved for the current creator. Only your own choices are saved: changes during YouTube ads, player resets, changes made by the site itself, and holding to speed up never are.
- **Optional default speeds** for YouTube, for Bilibili, and for all platforms, used for creators without a speed of their own. None are set at first.
- **Rule manager.** Search, filter, add by link, edit, delete (with undo), and import or export as a JSON file. Open it with “Manage rules” in the panel or in the userscript manager’s menu.
- English and Chinese interface.

Priority: temporary speed for the current video > creator speed > platform default > global default > leave the player alone. YouTube ads and live streams are never sped up.

## Supported sites

- YouTube on desktop (`www.youtube.com`): regular video pages and the site’s own mini player.
- Bilibili on desktop (`www.bilibili.com`): `/video/` pages and `/list/` playlist pages.

The script loads on every `www.youtube.com` page because YouTube does not reload the page when you open a video from, say, the home page. Where there is no video it shows no button and does not touch the player.

## Data and privacy

- Rules and settings are stored only in your browser, by your userscript manager (such as Tampermonkey). There is no server, analytics or advertising.
- The script also keeps one number in the current tab’s session storage: the player’s original speed, so that it can be restored when you move on from a creator.
- Only when you add a creator by pasting a link does the script request that one page from `www.youtube.com` or `www.bilibili.com`, to read the channel ID and name. The request is sent without cookies.

## Known limitations

- Not supported: YouTube Shorts, players embedded in other sites, mobile pages, and Bilibili’s bangumi, course, live and event pages.
- Videos by several creators count as the main uploader’s.
- With no rules or defaults set, the sites behave as usual. On YouTube, for example, a speed you chose by hand may carry over to the next video.
- Do not combine it with other scripts or extensions that remember or control playback speed; they will override each other.
- `b23.tv` short links cannot be resolved. Open the link first and copy the full address.
- Tested with Tampermonkey in a Chromium-based browser. Other browsers and userscript managers have not been tested.
- A redesign of either site can break things until the script is updated.

MIT licence. UpSpeed is an independent project and is not affiliated with YouTube or Bilibili.
