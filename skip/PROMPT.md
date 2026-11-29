# SKIP — master build prompt

Build the website for **Skip ($SKIP)**, a Solana launchpad where coins that earn it migrate early. Ship it as ONE self-contained `index.html` (inline CSS and JS, Google Fonts only, no frameworks, no build step) that runs on GitHub Pages at `orch.lol/skip` and through the rewrite at `httpss.lol/skip`.

## 1. The product, in one breath
Every coin starts on a bonding curve. On a normal launchpad it must climb to about **$69K** to migrate. On Skip, a coin that proves a real community skips ahead:

| Gate | Migrates at | Holders | Volume | Top 10 hold |
|---|---|---|---|---|
| Tier 1 | **$25K** | 300+ | 150 SOL | under 25% |
| Tier 2 | **$40K** | 150+ | 80 SOL | under 35% |
| Standard | $69K | no goals | no goals | no goals |

A coin migrates at the first gate whose goals AND market cap it reaches. First buys are capped at 5 SOL. Nobody picks the cap; the coin earns it.

## 2. Brand
- **Logo:** a bold letter S drawn as one thick tube with round ends, glossy black ceramic, with a small cream ball resting on its top-right end. The ball is the coin that skipped.
- **Wordmark:** "SKIP" in the same construction. Every letter is a thick round-capped tube of glossy black ceramic with an orange rim light from below-right and a soft white specular streak from top-left. The S keeps its cream ball. The dot of the I is a second cream ball.
- **Palette:** obsidian `#0b0807`, surface `#15100c`, raised `#1d1611`, line `#2c221a`, cream text `#f6efe4`, muted `#a89784`, brand orange `#ff6a2b` (hover `#ff8a55`, deep `#c9461a`), success `#3ccf8e`, sell red `#ff5a4e`.
- **Type:** Syne 600 for display, DM Sans 400/500/600 for UI, a system monospace for addresses and the CA. Max three weights, nothing under 12px.
- **Voice:** short, verb-first, confident. "Launch a coin", "Skip the climb", "Earn it. Skip it." Errors never blame the user and always say how to fix it.

## 3. The signature moment: the SKIP hero
The center of the home page is the wordmark, huge (about 70% of the viewport width on desktop, full width on mobile), standing on a mirror floor in an obsidian hall.
- **Scene:** a warm orange "sun" glow low on the horizon behind the letters, slow ground fog, drifting dust motes, a faint perspective floor grid that fades into the distance, and a soft vignette.
- **Material:** built in SVG with layered strokes on the same paths: a blurred orange glow behind, a black base tube, a masked orange rim along the lower-right, a masked soft white sheen and a thin sharp specular line along the top-left, and a floor shadow. The cream balls are radial-gradient spheres with a highlight and a contact shadow.
- **Reflection:** the whole wordmark mirrored below the floor line, fading out, at low opacity.
- **Intro (about 2.4 s, once):** the tubes draw themselves in, letter by letter, from their start points. Then a cream ball drops from above, bounces twice, and comes to rest on the top-right end of the S, and the I's dot pops in with a small elastic bounce. Then an orange shockwave ring ripples across the floor.
- **Live light:** the specular streaks and the rim glow follow the pointer, and the wordmark tilts a few degrees toward it with CSS perspective. The light idles in a slow orbit when there is no pointer.
- **Under it:** the line "Skip the $69K climb." then one sentence of explanation, then two CTAs (Launch a coin, How it works) and the $SKIP CA pill (shows "Dropping soon" until a CA is set, then the CA with Copy and pump.fun buttons).
- Honor `prefers-reduced-motion`: show the final state with no animation.

## 4. Pages (hash router)
1. **Home:** hero; a slow marquee ticker of live events (launches, buys, gates opening, skips; falls back to the rules when there is no activity); the three gates as big cards (Tier 1 glows orange); the **Skip check** simulator; the "Close to skipping" grid; a three-step how-it-works; a closing orange CTA band.
2. **Coins:** search, filter chips (All, On the curve, Close, Skipped, Mine), sort (Newest, Market cap, Closest), grid of coin cards. Every coin card has an avatar, name, ticker, status pill, a progress rail with gate ticks that light orange when that gate's goals are met, market cap and holders.
3. **Coin page** (`#coin-<id>`): header with avatar, name, ticker, creator, age, status, market cap; chart with dashed lines at $25K, $40K and $69K (orange once that gate's goals are met); a "gates" rail showing where the coin is; goals per tier with bars; trades feed; buy/sell panel with quick amounts, a live quote and clear errors; top holders with percentages; about box; copy link and share on X.
4. **Launch:** name, ticker (auto-uppercased, letters and numbers), description, image upload (center-cropped) or color + initial avatar, optional first buy capped at 5 SOL, a rules box, and a live preview card. On submit, go straight to the new coin's page.
5. **Skipped:** stats (migrated, skipped early, through $25K, through $40K) and a table of every migrated coin with the gate it went through and how much curve it skipped.
6. **Rules:** tier table, what each goal measures, what happens at migration, FAQ (why migrate early, can it be faked, what if a coin misses every gate, can I pick my cap, what is $SKIP, is this live).

## 5. The Skip check simulator (home)
Three sliders: holders (0 to 500), volume in SOL (0 to 300) and top 10 share (5% to 100%). As they move, each goal chip ticks green or stays grey, and a result card says which gate the coin would migrate through ("Skips at $25K", "Skips at $40K" or "Migrates at $69K") along with how much curve it skips. A mini version of the gate scene animates the ball hopping over the gates it skips. It's the most satisfying thing on the page, so make it feel tactile.

## 6. Engine (keep exactly)
Constant-product bonding curve: `V0 = 30` virtual SOL, `K = 30 * 1.073e9`, supply 1e9, SOL priced at $150, `mcap = ((V0 + r)^2 / K) * supply * 150`. Buys and sells move `r`, add to volume, update balances, push trades and history, then check migration against the gates in order, then the $69K standard. State lives in `localStorage` (key `skip-site-v2`), with a demo wallet starting at 25 SOL; clicking the wallet adds 10. No seeded coins. Everything is clearly labeled demo until the launchpad is live.

## 7. Quality bar
- Layout holds from 375px to 1440px with no horizontal scroll. On mobile a bottom tab bar replaces the top nav.
- Tap targets are 44px or bigger, focus rings are visible, and every input has a real label.
- Animate only transform and opacity. Use easing tokens and no linear moves, except the marquee.
- No glassmorphism, no rainbow gradients, and one accent color.
- Empty states always offer the next action ("Launch a coin").
- Links: X @Leap_soll. Footer: "Demo mode. Example data until launch."
- Before shipping, test the full flow in a headless browser: launch, buy, push a coin through the $25K gate, then check the Skipped page. There should be zero console errors, plus screenshots at 1280 and 375.
