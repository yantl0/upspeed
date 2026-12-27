// Builds dist/extension (load unpacked) and dist/upspeed.user.js from one codebase.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url).pathname;
process.chdir(root);
const { version } = JSON.parse(await readFile('package.json', 'utf8'));

const shared = { bundle: true, format: 'iife', target: 'chrome123', charset: 'utf8', legalComments: 'none', logLevel: 'warning' };

const header = `// ==UserScript==
// @name         UpSpeed – playback speed per creator
// @name:zh-CN   博主倍速 UpSpeed
// @namespace    upspeed
// @version      ${version}
// @description  Remembers the playback speed you like for each creator on YouTube and Bilibili.
// @description:zh-CN  在 YouTube 和哔哩哔哩上为每位博主记住播放倍速，数据只保存在本地。
// @author       yantl0
// @license      MIT
// @icon         data:image/svg+xml;base64,${(await readFile('assets/icon.svg')).toString('base64')}
// @match        https://www.youtube.com/*
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      www.youtube.com
// @connect      www.bilibili.com
// @run-at       document-end
// @noframes
// ==/UserScript==
`;

await rm('dist', { recursive: true, force: true });
await mkdir('dist/extension/icons', { recursive: true });

await Promise.all([
  build({
    ...shared,
    entryPoints: ['background', 'content', 'page', 'popup', 'manager'].map((name) => `src/extension/${name}.ts`),
    outdir: 'dist/extension',
  }),
  build({ ...shared, entryPoints: ['src/userscript/main.ts'], outfile: 'dist/upspeed.user.js', banner: { js: header } }),
  cp('src/extension/_locales', 'dist/extension/_locales', { recursive: true }),
  cp('src/extension/popup.html', 'dist/extension/popup.html'),
  cp('src/extension/manager.html', 'dist/extension/manager.html'),
  cp('LICENSE', 'dist/extension/LICENSE'),
  ...[16, 32, 48, 128].map((size) => cp(`assets/icon-${size}.png`, `dist/extension/icons/icon-${size}.png`)),
]);

const manifest = JSON.parse(await readFile('src/extension/manifest.json', 'utf8'));
await writeFile('dist/extension/manifest.json', `${JSON.stringify({ ...manifest, version }, null, 2)}\n`);
console.log(`Built UpSpeed ${version}: dist/extension, dist/upspeed.user.js`);
