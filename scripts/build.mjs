// Builds dist/extension (load unpacked) and dist/upspeed.user.js from one codebase.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url).pathname;
process.chdir(root);
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const manifest = JSON.parse(await readFile('src/extension/manifest.json', 'utf8'));
const lines = (key, values) => values.map((value) => `// @${key.padEnd(12)} ${value}`).join('\n');
// The userscript runs on the same pages as the extension and may ask the same hosts, except this one:
// Twitch's pages contain no data, so links are looked up at gql.twitch.tv instead.
const hosts = manifest.host_permissions.map((pattern) => new URL(pattern.replace('*', '')).hostname).filter((host) => host !== 'www.twitch.tv');

const shared = { bundle: true, format: 'iife', target: 'chrome123', charset: 'utf8', legalComments: 'none', logLevel: 'warning' };

const header = `// ==UserScript==
// @name         UpSpeed – playback speed per creator
// @name:zh-CN   博主倍速 UpSpeed
// @namespace    upspeed
// @version      ${version}
// @description  Adds a speed button to the players of YouTube, Bilibili, TikTok, AcFun and Twitch (recordings) and remembers a playback speed for each creator. Your rules stay in your browser.
// @description:zh-CN  在 YouTube、哔哩哔哩（B 站）、TikTok、AcFun（A 站）和 Twitch 录像的播放器里加一个倍速按钮，为每位博主分别记住播放倍速。数据只保存在本地。
// @author       yantl0
// @license      MIT
// @icon         data:image/svg+xml;base64,${(await readFile('assets/icon.svg')).toString('base64')}
${lines('match', manifest.content_scripts[0].matches)}
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
${lines('connect', hosts)}
// @run-at       document-end
// @noframes
// ==/UserScript==

// Bundled from TypeScript with esbuild, not minified. Contains no third-party libraries.
`;

await rm('dist', { recursive: true, force: true });
await mkdir('dist/extension/icons', { recursive: true });

const [, userscript] = await Promise.all([
  build({
    ...shared,
    entryPoints: ['background', 'content', 'page', 'popup', 'manager'].map((name) => `src/extension/${name}.ts`),
    outdir: 'dist/extension',
  }),
  build({ ...shared, entryPoints: ['src/userscript/main.ts'], outfile: 'dist/upspeed.user.js', banner: { js: header }, metafile: true }),
  cp('src/extension/_locales', 'dist/extension/_locales', { recursive: true }),
  cp('src/extension/popup.html', 'dist/extension/popup.html'),
  cp('src/extension/manager.html', 'dist/extension/manager.html'),
  cp('LICENSE', 'dist/extension/LICENSE'),
  ...[16, 32, 48, 128].map((size) => cp(`assets/icon-${size}.png`, `dist/extension/icons/icon-${size}.png`)),
]);

// Greasy Fork requires bundled libraries to be credited, and the header says there are none.
const libraries = Object.keys(userscript.metafile.inputs).filter((file) => file.includes('node_modules'));
if (libraries.length) throw new Error(`Name these libraries and their versions in the userscript header: ${libraries.join(', ')}`);

await writeFile('dist/extension/manifest.json', `${JSON.stringify({ ...manifest, version }, null, 2)}\n`);
console.log(`Built UpSpeed ${version}: dist/extension, dist/upspeed.user.js`);
