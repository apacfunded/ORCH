import fs from 'fs';const OUT='/home/claude/orch/strike/';const V=process.env.V||'1';
const LOGO='<svg viewBox="42 34 320 320" aria-hidden="true"><g fill="var(--tx)" class="dots"><circle cx="215.9" cy="56.3" r="14.5"/><circle cx="119.5" cy="74.4" r="14.5"/><circle cx="202.5" cy="104.6" r="23.5"/><circle cx="309.5" cy="110.3" r="19.8"/><circle cx="142.6" cy="115.6" r="20"/><circle cx="255.3" cy="140.9" r="27.5"/><circle cx="60.4" cy="149.5" r="14.5"/><circle cx="106" cy="162.3" r="20"/><circle cx="263.2" cy="206.2" r="27.5"/><circle cx="109.7" cy="222.8" r="23.5"/><circle cx="334.6" cy="226" r="23.4"/><circle cx="222.7" cy="257.7" r="27.5"/><circle cx="65.7" cy="247.9" r="14.5"/><circle cx="157.6" cy="265.6" r="27.5"/><circle cx="259.3" cy="322.6" r="23.5"/><circle cx="140.6" cy="326" r="20"/></g><circle cx="179.4" cy="180.9" r="41.8" fill="var(--lg)"/></svg>';
const NAV=[['options','Options'],['new','New pairs'],['portfolio','Portfolio'],['learn','Learn']];
function page(slug,title,desc,main,js,{css='',prac=true,lwc=false,footer=true}={}){const R=slug?'../':'./';
const h=`<!DOCTYPE html>
<html lang="en" data-root="${R}" data-dir="up">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title><meta name="description" content="${desc}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:image" content="https://httpss.lol/strike/assets/og.png?v=${V}"><meta name="twitter:site" content="@strike_calls"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${R}assets/mark.svg?v=${V}" type="image/svg+xml">
<script>(function(){var t;try{t=JSON.parse(localStorage.getItem('strike:theme'))}catch(e){}document.documentElement.dataset.theme=t||'light'})()</script>
<link rel="preload" href="${R}assets/figtree.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preconnect" href="https://api.dexscreener.com"><link rel="preconnect" href="https://cdn.dexscreener.com">
<link rel="stylesheet" href="${R}assets/core.css?v=${V}"><style>${css}</style></head>
<body>
<header class="top"><div class="wrap"><a class="logo" href="${R}">${LOGO}<span>Strike</span></a>
<nav class="nav" aria-label="Main">${NAV.map(([s,n])=>`<a href="${R}${s}/"${s===slug||(slug==='trade'&&s==='options')?' aria-current="page"':''}>${n}</a>`).join('')}</nav><span class="sp"></span>
<button class="find" id="fbtn" aria-label="Search coins"><svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="9" r="6"/><path d="m14 14 4 4"/></svg><span>Search coins</span><kbd>/</kbd></button>
<a class="ic" href="https://x.com/strike_calls" target="_blank" rel="noopener" aria-label="Strike on X"><svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L1 2h6.4l4.4 5.9zm-1.1 18h1.7L6.3 3.9H4.4z"/></svg></a>
<button class="ic" id="tbtn" aria-label="Switch light or dark"><svg width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 2.5a7.5 7.5 0 0 1 0 15z" fill="currentColor"/></svg></button>
<button class="btn k s wbtn" id="wbtn">Sign in</button></div></header>
${prac?`<div class="prac"><b>Practice mode.</b> Live prices, practice money.<span class="hs"> Real SOL trading is not on yet.</span></div>`:''}
<main>${main}</main>
${footer?`<footer><div class="wrap"><nav aria-label="Footer"><a href="${R}options/">Options</a><a href="${R}new/">New pairs</a><a href="${R}portfolio/">Portfolio</a><a href="${R}learn/">Learn</a><a href="${R}learn/#pricing">How prices work</a><a href="https://x.com/strike_calls" target="_blank" rel="noopener">X @strike_calls</a></nav><p>Strike is in practice mode. Coin prices come from DEX Screener and chart history from GeckoTerminal. Option prices are model estimates, not offers. Options are high risk: a bought option can go to zero. Not financial advice, and not affiliated with any coin listed here or with any brokerage.</p><p>Charts by <a href="https://www.tradingview.com/" style="text-decoration:underline">TradingView</a>.</p></div></footer>`:''}
${lwc?`<script src="${R}assets/lwc.js"></script>`:''}<script src="${R}assets/core.js?v=${V}"></script>
<script>${js}</script></body></html>`;
fs.mkdirSync(OUT+slug,{recursive:true});fs.writeFileSync(OUT+(slug?slug+'/':'')+'index.html',h)}
const src=n=>fs.readFileSync('src/'+n,'utf8');
const P=[['','Strike: options on memecoins','Trade calls and puts on memecoins, or get paid on the bag you already hold.',{}],['options','Options on every coin | Strike','Live prices and option chains for memecoins on Solana.'],['trade','Trade options | Strike','Live chart, option chain and payoff for this coin.',{lwc:true}],['new','New pairs | Strike','Fresh Solana pairs, live, and when their options open.'],['portfolio','Portfolio | Strike','Your positions, profit and loss, and what your bags could earn.'],['learn','Learn options | Strike','Calls, puts and covered calls on memecoins, in plain words.']];
for(const[s,t,d,o]of P){const n=s||'home';page(s,t,d,src(n+'.html'),src(n+'.js'),{...o,css:src(n+'.css')})}
