import { build } from 'esbuild'; import fs from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, write: false, format: 'iife', target: 'es2021' });
const f = (n) => 'data:font/woff2;base64,' + fs.readFileSync(`node_modules/@fontsource-variable/${n}/files/${n}-latin-wght-normal.woff2`).toString('base64');
const css = fs.readFileSync('src/style.css', 'utf8').replace('__FD__', f('funnel-display')).replace('__FS__', f('funnel-sans'));
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const h = fs.readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', h); console.log((h.length / 1024).toFixed(0) + ' KB');
