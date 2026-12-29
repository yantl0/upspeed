<p align="center"><img src="assets/icon.svg" width="88" alt=""></p>
<h1 align="center">博主倍速 UpSpeed</h1>
<p align="center">为 YouTube、哔哩哔哩、TikTok、AcFun 和 Twitch 录像的每位博主记住播放倍速。<br><a href="README.en.md">English</a></p>

有的博主适合 2 倍速，有的听 1.25 倍刚好。看视频时调一次速度，以后打开这位博主的视频就会自动使用它。

UpSpeed 有两种形式，功能相同：Chrome / Edge 浏览器扩展，以及 Tampermonkey（篡改猴）油猴脚本。

| 弹窗 | 管理页 |
| --- | --- |
| <img src="docs/screenshots/popup-auto-zh-light.png" width="300" alt="弹窗：当前倍速、滑块、常用倍速，以及平台和博主的默认倍速"> | <img src="docs/screenshots/manager-zh-light.png" width="560" alt="管理页：全部规则、默认倍速、偏好和导入导出"> |

## 支持的网站

| 网站 | 支持的页面 | 识别博主用的 ID |
| --- | --- | --- |
| YouTube | 普通视频页、站内小窗播放器 | 频道 ID |
| 哔哩哔哩 | `/video/` 视频页、`/list/` 播放列表页 | UID |
| TikTok | “推荐”信息流、单个视频页 | 用户 ID（不是 @用户名） |
| AcFun | `/v/ac…` 视频页 | UID |
| Twitch | 录像（`/videos/…`），不含直播和剪辑 | 频道 ID |

都只支持电脑版网页。抖音、小红书和 Vimeo 暂不支持：测试时它们要求登录或人机验证，没能在真实页面上确认功能可靠。

## 功能

- **按博主记住倍速**：用网站内部不变的 ID 识别，博主改名不影响规则。
- **信息流里只调当前视频**：在 TikTok 上下滑动时，每个视频使用各自博主的倍速，前后的视频不受影响。
- **自动保存，也可以关掉**：面板上有“自动保存博主倍速”勾选框，默认勾选。
  - 勾选：你每次调速（包括网站自带的菜单和快捷键）都会保存给当前博主。
  - 不勾选：调速只对当前视频有效，不会改掉已保存的倍速。取消勾选不会删除已保存的倍速；重新勾选会立即保存当前倍速。
  - 只有你主动调速才会保存。广告、播放器自动重置、网站自己改变速度、长按加速，以及还没识别出博主时的变化，都不会保存。
  - 从 0.1 升级时，如果以前改过任何偏好设置而这一项是关闭的，会继续保持关闭（旧版没有记录它是不是你主动关闭的）。
- **默认倍速（可选）**：面板同时显示平台和博主的默认倍速，点一下就能把当前倍速设为平台默认；所有平台通用的默认值在管理页设置。初始都不启用。
- **一页管理全部规则**：搜索、按平台筛选、粘贴链接添加、编辑、删除（可撤销）、JSON 导入与导出。
- **播放器内的小按钮**：打开与弹窗相同的面板，不需要时可以关闭。
- 中文 / 英文界面，浅色 / 深色模式，支持键盘操作。

倍速的优先级：当前视频的临时倍速 > 博主规则 > 平台默认 > 全局默认 > 不干预播放器。

切换到另一位博主时，在识别出新博主之前就会先撤下上一位的倍速。广告和直播不会被调速。

## 安装

油猴脚本可以从 Greasy Fork 直接安装；浏览器扩展还没有上架商店，需要先[构建](#构建)。

**浏览器扩展（Chrome / Edge 123 或更高版本）**

1. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启“开发者模式”。
2. 点击“加载未打包的扩展程序”，选择 `dist/extension` 文件夹。
3. 刷新已经打开的视频页面。

**油猴脚本（Tampermonkey）**

1. 安装 Tampermonkey 后，打开 [Greasy Fork 上的 UpSpeed](https://greasyfork.org/zh-CN/scripts/613596-upspeed-playback-speed-per-creator) 点击安装。也可以自行构建，把 `dist/upspeed.user.js` 的全部内容粘贴到新建的脚本里并保存。
2. 从播放器按钮打开面板，点击“管理规则”；也可以从 Tampermonkey 菜单打开。

两种形式请只启用一种。它们的数据互相独立，可以用导出的 JSON 文件互相迁移。

## 构建

需要 Node.js 22 和 pnpm。

```sh
pnpm install
pnpm build    # 生成 dist/extension 和 dist/upspeed.user.js
pnpm check    # 类型检查、单元测试和构建
```

`tests/live/` 里的脚本会用临时配置启动真实的 Chromium，对真实网站做检查，用法见文件开头的说明。

代码结构：`src/core` 是与网站无关的规则、存储和倍速逻辑；`src/platforms` 是各网站的适配器；`src/ui` 是共用界面；`src/extension` 和 `src/userscript` 是两个入口。要支持新网站，主要是增加一个适配器。

## 隐私

- 规则和设置只保存在你的浏览器里（扩展存储或 Tampermonkey 存储）。没有服务器、统计、广告或远程代码。
- 只有当你在管理页粘贴链接添加博主时，才会向该链接所属的网站（`www.youtube.com`、`www.bilibili.com`、`www.tiktok.com`、`www.acfun.cn`）请求那一个页面，用来读取博主 ID 和名称。Twitch 的网页本身不含这些信息，所以改为向它的数据接口 `gql.twitch.tv` 查询，使用 Twitch 网页版公开的客户端标识。请求都不带 Cookie。
- 扩展权限：`storage` 用来保存规则；对上述网站的访问权限用来读取当前博主、控制播放器和查询粘贴的链接。

## 从旧脚本导入

导入功能也接受早期“YouTube 倍速记忆”脚本的数据，即 Tampermonkey 编辑器“存储”页里的 JSON：

```json
{ "globalSpeed": 1.5, "channelSpeeds": { "UC…": { "name": "…", "speed": 2 } } }
```

其中的通用速度会成为 YouTube 的默认倍速。以 `@用户名` 而不是频道 ID 保存的旧规则无法直接对应，会在导入时列出，可改用链接添加。

## 已知限制

- 不支持 YouTube Shorts、嵌入在其他网站的播放器、手机版网页，B 站的番剧、课程、直播和活动页面，AcFun 的番剧，以及 Twitch 的直播和剪辑。
- TikTok 从博主主页、探索或搜索结果点开的浮层播放器不支持；可以在新标签页里打开该视频的网址，使用单个视频页。
- TikTok 播放器自己显示的倍速数字不会跟着 UpSpeed 变化，以 UpSpeed 按钮为准。
- 联合投稿按主要发布者识别。
- 如果没有设置任何规则或默认值，网站自己的行为保持不变：例如在 YouTube 里手动调速后，下一个视频可能沿用该速度。
- 不要与其他会记忆或控制倍速的扩展、脚本同时使用（例如 Bilibili Evolved 的“记忆倍速”），它们会互相覆盖。
- 不能解析 `b23.tv`、`vm.tiktok.com` 等短链接，请先打开它再复制完整网址。
- 网站改版可能导致暂时失效。

## 许可

[MIT](LICENSE)。UpSpeed 是独立项目，与 YouTube、哔哩哔哩、TikTok、AcFun、Twitch 没有关联。
