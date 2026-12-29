/* Runs only on legeassistent.no: lets the phrase page talk to the extension. */
(() => {
  const PAGE = "legeassistent-side";
  const EXT = "legeassistent-utvidelse";
  const post = (m) => window.postMessage({ kilde: EXT, ...m }, location.origin);
  const send = (m) => {
    try {
      return chrome.runtime.sendMessage(m).catch(() => null);
    } catch {
      return Promise.resolve(null); // the extension was updated; reload the page
    }
  };

  window.addEventListener("message", async (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.kilde !== PAGE) return;
    const d = e.data;
    if (d.type === "hallo") post({ type: "her", smart: true });
    if (d.type === "oppdater") send({ type: "hent" });
    if (d.type === "sett-inn" && typeof d.text === "string" && d.text.length <= 20000) {
      const r = await send({ type: "sett-inn", text: d.text });
      if (r) post({ type: "resultat", id: d.id, ...r });
    }
  });
  post({ type: "her", smart: true });
})();
