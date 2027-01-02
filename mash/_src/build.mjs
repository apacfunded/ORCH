import { build } from 'esbuild'; import fs from 'fs'; import crypto from 'crypto';
const out = process.argv[2] || 'dist', base = process.argv[3] ?? '/mash/'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const r = await build({ entryPoints: { app: 'src/app.js' }, bundle: true, splitting: true, format: 'esm', outdir: out + '/js', minify: true, entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]', metafile: true, target: 'es2022' });
const js = Object.keys(r.metafile.outputs).find(k => r.metafile.outputs[k].entryPoint === 'src/app.js').replace(out + '/', '');
const css = (fs.readFileSync('src/site.css', 'utf8') + fs.readFileSync('src/style-game.css', 'utf8')); const cn = 'site-' + crypto.createHash('md5').update(css).digest('hex').slice(0, 8) + '.css'; fs.writeFileSync(out + '/' + cn, css); fs.copyFileSync('archivo.woff2', out + '/archivo.woff2'); if (fs.existsSync('og.jpg')) fs.copyFileSync('og.jpg', out + '/og.jpg');
fs.writeFileSync(out + '/index.html', fs.readFileSync('src/index.html', 'utf8').replace('<base href="__BASE__">\n', '').replace('__CSS__', base + cn).replace('__JS__', base + js).replace('href="archivo.woff2"', `href="${base}archivo.woff2"`));
console.log(js, cn, fs.readdirSync(out + '/js').length);
