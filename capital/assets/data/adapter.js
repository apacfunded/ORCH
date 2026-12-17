// Single data interface used by every page: window.CapAPI
//   getPlatformStats() listCoins(opts) getCoin(id) getCandles(id,tf) getTrades(id|'all') getHolders(id)
//   subscribe(event,cb) quote(side,id,amount) trade(side,id,amount)
// To go live: set CapConfig.DEMO_DATA=false and implement the same methods below against your indexer.
(function(){
  const Live={
    // TODO real API: replace each method with calls to the Capital indexer / program.
    ...window.CapMock
  };
  window.CapAPI = window.CapConfig.DEMO_DATA ? window.CapMock : Live;
})();
