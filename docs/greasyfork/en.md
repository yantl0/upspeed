# UpSpeed – playback speed per creator

Some creators are best at 2×, others at 1.25×. UpSpeed adds a speed button to the players of YouTube, Bilibili, TikTok, AcFun and Twitch (recordings) and remembers a playback speed for each creator.

## How to use it

1. Open a video, move the mouse over the player, and click the button in the control bar that shows the current speed (for example “1x”).
2. Pick a speed. Videos by that creator will start at that speed from then on.

“Auto-save for creator” is on by default. Untick it and a change affects only the current video: nothing is saved, and speeds saved earlier stay as they are.

## Features

- **One speed per creator.** Creators are recognised by the site’s own permanent ID, so renames do not matter.
- **Only the current video in a feed.** While you scroll through TikTok, each video gets the speed of its own creator; the ones before and after are left alone.
- **Ways to set a speed:** a slider (0.25–3×), preset buttons, or any number from 0.1 to 16.
- **Auto-save, on by default.** Speeds you choose in the panel or with the site’s own speed menu and shortcuts are saved for the current creator. Only your own choices are saved: changes during ads, player resets, changes made by the site itself, and holding to speed up never are.
- **Optional default speeds** for each platform and for all of them together, used for creators without a speed of their own. None are set at first.
- **Rule manager.** Search, filter, add by link, edit, delete (with undo), and import or export as a JSON file. Open it with “Manage rules” in the panel or in the userscript manager’s menu.
- English and Chinese interface.

Priority: temporary speed for the current video > creator speed > platform default > global default > leave the player alone. Ads and live streams are never sped up.

## Supported sites

- YouTube on desktop (`www.youtube.com`): regular video pages and the site’s own mini player.
- Bilibili on desktop (`www.bilibili.com`): `/video/` pages and `/list/` playlist pages.
- TikTok on desktop (`www.tiktok.com`): the For You feed and pages of single videos.
- AcFun on desktop (`www.acfun.cn`): `/v/ac…` video pages.
- Twitch on desktop (`www.twitch.tv`): recordings (`/videos/…`), not live streams or clips.

The script loads on every page of YouTube, TikTok and Twitch because these sites do not reload the page when you open a video from, say, the home page. On pages it does not support it shows no button and does not touch the player.

## Data and privacy

- Rules and settings are stored only in your browser, by your userscript manager (such as Tampermonkey). There is no server, analytics or advertising.
- The script also keeps one number in the current tab’s session storage: the player’s original speed, so that it can be restored when you move on from a creator.
- Only when you add a creator by pasting a link does the script request that one page from the site it belongs to (`www.youtube.com`, `www.bilibili.com`, `www.tiktok.com` or `www.acfun.cn`), to read the creator’s ID and name. Twitch’s pages do not contain these, so its data service `gql.twitch.tv` is asked instead, with the public client ID of Twitch’s website. No cookies are sent.

## Known limitations

- Not supported: YouTube Shorts, players embedded in other sites, mobile pages, Bilibili’s bangumi, course, live and event pages, AcFun’s bangumi, and Twitch live streams and clips.
- On TikTok, the overlay player that opens from a profile, Explore or search is not supported. Open the video’s address in a new tab instead; the page of a single video is supported.
- The speed shown by TikTok’s own player does not follow the script; go by the script’s button.
- Videos by several creators count as the main uploader’s.
- With no rules or defaults set, the sites behave as usual. On YouTube, for example, a speed you chose by hand may carry over to the next video.
- Do not combine it with other scripts or extensions that remember or control playback speed; they will override each other.
- Short links such as `b23.tv` and `vm.tiktok.com` cannot be resolved. Open the link first and copy the full address.
- Tested with Tampermonkey in a Chromium-based browser. Other browsers and userscript managers have not been tested.
- A redesign of a site can break things until the script is updated.

MIT licence. UpSpeed is an independent project and is not affiliated with YouTube, Bilibili, TikTok, AcFun or Twitch.
