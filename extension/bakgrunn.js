/* Service worker: fetches phrases, opens the quick search and routes double clicks. */
importScripts("kjerne.js");
const SITE = "https://www.legeassistent.no";

let syncing = null;
function sync() {
  syncing ??= doSync().finally(() => (syncing = null));
  return syncing;
}

async function doSync() {
  try {
    // The site's own login cookie decides whether personal phrases are included.
    const res = await fetch(`${SITE}/api/fraser/pakke`, { credentials: "include", cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.felles) || !Array.isArray(data.egne)) throw new Error("Uventet svar");
    await chrome.storage.local.set({ fraser: LAFraser.fromPackage(data), innlogget: Boolean(data.innlogget), hentet: Date.now(), feil: null });
    return { ok: true };
  } catch (e) {
    // Keep the phrases we have, so everything works offline.
    await chrome.storage.local.set({ feil: String(e?.message ?? e) });
    return { ok: false };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("hent", { periodInMinutes: 30 });
  sync();
});
chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("hent", { periodInMinutes: 30 });
  sync();
});
chrome.alarms.onAlarm.addListener((a) => a.name === "hent" && sync());

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "hurtigsok" && tab?.id) chrome.tabs.sendMessage(tab.id, { type: "apne-sok" }).catch(() => undefined);
});

/** Puts the text in the field the user last had the cursor in, and shows that tab. */
async function insertLast(text) {
  const { sisteFelt } = await chrome.storage.session.get("sisteFelt");
  if (!sisteFelt) return { ok: false, reason: "ingen-felt" };
  let r;
  try {
    r = await chrome.tabs.sendMessage(sisteFelt.tabId, { type: "sett-inn-sist", text }, { frameId: sisteFelt.frameId });
  } catch {
    r = null; // the tab is closed or has moved to another page
  }
  if (!r?.ok) return { ok: false, reason: r?.reason ?? "ingen-felt" };
  try {
    await chrome.tabs.update(sisteFelt.tabId, { active: true });
    await chrome.windows.update(sisteFelt.windowId, { focused: true });
  } catch {
    /* the text is in place even if the tab could not be shown */
  }
  return r;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === "felt" && sender.tab) {
    chrome.storage.session.set({ sisteFelt: { tabId: sender.tab.id, windowId: sender.tab.windowId, frameId: sender.frameId } });
    return;
  }
  if (msg.type === "hent") {
    sync().then(reply);
    return true;
  }
  if (msg.type === "sett-inn") {
    insertLast(String(msg.text)).then(reply);
    return true;
  }
});
