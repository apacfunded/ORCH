// Single data interface used by every page: window.CapAPI
//   getPlatformStats() listMarkets(opts) getMarket(id) getCandles(id,tf) getTrades(id|'all')
//   subscribe(event,cb) quote(side,id,usd,lev) trade(side,id,usd,lev)
// To go live: set CapConfig.DEMO_DATA=false and implement the same methods below
// against real price feeds (Pyth for stocks and crypto, onchain pools for memecoins) and the Capital program.
(function(){
  const Live={
    // TODO real API: replace each method.
    ...window.CapMock
  };
  window.CapAPI = window.CapConfig.DEMO_DATA ? window.CapMock : Live;
})();
