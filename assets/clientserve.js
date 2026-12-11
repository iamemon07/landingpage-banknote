// ClientServe AI chatbot, the same loader as the RemitLand app (Front-end/index.html), so "Report A Problem" opens
// the same chat. Kept identical to the app's snippet: when that one changes, copy it here.
// Guests are not identified (no setAuth): the chat gets the request ID in its prefilled message instead.
(function () {
  window.ClientServe = window.ClientServe || { q: [] };
  window.ClientServe.setAuth = window.ClientServe.setAuth || function (a) {
    window.ClientServe.q.push(["setAuth", a]);
  };
  window.ClientServe.clearAuth = window.ClientServe.clearAuth || function () {
    window.ClientServe.q.push(["clearAuth"]);
  };
  window.ClientServe.open = window.ClientServe.open || function (opts) {
    window.ClientServe.q.push(["open", opts]);
  };
  window.ClientServe.close = window.ClientServe.close || function () {
    window.ClientServe.q.push(["close"]);
  };
  var EMBED_ORIGIN = "https://clientserve.ai";
  var EMBED_URL = EMBED_ORIGIN + "/chatbot-embed.js";

  function createEmbedScript() {
    var script = document.createElement("script");
    script.dataset.businessId = "cmuq8qt10002vouqtojo8dc57";
    script.dataset.apiBase = "https://api.clientserve.ai/api";
    script.dataset.primaryColor = "#eab308";
    script.dataset.gradientTo = "#a16207";
    script.dataset.surfaceColor = "#141004";
    script.dataset.position = "bottom-right";
    return script;
  }

  // Fallback: the unpatched embed (always sees the real route).
  function loadEmbedFromSrc() {
    var script = createEmbedScript();
    script.src = EMBED_URL;
    script.async = true;
    document.head.appendChild(script);
  }

  // Same approach as mobile: patch the embed so it reads
  // window.__CS_PAGE_PATH__ (set by Report a Problem) and falls back to
  // the real route everywhere else. Run it inline, so pin its origin.
  fetch(EMBED_URL)
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.text();
    })
    .then(function (source) {
      var originLine = "var appOrigin = scriptUrl.origin;";
      var pathReads = 0;
      var patched = source.replace(/window\.location\.pathname/g, function () {
        pathReads += 1;
        return "(window.__CS_PAGE_PATH__ || window.location.pathname)";
      });
      if (!pathReads || patched.indexOf(originLine) === -1) {
        throw new Error("embed format changed");
      }
      patched = patched.replace(
        originLine,
        "var appOrigin = " + JSON.stringify(EMBED_ORIGIN) + ";"
      );
      var script = createEmbedScript();
      script.textContent = patched;
      document.head.appendChild(script);
    })
    .catch(function (err) {
      console.warn("[ClientServe] Page path patch skipped:", err);
      loadEmbedFromSrc();
    });
})();
  
