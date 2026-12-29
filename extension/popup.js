const $ = (id) => document.getElementById(id);

async function show() {
  const d = await chrome.storage.local.get(["fraser", "innlogget", "hentet", "feil", "sokevalg"]);
  const all = d.fraser ?? [];
  const own = all.filter((p) => p.own).length;
  $("status").textContent = d.hentet
    ? `${all.length - own} fellesfraser${d.innlogget ? ` og ${own} egne` : ". Logg inn på legeassistent.no for egne fraser"}. Hentet ${new Date(d.hentet).toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" })}.`
    : "Frasene er ikke hentet ennå.";
  $("feil").hidden = !d.feil;
  $("feil").textContent = d.feil ? `Siste henting feilet (${d.feil}). Lagrede fraser virker fortsatt.` : "";
  $("sokevalg").value = d.sokevalg ?? "siste";
}

$("hent").addEventListener("click", async () => {
  $("hent").disabled = true;
  await chrome.runtime.sendMessage({ type: "hent" });
  await show();
  $("hent").disabled = false;
});
$("sokevalg").addEventListener("change", (e) => chrome.storage.local.set({ sokevalg: e.target.value }));
$("endre").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));

async function site() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const r = await chrome.tabs.sendMessage(tab.id, { type: "vert" }, { frameId: 0 }).catch(() => null);
  if (!r) return;
  $("siderad").hidden = false;
  $("vert").textContent = r.host;
  $("side").checked = r.pa;
  $("side").addEventListener("change", async (e) => {
    const { avslatt = [] } = await chrome.storage.local.get("avslatt");
    const rest = avslatt.filter((x) => x !== r.host);
    await chrome.storage.local.set({ avslatt: e.target.checked ? rest : [...rest, r.host] });
  });
}

chrome.commands.getAll().then((list) => {
  const c = list.find((x) => x.name === "hurtigsok");
  if (c?.shortcut) $("snarvei").textContent = c.shortcut;
});
show();
site();
