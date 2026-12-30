// Public crypto personalities and the wallets publicly attributed to them.
// how: "self" = the name is set on Hyperliquid by the wallet itself, "wide" = several independent sources, "one" = one source, unconfirmed.
export const KOLS = [
  ['0xb2b7e6563c2eba9113979aa04ad1b77313701a8c', 'Ansem', 'blknoiz06', 'wide', 'https://quantperp.fun/traders'],
  ['0x7fdafde5cfb5465924316eced2d3715494c517d1', 'BobbyBigSize', '', 'self', 'https://perpex.co/hyperliquid/explorer'],
  ['0x5078c2fbea2b2ad61bc840bc023e35fce56bedb6', 'James Wynn', 'JamesWynnReal', 'self', 'https://decrypt.co/322938/hyperliquid-trader-liquidated-100-million-bitcoin-bet-unravels'],
  ['0x020ca66c30bec2c4fe3861a94e4db4a498a35872', 'Machi Big Brother', 'machibigbrother', 'self', 'https://news.dropstab.com/research/machi-big-brother-one-of-the-most-watched-on-chain-traders'],
  ['0x1f250df59a777d61cb8bd043c12970f3afe4f925', 'AguilaTrades', 'AguilaTrades', 'wide', 'https://coinsprobe.com/trader-with-33-liquidations-and-37-64m-lost-returns-on-hyperliquid/'],
  ['0xbf732ea04197942783e34730ed6e0f6099575d58', 'Solana Doomer', '', 'wide', 'https://cryexc.josedonato.com/hl-addresses'],
  ['0xda744273f80b22412417f7cfe0503f3d721f987d', 'Flood', 'ThinkingUSD', 'wide', 'https://cryexc.josedonato.com/hl-addresses'],
  ['0x8def9f50456c6c4e37fa5d3d57f108ed23992dae', 'Loracle', '', 'wide', 'https://en.theblockbeats.news/news/63674'],
  ['0x0ddf9bae2af4b874b96d287a5ad42eb47138a902', 'pension-usdt.eth', '', 'wide', 'https://www.lookonchain.com/feeds/69074'],
  ['0x696d1265c8fc4f14797abebfae3c43ebfa9d8e28', 'frankdegods', 'frankdegods', 'one', 'https://quantperp.fun/traders'],
  ['0x2fbd041a069bb3d7099d55179169091cfeec4221', 'rasmr', 'rasmr_eth', 'one', 'https://quantperp.fun/traders'],
  ['0x1338a67b37aeaf796357d78501a0c3695c51c48e', 'kv4rl', '', 'one', 'https://quantperp.fun/traders'],
  ['0xeb0f432beecf10dcc828fc1e36a3386caf634637', 'Leo', '', 'one', 'https://quantperp.fun/traders'],
].map(([a, n, x, how, src]) => ({ a, n, x, how, src }));
export const COIN = /^(xyz:)?[A-Za-z0-9]{1,20}$/;
