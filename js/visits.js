// Counts visits with GoatCounter (https://caelumop.goatcounter.com): no cookies, no names.
// Every page loads this file. It waits until the page has shown its content, so the count can
// never hold the page up; offline or blocked by an ad blocker, the visit is just not counted.
(function () {
  // Only the published site counts: not a preview, a test, or someone else's copy of Brova.
  if (location.hostname !== "caelumop.github.io") return;

  // The address says which page it is. Only the parts that name a page are kept, and always written
  // the same way, so one chapter or exam is one line in the list.
  function pagePath() {
    const given = new URLSearchParams(location.search);
    const kept = new URLSearchParams();
    for (const name of ["course", "ch", "id", "view", "mode"]) {
      const value = given.get(name);
      if (value) kept.set(name, value.toLowerCase());
    }
    const page = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
    const query = kept.toString();
    return query ? `${page}?${query}` : page;
  }

  window.goatcounter = { path: pagePath };

  let started = false;
  function start() {
    if (started) return;
    started = true;
    titleSet.disconnect();
    const script = document.createElement("script");
    script.async = true;
    script.dataset.goatcounter = "https://caelumop.goatcounter.com/count";
    script.src = "https://gc.zgo.at/count.js";
    document.head.append(script);
  }

  // A page sets its title ("Ch 5: … · SEC3205") once its content has loaded, and GoatCounter shows
  // that title in the list. A page that never gets there (a broken link) is counted after 10 seconds.
  const titleSet = new MutationObserver(start);
  titleSet.observe(document.querySelector("title"), { childList: true });
  setTimeout(start, 10000);
})();
