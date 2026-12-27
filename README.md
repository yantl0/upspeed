<p align="center"><img src="assets/icon.svg" width="88" alt=""></p>
<h1 align="center">博主倍速 UpSpeed</h1>
<p align="center">为 YouTube 和哔哩哔哩的每位博主记住播放倍速。<br><a href="README.en.md">English</a></p>

有的博主适合 2 倍速，有的听 1.25 倍刚好。选好一次并点击“记住”，以后打开这位博主的视频就会自动使用这个倍速。

UpSpeed 有两种形式，功能相同：Chrome / Edge 浏览器扩展，以及 Tampermonkey（篡改猴）油猴脚本。

| 弹窗 | 管理页 |
| --- | --- |
| <img src="docs/screenshots/popup-rule-zh-light.png" width="300" alt="弹窗：当前博主、倍速和常用倍速"> | <img src="docs/screenshots/manager-zh-light.png" width="560" alt="管理页：全部规则、默认倍速、偏好和导入导出"> |

## 功能

- **按博主记住倍速**：YouTube 用频道 ID、B 站用 UID 识别，博主改名不影响规则。
- **临时调整不会改掉规则**：用网站自带的菜单或快捷键调速只对当前视频有效；点击“记住”才会保存。也可以在偏好里打开“自动记住”（默认关闭）。
- **默认倍速（可选）**：可为所有平台或单个平台设置，默认不启用。
- **一页管理全部规则**：搜索、按平台筛选、粘贴链接添加、编辑、删除（可撤销）、JSON 导入与导出。
- **播放器内的小按钮**：打开与弹窗相同的面板，不需要时可以关闭。
- 中文 / 英文界面，浅色 / 深色模式，支持键盘操作。

倍速的优先级：当前视频的临时倍速 > 博主规则 > 平台默认 > 全局默认 > 不干预播放器。

切换到另一位博主时，在识别出新博主之前就会先撤下上一位的倍速。广告和直播不会被调速。

## 安装

目前没有上架商店，需要先[构建](#构建)。

**浏览器扩展（Chrome / Edge 123 或更高版本）**

1. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启“开发者模式”。
2. 点击“加载未打包的扩展程序”，选择 `dist/extension` 文件夹。
3. 刷新已经打开的视频页面。

**油猴脚本（Tampermonkey）**

1. 在 Tampermonkey 中新建脚本，用 `dist/upspeed.user.js` 的全部内容替换编辑器里的内容并保存。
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
- 只有当你在管理页粘贴链接添加博主时，才会向 `www.youtube.com` 或 `www.bilibili.com` 请求那一个页面，用来读取频道 ID 和名称。请求不带 Cookie。
- 扩展权限：`storage` 用来保存规则；对上述两个网站的访问权限用来读取当前博主、控制播放器和查询粘贴的链接。

## 从旧脚本导入

导入功能也接受早期“YouTube 倍速记忆”脚本的数据，即 Tampermonkey 编辑器“存储”页里的 JSON：

```json
{ "globalSpeed": 1.5, "channelSpeeds": { "UC…": { "name": "…", "speed": 2 } } }
```

其中的通用速度会成为 YouTube 的默认倍速。以 `@用户名` 而不是频道 ID 保存的旧规则无法直接对应，会在导入时列出，可改用链接添加。

## 已知限制

- 不支持 YouTube Shorts、嵌入在其他网站的播放器、手机版网页，以及 B 站的番剧、课程、直播和活动页面。
- 联合投稿按主要发布者识别。
- 如果没有设置任何规则或默认值，网站自己的行为保持不变：例如在 YouTube 里手动调速后，下一个视频可能沿用该速度。
- 不要与其他会记忆或控制倍速的扩展、脚本同时使用（例如 Bilibili Evolved 的“记忆倍速”），它们会互相覆盖。
- 不能解析 `b23.tv` 短链接，请先打开它再复制完整网址。
- 网站改版可能导致暂时失效。

## 许可

[MIT](LICENSE)。UpSpeed 是独立项目，与 YouTube、哔哩哔哩没有关联。
