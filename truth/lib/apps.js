// Which app a trade came from. Trading apps take their fee inside the swap, so their fee wallet (or their own
// router program) is one of the transaction's accounts. Wallet lists come from DefiLlama's open-source fee
// trackers (github.com/DefiLlama/dimension-adapters, fees/*). When no app is found, the trade is labelled by
// where it traded: pump.fun's curve, PumpSwap or Jupiter.
const RAW = {
  axiom: ['Axiom', 'axiom.trade', 'FLASHX8DrLbgeR8FcfNV1F5krxYcYMUdBkrP1EPBtxB9 4FobGn5ZWYquoJkxMzh2VUAWvV36xMgxQ3M7uG1pGGhd 4V65jvcDG9DSQioUVqVPiUcUY9v6sb6HKtMnsxSKEz5S 4kuG6NsAFJNwqEkac8GFDMMheCGKUPEbaRVHHyFHSwWz 5BqYhuD4q1YD3DMAYkc1FeTu9vqQVYYdfBAmkZjamyZg 5L2QKqDn5ukJSWGyqR4RPvFvwnBabKWqAqMzH4heaQNB 76sxKrPtgoJHDJvxwFHqb3cAXWfRHFLe3VpKcLCAHSEf 7LCZckF6XXGQ1hDY6HFXBKWAtiUgL9QY5vj1C4Bn1Qjj 7oi1L8U9MRu5zDz5syFahsiLUric47LzvJBQX6r827ws 846ah7iBSu9ApuCyEhA5xpnjHHX7d4QJKetWLbwzmJZ8 86Vh4XGLW2b6nvWbRyDs4ScgMXbuvRCHT7WbUT3RFxKG 8m5GkL7nVy95G4YVUbs79z873oVKqg2afgKRmqxsiiRm 8vFGAKdwpn4hk7kc1cBgfWZzpyW3MEMDATDzVZhddeQb 9kPrgLggBJ69tx1czYAbp7fezuUmL337BsqQTKETUEhP AaG6of1gbj1pbDumvbSiTuJhRCRkkUNaWVxijSbWvTJW CeA3sPZfWWToFEBmw5n1Y93tnV66Vmp8LacLzsVprgxZ DKyUs1xXMDy8Z11zNsLnUg3dy9HZf6hYZidB6WodcaGy DYVeNgXGLAhZdeLMMYnCw1nPnMxkBN7fJnNpHmizTrrF DZfEurFKFtSbdWZsKSDTqpqsQgvXxmESpvRtXkAdgLwM H2cDR3EkJjtTKDQKk8SJS48du9mhsdzQhy8xJx5UMqQK Hbj6XdxX6eV4nfbYTseysibp4zZJtVRRPn2J3BhGRuK9 AxiomRM2kX8uUAw3R5ZqKvvgnkN8uwvTTZw5BvYNs5uY AxiomRXZAq1Jgjj9pHmNqVP7Lhu67wLXZJZbaK87TTSk AxiomRYAid8ZDhS1bJUAzEaNSr69aTWB9ATfdDLfUbnc'],
  gmgn: ['GMGN', 'gmgn.ai', '3t9EKmRiAUcQUYzTZpNojzeGP1KBAVEEbDNmy6wECQpK 69SNcRC8NqjHBSXEcugCN5oFKRQoKmddmWzZYc3tqtxk 6TxjC5wJzuuZgTtnTMipwwULEbMPx5JPW3QwWkdTGnrn 7sHXjs1j7sDJGVSMSPjD1b4v3FD6uRSvRWfhRdfv5BiA BB5dnY55FXS1e1NXqZDwCzgdYJdMCj3B92PU6Q5Fb6DT BCNsHAH2887uUF4gdZsph28oNYbgpjgrtVk7Fi7yN67t ByRRgnZenY6W2sddo1VJzX9o4sMU4gPDUkcmgrpGBxRy DXfkEGoo6WFsdL7x6gLZ7r6Hw2S6HrtrAQVPWYx2A1s9 DymeoWc5WLNiQBaoLuxrxDnDRvLgGZ1QGsEoCAM7Jsrx EzcD6Kc7GYBqBdRo6Lnv3YiwpAUtxYtb5xKWw8r7Q7H8 HeZVpHj9jLwTVtMMbzQRf6mLtFPkWNSg11o68qrbUBa3 Tw5uhE2uyApRCt9LqN6qMSiEeLYvzvC3P5ToEvTeGEi dBhdrmwBkRa66XxBuAK4WZeZnsZ6bHeHCCLXa3a8bTJ'],
  photon: ['Photon', 'photon-sol.tinyastro.io', 'AVUCZyuT35YSuj4RH7fwiyPu82Djn2Hfg7y2ND2XcnZH'],
  bloom: ['Bloom', 'bloombot.app', 'b1oomGGqPKGD6errbyfbVMBuzSC8WtAAYo8MwNafWW1 2PjC7fw76prHWxP4sKRnvjUdXT5QX4AKeKSXMeJsigfb 3SSV7AbKcjgtUrTQXM8QuJroLBbSnmEAQerYHGHT6yiV 3YtdHj6fyWtxax9mEcyXsah5Gff2E8C9cBPLa6DSDLcy 5iJius1vmqAAUYYYU8fHLAJR9Mf2F8tYAZLfrG7VCYu4 5sUSHnxvcKzDkkj9xQuxj5rzqj1bkvnwMUVQbfRMtJpY 6yjgxVSev9QRe7CB3H3xziWysgtCa3qEuwnUWQQuQfAi 77k7gzmr7UAtGUrWeL3oA5ZHvmufavZWFzCkQstb3w1c 7HeD6sLLqAnKVRuSfc1Ko3BSPMNKWgGTiWLKXJF31vKM 7P7sHjhTeSCdeR6zD8MmLA3yvE8gUvHXztHhgpSQ6S72 7uobGeZaqfMELPLPTPkk14eijBFCiWmVdXjzrpQTKciZ 8LMsKein81fYRsoyvMjNhNrTiZu5WsS1uqM9itSJZY8N 9JcLbWSVjBMujSfqxUBeZgFwgTu9VJZVfXoYzeu5WQxB 9PbhcxBs4u6v6a21seg1SGCNxhqSVb2rChDHgSBZhjm8 BdiaKYXV69zuu2iJmPapxvoRS3Y1xuK875V4zDLoQs5f Bu1WfCjd8xF3VhArDWf1CgiDu6r3dbmu5hVrWo8QrZKy C9zDTyy9GeuoZNoTuJ5fXcx8KH6KWzecyU5Pie1tuUAe CTyFguG69kwYrzk24P3UuBvY1rR5atu9kf2S6XEwAU8X EgMp6MRqnJ7RNiJAMymXA518bma8pfsuqCp6RdcJpx5e FBaFVAhRztehfyY1eGufZZib7XpvZZG53HkM6nGzaoG sBWcWyiG51qdad9f7xkJPe4vjkQyNBw1TZF3wG5p3NN toAPhdPcxDZsm2ziAgKcLLb5FMvhsUxqWpRvxTnYfnP'],
  bullx: ['BullX', 'bullx.io', '9RYJ3qr5eU5xAooqVcbmdeusjcViL5Nkiq7Gske3tiKq F4hJ3Ee3c5UuaorKAMfELBjYCjiiLH75haZTKqTywRP3'],
  trojan: ['Trojan', 'trojan.com', '2jwHNxavSoMZMEDbT1eV9PcPt5dDcayCqM6MkgaPpmWQ 65gDv7pZQCZELsNpNYSFEBtNFpWZAbxmRFB6BGMqFkHH 8jgg7moFJkHyTtAv9M6RBSPMp2oXeXhuiUMKW8YbYCWn 92Med3qeK7duC5iiYsHX38H2f2twJfRsSx93oNrza2VH 9yMwSPk9mrXSN7yDHUuZurAh1sjbJsfpUqjZ7SvVtdco BWgb8wR1FEGiu1jCDSKuHKf752W27b4iN6SvoNCiK4qp CvdzGdvw9P4eo1wHFCESKqKCtZ3yMaKVydfMJpyKv4pr DrXMnPrFSiHA4JKKrSktTbAFrfvQCixHKvD7zGHxkzJP'],
  fomo: ['Fomo', 'fomo.family', 'R4rNJHaffSUotNmqSKNEfDcJE8A7zJUkaoM5Jkd7cYX'],
  bonkbot: ['BONKbot', 'bonkbot.io', '4mNSrPhWCEUuCH3L4LMfeyiNyDBvJcFVU1PwYpybnyhJ 572baVHC2MxXeNQfqtDsjYdHqeGABmquvGD4fc57Ra8M 6BSxVeqT3bcjYW8jFjxr2Df5kf4BoGefWaeJAuEpKLJX 6Su3CvAxazKcjQLRBJyMVbToM9zdT12VnY7pdj2NEAXH 84DGj4Qpypcaa5uxdzphYzkutEUTvxLWSuWq3BoJLxkp HvDzh6pzvjukAFUSajhkFgumhMLCUMjhMdFABbuc9YqL ZG98FUCjb8mJ824Gbs6RsgVmr1FhXb2oNiJHa2dwmPd FBYmU5XbRgX2DV2i2SpPPpHpXmf6mdZS98wQChmUyMba'],
  nova: ['Nova', 'tradeonnova.io', 'noVakKQGTTjpHARvecAUbVnc85AatCLm3ijDFk8JXZB'],
  maestro: ['Maestro', 'maestrobots.com', 'BNuebGMyAsrLytsS13whc3qUqbnM9mVwUJcumD31m5zA FRMxAnZgkW58zbYcE7Bxqsg99VWpJh6sMP5xLzAWNabN MaestroUL88UBnZr3wfoN7hqmNWFi3ZYCGqZoJJHE36'],
  banana: ['Banana Gun', 'bananagun.io', '47hEzz83VFR23rLTEeVm9A7eFzjJwjvdupPPmX3cePqF 4BBNEVRgrxVKv9f7pMNE788XM1tt379X9vNjpDH2KCL7 8r2hZoDfk5hDWJ1sDujAi2Qr45ZyZw5EQxAXiMZWLKh2'],
  mevx: ['MevX', 'mevx.io', '3kxSQybWEeQZsMuNWMRJH4TxrhwoDwfv41TNMLRzFP5A 4Lpvp1q69SHentfYcMBUrkgvppeEx6ovHCSYjg4UYXiq BS3CyJ9rRC4Tp8G7f86r6hGvuu3XdrVGNVpbNM9U5WRZ 4DGMLhJqTBAB9xs1FodvXrfbdo5YqPSfDRaK1KZFXd1V'],
  phantom: ['Phantom', 'phantom.com', '25mYnjJ2MXHZH6NvTTdA63JvjgRVcuiaj6MRiEQNs1Dq 2rQZb9xqQGwoCMDkpabbzDB9wyPTjSPj9WNhJodTaRHm 2xaPstY4XqJ2gUA1mpph3XmvmPZGuTuJ658AeqX3gJ6F 8psNvWTrdNTiVRNzAgsou9kETXNJm2SXZyaKuJraVRtf 9gnLg6NtVxaASvxtADLFKZ9s8yHft1jXb1Vu6gVKvh1J 9yj3zvLS3fDMqi1F8zhkaWfq8TZpZWHe6cz1Sgt7djXf CnmA6Zb8hLrG33AT4RTzKdGv1vKwRBKQQr8iNckvv8Yg D1NJy3Qq3RKBG29EDRj28ozbGwnhmM5yBUp8PonSYUnm DWxU1Ew5yjFebSui8xzRYPE3FwgGzp8F1iKcQFyUezJX Dsx5h4jk8vyQjd8B9JF9cydNTz87KgPqUG2QCGH9PjCh wtpXRqKLdGc7vpReogsRugv6EFCw4HBHcxm8pFcR84a'],
  vector: ['Vector', 'vec.fun', '5Arp4KGGXdobT8LxSBLRLUDYEa3rh77frgEYsvTHTYka 5W3rMZSgus2mQVb2dYA9qR8Z1YLzcu5fjBNm8P3wmoEw 66eUcZJT8BNQZoGiLGfv9yBts2uxWQxCy3UuBnDT5rG1 7etTJL5WnHidy4AD1JbwBo76BtPtnxAmRRbG7un6QjYX 8YihpEuQnMoRYgRPdWSPbVLXmP8Fwzzbr8YZCYY6Fmf1 9ZeKZdYzVii2a22ajnXSkVrqkwkkyjWpkjT3oVyEqw46 9umoGVjHCM5mm4UTyjq9QstAvg2DxdhgdECBuqkjji6x BtqgEzQDCH3JFjJ6hFRsQB7Aacg9zmV6yDR96vH5vyC5 EvMii962PiDkygT6qHWVTDamadqhDyHu4Mco7aNfRsp8 GdZJRqonwzeWRneFVrniwU5PeQqJa7bB8G12qdQqhU1H'],
  pepeboost: ['Pepeboost', 'pepeboost.io', '2f8gAJNKSnExjh4wVgdxKE6svjEsnb8bBmELVrXXJ65L 2ueykkCaYkrcYKZ2PFUqQ2zaUB8YxNX3fBhqoRbKQqEh 34rCZdYypP5wL9yEaifLDZqvC212SaymKaTKrDddJWda 3EeZs2WdcBU1PzK2RWd6xNCz3UknabChSEMiBpzrgh7q 3GyfBtcgtuhnwTHviyoe5mhugAx7NNxzW2NFTbwp9Nmi 55HnPvtQcwKa6jsN7gHYg5Uz7KXuoVs6N8LxHpGsxrxa 56RCd1X6js6M356kkgvKBF7rj4jCNphUSefSnFnBfGca 5EU1qXt5Qyfx4CCT9FT3bCvDrP295h3Yck21ENyA5iXK 5Z5VNoHtQwAnx3is2PJbUmMUjEFxcjZz9WQmTdccrBkX 61NSRVVbruz4wrHrW5p3uMXTknpmJ1XqpcDT876YQVHz 6ggPoVSC7mi867dnqxMMS3TeiPwnR8J8nxxogYczc2Px 6pfkQWNZUWEkLe72euTPvwsZxqpV6EUnJnBjS5YUN82C 79gUQP8xFnrvZxxnnKRKaVWgKNPtG7mKoThxxznKLxJ2 7CifH4CWTNLJzeZgP271pYHGDqMN6gmqqGC2ha9KZFZn 7V52VbHongAp2fLgjqybQy2eZEBR4FuCtG3YMEFGYPdH 7iJdf8qhEKwDoCnZShfRHij53Wyov4uqqW7TyoGSbfSN 7n1s3iCtMVHjtPnbVj53LaYZVAaEnUWyRLyDU2bV2uvn 8MygFrHikTNF1oVu9inJZPpi3wP5n6mQn2bRJSpJvo4p 8o4BBZ6PPCLZvVhyK9ReMiDCMuhMjzE1kd8BHZaknywv 96RvVzgKwhi51a9y1sLAhkqp63m5duwmQGvJDikVcyBQ'],
  stbot: ['Sol Trading Bot', 'solanatradingbot.com', '4vfFG2xGZsjXQgA6ZCTzA1PgUGLppFHY9eGnh3ZVGUuz 96aFQc9qyqpjMfqdUeurZVYRrrwPJG2uPV6pceu4B1yb 9w92rN19VgFBCR8qLvxRkFpQCbHNYxkCN1VH91DT8Uxq A7XTexV13EPnhtH55qhT7qmFkgYCMAMnfXk89VWu9PCJ BTQyUXhxiLrFPD5JUANCwg4ViibmNY39McmWk4bVNxLA F34kcgMgCF7mYWkwLN3WN7KrFprr2NbwxuLvXx4fbztj GreGavLfh5sK1BeQ2WYvmk352wbyNNzQdCmqWCV8QSib HEPL5rTb6n1Ax6jt9z2XMPFJcDe9bSWvWQpsK7AMcbZg K1LRSA1DSoKBtC5DkcvnermRQ62YxogWSCZZPWQrdG5'],
};
// Where it traded, used only when no app was found.
const VENUES = [
  ['jupiter', 'Jupiter', 'jup.ag', 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'],
  ['pumpswap', 'PumpSwap', 'pump.fun', 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'],
  ['pump', 'pump.fun', 'pump.fun', '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'],
];

const BY_ADDR = new Map();
export const APPS = {};
for (const [id, [name, domain, list]] of Object.entries(RAW)) { APPS[id] = { id, name, domain }; for (const a of list.split(/\s+/)) BY_ADDR.set(a, id); }
for (const [id, name, domain] of VENUES) APPS[id] = { id, name, domain, venue: true };

// keys: every account in the transaction (static + loaded from lookup tables).
export function appOf(keys) {
  for (const k of keys) { const id = BY_ADDR.get(k); if (id) return id; }
  const set = new Set(keys);
  for (const [id, , , prog] of VENUES) if (set.has(prog)) return id;
  return null;
}

// A small logo (the app's site icon) with its name. If the icon can't load, the name alone shows.
export function appBadge(id, esc = (s) => s) {
  const a = APPS[id]; if (!a) return '<span class="appb none">–</span>';
  return `<span class="appb${a.venue ? ' venue' : ''}" title="${esc(a.venue ? 'Traded on ' + a.name + ' (no trading app found)' : 'Through ' + a.name)}"><img src="https://www.google.com/s2/favicons?domain=${esc(a.domain)}&sz=64" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">${esc(a.name)}</span>`;
}
