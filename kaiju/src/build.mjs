import { build } from 'esbuild'; import fs from 'fs';
const D = process.argv.includes('--debug');
const r = await build({ entryPoints: ['src/game.js'], bundle: true, minify: !D, format: 'esm', write: false, define: { DEBUG: String(D) }, loader: { '.mp3': 'dataurl' }, legalComments: 'none', target: 'es2022' });
const b64 = f => fs.readFileSync(f).toString('base64'), F = (n, w, f) => `@font-face{font-family:"${n}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource/' + f)}) format("woff2")}`;
const fonts = F('Big Shoulders Display', 800, 'big-shoulders-display/files/big-shoulders-display-latin-800-normal.woff2') + F('Barlow', 400, 'barlow/files/barlow-latin-400-normal.woff2') + F('Barlow', 600, 'barlow/files/barlow-latin-600-normal.woff2');
const KR = D ? `{pack:'./pack.zip',explore:'./explore.mp3',boss:'./boss.mp3'}` : fs.readFileSync('kr.json', 'utf8').trim();
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), out = D ? 'debug' : 'dist'; fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + '/index.html', fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('/*KR*/', () => KR).replace('/*GAME*/', () => js)); console.log(out, (js.length / 1024 | 0) + 'KB');
