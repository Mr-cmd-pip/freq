// Renders apps/web/public/og.png (1200x630): the share preview for links to Freq. Run: node scripts/gen-og.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname;
const font = (f) => `data:font/woff2;base64,${readFileSync(root + f).toString('base64')}`;
const html = `<style>
@font-face{font-family:G;src:url(${font('node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2')});font-weight:100 900}
body{margin:0;width:1200px;height:630px;background:#101012;color:#f3f3f1;font-family:G,system-ui;position:relative;overflow:hidden}
.w{position:absolute;left:80px;top:72px;font-size:44px;font-weight:700;letter-spacing:.14em}.w i{color:#b9a2ff;font-style:normal}
h1{position:absolute;left:80px;top:190px;margin:0;width:560px;font-size:68px;line-height:1.04;font-weight:650;letter-spacing:-.02em}
p{position:absolute;left:80px;top:470px;width:520px;margin:0;font-size:26px;line-height:1.35;color:rgba(243,243,241,.62)}
.l{position:absolute;left:700px;width:420px;font-size:46px;font-weight:650;line-height:1.2;color:rgba(243,243,241,.28)}
.l b{color:#f3f3f1;font-weight:650}.l span{color:#b9a2ff}
</style><body><div class=w>FREQ<i>.</i></div>
<h1>Music with lyrics that follow along</h1>
<p>An independent music discovery and lyrics platform.</p>
<div class=l style="top:150px">Every line finds</div><div class=l style="top:215px">its moment, <span>word</span></div><div class=l style="top:280px"><b>by <span>word</span></b></div><div class=l style="top:345px">as the song moves</div><div class=l style="top:410px">on.</div></body>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html); await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: root + 'apps/web/public/og.png' }); await b.close(); console.log('wrote og.png');
