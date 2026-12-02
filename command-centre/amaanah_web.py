"""The screens of the Amaanah family app (Control, Family, Watch), served to the
app by amaanah.py over the home Wi-Fi. Install alongside amaanah.py."""

PAGE = r'''<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Amaanah</title>
<style>
:root { --page:#FFF8E7; --card:#FFFFFF; --ink:#1F2937; --muted:#6B7280; --green:#14532D; --gold:#F5C542;
        --line:#E5E7EB; --soft:#F3EEDD; --red:#B91C1C; }
@media (prefers-color-scheme: dark) {
  :root { --page:#111827; --card:#1F2937; --ink:#F3F4F6; --muted:#9CA3AF; --green:#86EFAC; --line:#374151;
          --soft:#273244; --red:#F87171; }
}
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body { margin:0; background:var(--page); color:var(--ink); font:16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { padding:14px 16px 40px; max-width:760px; margin:0 auto; }
h1 { color:var(--green); font-size:28px; margin:4px 0 2px; }
h2 { font-size:18px; margin:0 0 8px; }
.sub { color:var(--muted); margin:0 0 14px; }
.card { background:var(--card); border-radius:20px; padding:16px 18px; margin:0 0 14px; }
.chips { display:flex; flex-wrap:wrap; gap:8px; margin:6px 0; }
.chip { border:1px solid var(--muted); background:transparent; color:var(--ink); border-radius:14px; padding:9px 13px; font:inherit; font-size:14px; }
.chip.on { background:var(--gold); border-color:var(--gold); color:#1F2937; font-weight:700; }
.btn { background:var(--green); color:#fff; border:0; border-radius:14px; padding:11px 16px; font:inherit; font-weight:600; }
@media (prefers-color-scheme: dark) { .btn { color:#0B2416; } }
.btn.small { padding:7px 12px; font-size:14px; }
.btn.ghost { background:transparent; color:var(--green); border:1px solid var(--green); }
input, select, textarea { font:inherit; color:var(--ink); background:var(--page); border:1px solid var(--line); border-radius:12px; padding:10px 12px; width:100%; }
.row { display:flex; gap:8px; align-items:center; }
.row > * { min-width:0; }
.grow { flex:1; }
.muted { color:var(--muted); font-size:14px; }
.item { display:flex; align-items:center; gap:10px; padding:9px 0; border-top:1px solid var(--line); }
.item:first-child { border-top:0; }
.item .x { background:none; border:0; color:var(--muted); font-size:18px; padding:4px 8px; }
.item input[type=checkbox] { width:22px; height:22px; accent-color:var(--green); flex:none; }
.done { text-decoration:line-through; color:var(--muted); }
pre.out { white-space:pre-wrap; font:13px/1.45 ui-monospace, monospace; margin:0; }
.bubble { background:var(--soft); border-radius:14px; padding:10px 12px; margin:8px 0; white-space:pre-wrap; font-size:14px; }
.bubble.me { background:var(--green); color:#fff; margin-left:20%; }
@media (prefers-color-scheme: dark) { .bubble.me { color:#0B2416; } }
#chatlog { max-height:340px; overflow-y:auto; }
.tabs { display:flex; gap:6px; overflow-x:auto; margin:0 0 14px; padding-bottom:4px; }
.tabs .chip { white-space:nowrap; }
.switch { display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-top:1px solid var(--line); }
.switch:first-of-type { border-top:0; }
.toggle { width:50px; height:30px; border-radius:15px; background:var(--line); position:relative; border:0; flex:none; }
.toggle::after { content:""; position:absolute; top:3px; left:3px; width:24px; height:24px; border-radius:12px; background:#fff; transition:left .15s; }
.toggle.on { background:var(--green); }
.toggle.on::after { left:23px; }
.big { font-size:26px; font-weight:700; color:var(--green); }
.grid { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:8px; }
.board { display:grid; gap:6px; margin:10px auto; }
.cell { aspect-ratio:1; border-radius:50%; background:var(--soft); border:0; font-size:28px; font-weight:700; color:var(--ink); }
.ttt .cell { border-radius:14px; }
.p1 { background:#DC2626 !important; } .p2 { background:var(--gold) !important; }
.ttt .p1, .ttt .p2 { background:var(--soft) !important; }
.ttt .p1::after { content:"✕"; color:#DC2626; } .ttt .p2::after { content:"◯"; color:#B45309; }
.last { outline:3px solid var(--green); }
#toast { position:fixed; left:50%; bottom:20px; transform:translateX(-50%); background:var(--ink); color:var(--page); padding:10px 16px; border-radius:14px; font-size:14px; display:none; max-width:90%; z-index:9; }
#banner { display:none; background:#FEF3C7; color:#92400E; padding:12px 16px; border-radius:14px; margin:0 0 14px; }
.bar { height:8px; border-radius:4px; background:var(--line); overflow:hidden; margin-top:4px; }
.bar > div { height:100%; background:var(--green); }
.bar.over > div { background:var(--red); }
</style>
</head>
<body>
<main>
  <div id="banner"></div>
  <div id="view"></div>
</main>
<div id="toast"></div>
<script>
"use strict";
const T = new URLSearchParams(location.search).get("t") || "";
const shown = new Set();
let D = null, ME = "", PEOPLE = [], feedAfter = 0, route = "", famTab = "overview", openGame = "", listOpen = "";
const $ = (s) => document.querySelector(s);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false)
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
function toast(t) { const el = $("#toast"); el.textContent = t; el.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => el.style.display = "none", 2600); }
function banner(t) { const b = $("#banner"); b.textContent = t || ""; b.style.display = t ? "block" : "none"; }

async function api(path, body) {
  let r;
  try {
    r = await fetch(path, { method: body ? "POST" : "GET", headers: { "X-Token": T, "Content-Type": "application/json" },
                            body: body ? JSON.stringify(body) : undefined });
  } catch (e) { banner("Can't reach the command centre. Amaanah's Control, Family and Watch work on the home Wi-Fi."); throw e; }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { banner("This phone isn't paired yet. Send /amaanah pair YOUR-NAME to the bot, then paste the code in More."); throw new Error("not paired"); }
  banner("");
  if (!r.ok) throw new Error(j.error || ("Error " + r.status));
  return j;
}
async function act(body) {
  try { await api("/api/act", body); await load(true); }
  catch (e) { toast(e.message); }
}
async function load(force) {
  const j = await api("/api/data" + (D && !force ? "?v=" + D.version : ""));
  if (j.same) return false;
  D = j; ME = j.me; PEOPLE = j.people;
  draw();
  return true;
}

// ---------------------------------------------------------------- helpers
const fmtTime = (t) => new Date(t * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const fmtDay = (t) => new Date(t * 1000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const today = () => new Date().toISOString().slice(0, 10);
const localDay = (t) => { const d = new Date(t * 1000); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const localToday = () => localDay(Date.now() / 1000);
function ago(t) {
  const m = Math.floor((Date.now() / 1000 - t) / 60);
  if (m < 1) return "just now"; if (m < 60) return m + " min ago";
  if (m < 1440) return Math.floor(m / 60) + " h " + (m % 60) + " min ago";
  return Math.floor(m / 1440) + " days ago";
}
const money = (v) => "£" + Number(v || 0).toFixed(2);
function field(id) { const el = document.getElementById(id); return el ? el.value.trim() : ""; }
function select(id, options, chosen) {
  return h("select", { id }, options.map(o => h("option", { value: o, selected: o === chosen }, o)));
}
function toggle(on, onclick) { return h("button", { class: "toggle" + (on ? " on" : ""), onclick, "aria-pressed": on ? "true" : "false" }); }

// ---------------------------------------------------------------- router
function go() {
  route = (location.hash || "#family").slice(1).split("/")[0];
  const v = $("#view"); v.innerHTML = "";
  if (route === "control") drawControl(v);
  else if (route === "watch") drawWatch(v);
  else { route = "family"; drawFamilyShell(v); }
  draw();
}
function draw() {
  if (route === "family" && D) drawFamily();
  if (route === "control") drawControlStatus();
}
window.addEventListener("hashchange", go);

// ---------------------------------------------------------------- CONTROL
let status = null;
function drawControl(v) {
  v.append(h("h1", {}, "Control"), h("p", { class: "sub" }, "Everything the command centre does. Replies show at the top."));
  v.append(h("div", { class: "card" },
    h("h2", {}, "Command centre"),
    h("div", { id: "chatlog" }, h("div", { class: "muted" }, "Tap a button below, or type a command or a link.")),
    h("div", { class: "row", style: "margin-top:10px" },
      h("input", { id: "say", class: "grow", placeholder: "e.g. /help, or paste a YouTube link", onkeydown: (e) => { if (e.key === "Enter") sendSay(); } }),
      h("button", { class: "btn", onclick: sendSay }, "Send"))));
  const chips = (list) => h("div", { class: "chips" }, list.map(([label, cmd]) => h("button", { class: "chip", onclick: () => say(cmd) }, label)));
  v.append(h("div", { class: "card" }, h("h2", {}, "Scenes"),
    chips([["🎬 Movie", "/scene movie"], ["🌆 Evening", "/scene evening"], ["🍽️ Dinner", "/scene dinner"],
           ["💡 Bright", "/scene bright"], ["🌙 Night light", "/scene nightlight"], ["😴 Goodnight", "/scene goodnight"]])));
  v.append(h("div", { class: "card" }, h("h2", {}, "Heating"),
    h("pre", { class: "out", id: "heatText" }, "…"),
    chips([["18°", "/heating 18"], ["19°", "/heating 19"], ["20°", "/heating 20"], ["21°", "/heating 21"], ["22°", "/heating 22"], ["Show", "/heating"]])));
  v.append(h("div", { class: "card" }, h("h2", {}, "Lights"),
    chips([["On", "/lights on"], ["Off", "/lights off"], ["Brighter", "/lights brighter"], ["Dimmer", "/lights dimmer"],
           ["Warmer", "/lights warmer"], ["Cooler", "/lights cooler"]])));
  v.append(h("div", { class: "card" }, h("h2", {}, "Sounds and recitations"),
    h("pre", { class: "out", id: "playText" }, "…"),
    chips([["What's playing", "/playing"], ["Saved sounds", "/sounds"], ["■ Stop", "/stop"], ["Morning recitation", "/morning"]]),
    h("div", { class: "row", style: "margin-top:6px" },
      h("input", { id: "soundName", class: "grow", placeholder: "Sound name, e.g. baqarah" }),
      h("button", { class: "btn small", onclick: () => field("soundName") && say("/play " + field("soundName")) }, "Play"),
      h("button", { class: "btn small ghost", onclick: () => field("soundName") && say("/loop " + field("soundName")) }, "Loop"))));
  v.append(h("div", { class: "card" }, h("h2", {}, "TVs and films"),
    chips([["TV remote", "/tv"], ["Which TV", "/screen"], ["Films", "/films"], ["Storage", "/storage"]])));
  v.append(h("div", { class: "card" }, h("h2", {}, "Downloads"),
    h("div", { class: "row" },
      h("input", { id: "link", class: "grow", placeholder: "Paste a YouTube, Instagram or magnet link" }),
      h("button", { class: "btn small", onclick: () => { const l = field("link"); if (l) { say(l); $("#link").value = ""; } } }, "Send")),
    chips([["Downloads", "/downloads"], ["Followed channels", "/check"], ["Real-Debrid", "/realdebrid"]])));
  v.append(h("div", { class: "card", id: "autoCard" }, h("h2", {}, "Automatic settings"), h("div", { id: "autos" }, h("div", { class: "muted" }, "Loading…"))));
  v.append(h("div", { class: "card" }, h("h2", {}, "The phone itself"),
    chips([["Status", "/status"], ["Charging", "/charge"], ["Volume", "/volume"], ["Restart bot", "/restart"]])));
  refreshStatus();
}
async function refreshStatus() {
  try { status = await api("/api/status"); drawControlStatus(); } catch (e) {}
}
function drawControlStatus() {
  if (!status || route !== "control") return;
  const ht = $("#heatText"), pt = $("#playText"), autos = $("#autos");
  if (ht) ht.textContent = status.heating || "No heating information.";
  if (pt) pt.textContent = status.playing || "Nothing reported.";
  if (!autos) return;
  autos.innerHTML = "";
  const line = (label, note, on, cmdOn, cmdOff) => autos.append(h("div", { class: "switch" },
    h("div", {}, h("div", {}, label), note ? h("div", { class: "muted" }, note) : null),
    toggle(on, () => say(on ? cmdOff : cmdOn).then(refreshStatus))));
  if ((status.heating || "").startsWith("Checking") ) setTimeout(refreshStatus, 4000);
  if (status.adhan) {
    line("Adhan at home", "On the command centre's speakers", status.adhan.on, "/adhan on", "/adhan off");
    for (const p of ["fajr", "dhuhr", "asr", "maghrib", "isha"])
      line("  " + p[0].toUpperCase() + p.slice(1), null, status.adhan.prayers[p] !== false, "/adhan " + p + " on", "/adhan " + p + " off");
    autos.append(h("div", { class: "switch" }, h("div", {}, h("div", {}, "Skip the adhan for the rest of today"),
      status.adhan.skip ? h("div", { class: "muted" }, "Skipped today") : null),
      h("button", { class: "btn small ghost", onclick: () => say("/adhan skip").then(refreshStatus) }, "Skip")));
  }
  if (status.alerts_to_phones !== undefined)
    line("Copy the bot's alerts to phones", "Heating, doorbell, downloads…", status.alerts_to_phones, "/phone alerts on", "/phone alerts off");
}
function reply(r) { if (shown.has(r.seq)) return; shown.add(r.seq); feedAfter = Math.max(feedAfter, r.seq); bubble(r.text, false, r.buttons, r.file); }
function bubble(text, me, buttons, file) {
  const log = $("#chatlog"); if (!log) return;
  if (log.firstChild && log.firstChild.classList && log.firstChild.classList.contains("muted")) log.innerHTML = "";
  const b = h("div", { class: "bubble" + (me ? " me" : "") }, text);
  if (file) b.append(h("div", {}, h("a", { href: "/api/file/" + file + "?t=" + encodeURIComponent(T) }, "⬇ Open file")));
  log.append(b);
  if (buttons && buttons.length) log.append(h("div", { class: "chips" }, buttons.map(t => h("button", { class: "chip", onclick: () => say(t) }, t))));
  log.scrollTop = log.scrollHeight;
}
async function say(text) {
  if (route === "control") { bubble(text, true); $("#chatlog").scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  try {
    const j = await api("/api/say", { text });
    if (!j.replies.length) bubble("(Working on it… replies will appear here.)");
    for (const r of j.replies) reply(r);
    if (route !== "control" && j.replies.length) toast(j.replies[j.replies.length - 1].text.slice(0, 120));
  } catch (e) { bubble("⚠️ " + e.message); }
}
function sendSay() { const t = field("say"); if (!t) return; $("#say").value = ""; say(t); }
async function pollFeed() {
  if (route !== "control" || document.hidden) return;
  try {
    const j = await api("/api/feed?after=" + feedAfter);
    for (const r of j.replies) reply(r);
  } catch (e) {}
}

// ---------------------------------------------------------------- WATCH
async function drawWatch(v) {
  v.append(h("h1", {}, "Watch"), h("p", { class: "sub" }, "Opening your film library…"));
  try {
    const links = await api("/api/links");
    if (links.library) { location.href = links.library; return; }
    v.append(h("div", { class: "card" }, "I couldn't find the library page. ", h("button", { class: "btn small", onclick: () => say("/home") }, "Ask the bot")));
  } catch (e) { v.append(h("div", { class: "card" }, e.message)); }
}

// ---------------------------------------------------------------- FAMILY
const FAM = [["overview", "Today"], ["lists", "Lists"], ["tasks", "Tasks"], ["baby", "Baby"], ["money", "Money"], ["games", "Games"]];
function drawFamilyShell(v) {
  v.append(h("h1", {}, "Family"));
  v.append(h("div", { class: "tabs", id: "famtabs" }));
  v.append(h("div", { id: "fam" }, h("div", { class: "muted" }, "Loading…")));
  drawFamTabs();
}
function drawFamTabs() {
  const t = $("#famtabs"); if (!t) return; t.innerHTML = "";
  for (const [k, label] of FAM) t.append(h("button", { class: "chip" + (famTab === k ? " on" : ""), onclick: () => { famTab = k; openGame = ""; drawFamTabs(); drawFamily(true); } }, label));
}
// Parts of a page with text boxes are built once; only the lists inside are redrawn.
let built = "";
function drawFamily(rebuild) {
  const f = $("#fam"); if (!f || !D) return;
  if (rebuild || built !== famTab + "|" + openGame) { f.innerHTML = ""; built = famTab + "|" + openGame; ({ overview: buildOverview, lists: buildLists, tasks: buildTasks, baby: buildBaby, money: buildMoney, games: buildGames })[famTab](f); }
  ({ overview: fillOverview, lists: fillLists, tasks: fillTasks, baby: fillBaby, money: fillMoney, games: fillGames })[famTab]();
}

// -- overview
function buildOverview(f) {
  f.append(h("div", { class: "card" }, h("h2", {}, "At a glance"), h("div", { id: "glance" })));
  f.append(h("div", { class: "card" }, h("h2", {}, "Quick add"),
    h("div", { class: "row" }, h("input", { id: "qShop", class: "grow", placeholder: "Add to shopping list" }),
      h("button", { class: "btn small", onclick: () => { const t = field("qShop"); const l = D.lists.find(l => l.name.toLowerCase() === "shopping") || D.lists[0]; if (t && l) { $("#qShop").value = ""; act({ action: "item.add", list: l.id, text: t }); toast("Added"); } } }, "Add")),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "qTask", class: "grow", placeholder: "A task for me" }),
      h("button", { class: "btn small", onclick: () => { const t = field("qTask"); if (t) { $("#qTask").value = ""; act({ action: "task.add", title: t, for: ME }); toast("Added"); } } }, "Add"))));
}
function fillOverview() {
  const g = $("#glance"); if (!g) return; g.innerHTML = "";
  const mine = D.tasks.filter(t => !t.done && (t.for === ME || t.for === "Everyone"));
  const shop = D.lists.find(l => l.name.toLowerCase() === "shopping");
  const feeds = D.baby.log.filter(e => e.kind === "feed");
  const bal = D.balances[ME] || 0;
  const dueBills = D.money.bills.filter(b => b.next <= new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10));
  const myGames = D.games.filter(x => !x.winner && x.turn === ME);
  const rows = [
    ["✅", mine.length ? `${mine.length} task${mine.length > 1 ? "s" : ""} for you: ${mine.slice(0, 3).map(t => t.title).join(", ")}` : "No tasks for you", "tasks"],
    ["🛒", shop ? `${shop.items.filter(i => !i.done).length} on the shopping list` : "No shopping list", "lists"],
    ["🍼", feeds.length ? `Last feed ${ago(feeds[feeds.length - 1].at)} (${feeds[feeds.length - 1].by})` : "No feeds logged yet", "baby"],
    ["💷", Math.abs(bal) < 0.01 ? "All square" : `You ${bal > 0 ? "are owed" : "owe"} ${money(Math.abs(bal))}`, "money"],
    ["🧾", dueBills.length ? dueBills.map(b => `${b.name} ${b.next.slice(5)}`).join(", ") : "No bills due this week", "money"],
    ["🎲", myGames.length ? `Your move in ${myGames.length} game${myGames.length > 1 ? "s" : ""}` : "No games waiting for you", "games"],
  ];
  for (const [icon, text, tab] of rows)
    g.append(h("div", { class: "item", onclick: () => { famTab = tab; drawFamTabs(); drawFamily(true); } }, h("span", {}, icon), h("span", { class: "grow" }, text), h("span", { class: "muted" }, "›")));
}

// -- lists
function buildLists(f) {
  f.append(h("div", { class: "chips", id: "listChips" }));
  f.append(h("div", { class: "card" },
    h("div", { class: "row" }, h("textarea", { id: "itemText", class: "grow", rows: "1", style: "resize:none", placeholder: "Add an item, or paste a list",
        onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && !e.target.value.includes("\n")) { e.preventDefault(); addItem(); } },
        oninput: (e) => { e.target.rows = Math.min(6, e.target.value.split("\n").length); } }),
      h("button", { class: "btn small", onclick: addItem }, "Add")),
    h("div", { id: "items", style: "margin-top:8px" })));
  f.append(h("div", { class: "card" }, h("h2", {}, "New list"),
    h("div", { class: "row" }, h("input", { id: "listName", class: "grow", placeholder: "e.g. Packing for Agadir" }),
      h("button", { class: "btn small", onclick: () => { const n = field("listName"); if (n) { $("#listName").value = ""; act({ action: "list.add", name: n }); } } }, "Create"))));
}
function currentList() { return D.lists.find(l => l.id === listOpen) || D.lists[0]; }
function addItem() { const t = field("itemText"); const l = currentList(); if (t && l) { $("#itemText").value = ""; $("#itemText").rows = 1; act({ action: "item.add", list: l.id, text: t }); } }
function fillLists() {
  const c = $("#listChips"), box = $("#items"); if (!c) return;
  const l = currentList(); c.innerHTML = ""; box.innerHTML = "";
  for (const x of D.lists) c.append(h("button", { class: "chip" + (l && x.id === l.id ? " on" : ""), onclick: () => { listOpen = x.id; fillLists(); } },
    `${x.name} (${x.items.filter(i => !i.done).length})`));
  if (!l) return box.append(h("div", { class: "muted" }, "Make a list below."));
  const items = [...l.items.filter(i => !i.done), ...l.items.filter(i => i.done)];
  if (!items.length) box.append(h("div", { class: "muted" }, "Nothing on this list."));
  for (const i of items) box.append(h("div", { class: "item" },
    h("input", { type: "checkbox", checked: i.done, onchange: () => act({ action: "item.toggle", list: l.id, item: i.id }) }),
    h("span", { class: "grow" + (i.done ? " done" : "") }, i.text, h("span", { class: "muted" }, "  · " + i.by)),
    h("button", { class: "x", onclick: () => act({ action: "item.delete", list: l.id, item: i.id }) }, "✕")));
  box.append(h("div", { class: "row", style: "margin-top:10px" },
    h("button", { class: "btn small ghost", onclick: () => act({ action: "item.clear", list: l.id }) }, "Clear ticked"),
    D.lists.length > 1 ? h("button", { class: "btn small ghost", onclick: () => { if (confirm("Delete the whole list " + l.name + "?")) act({ action: "list.delete", list: l.id }); } }, "Delete list") : null));
}

// -- tasks
let taskFilter = "mine";
function buildTasks(f) {
  f.append(h("div", { class: "card" }, h("h2", {}, "New task"),
    h("input", { id: "taskTitle", placeholder: "What needs doing?" }),
    h("div", { class: "row", style: "margin-top:8px" },
      h("div", { class: "grow" }, h("div", { class: "muted" }, "For"), select("taskFor", [...PEOPLE, "Everyone"], ME)),
      h("div", { class: "grow" }, h("div", { class: "muted" }, "Due (optional)"), h("input", { id: "taskDue", type: "datetime-local" }))),
    h("button", { class: "btn", style: "margin-top:10px", onclick: () => {
      const t = field("taskTitle"); if (!t) return toast("What's the task?");
      act({ action: "task.add", title: t, for: field("taskFor"), due: field("taskDue") });
      $("#taskTitle").value = ""; $("#taskDue").value = ""; $("#taskFor").value = ME; } }, "Add task")));
  f.append(h("div", { class: "chips", id: "taskChips" }));
  f.append(h("div", { class: "card" }, h("div", { id: "taskList" })));
}
function fillTasks() {
  const c = $("#taskChips"), box = $("#taskList"); if (!c) return; c.innerHTML = ""; box.innerHTML = "";
  for (const [k, label] of [["mine", "For me"], ["all", "Everyone's"], ["done", "Done"]])
    c.append(h("button", { class: "chip" + (taskFilter === k ? " on" : ""), onclick: () => { taskFilter = k; fillTasks(); } }, label));
  let list = D.tasks.filter(t => taskFilter === "done" ? t.done : !t.done);
  if (taskFilter === "mine") list = list.filter(t => t.for === ME || t.for === "Everyone");
  list.sort((a, b) => (a.due || "9") < (b.due || "9") ? -1 : 1);
  if (!list.length) box.append(h("div", { class: "muted" }, taskFilter === "done" ? "Nothing finished yet." : "Nothing to do. 🎉"));
  const now = new Date().toISOString().slice(0, 16);
  for (const t of list) box.append(h("div", { class: "item" },
    h("input", { type: "checkbox", checked: t.done, onchange: () => act({ action: "task.toggle", task: t.id }) }),
    h("div", { class: "grow" }, h("div", { class: t.done ? "done" : "" }, t.title),
      h("div", { class: "muted", style: t.due && !t.done && t.due < now ? "color:var(--red)" : "" },
        (t.for === ME ? "For you" : "For " + t.for) + (t.by !== t.for ? " · from " + t.by : "") + (t.due ? " · due " + t.due.replace("T", " ") : ""))),
    h("button", { class: "x", onclick: () => act({ action: "task.delete", task: t.id }) }, "✕")));
}

// -- baby
function buildBaby(f) {
  if (!D.baby.name || !D.baby.born) {
    f.append(h("div", { class: "card" }, h("h2", {}, "About the baby"),
      h("input", { id: "babyName", placeholder: "Name", value: D.baby.name || "" }),
      h("div", { class: "muted", style: "margin-top:8px" }, "Date of birth"), h("input", { id: "babyBorn", type: "date", value: D.baby.born || "" }),
      h("button", { class: "btn", style: "margin-top:10px", onclick: () => act({ action: "baby.set", name: field("babyName"), born: field("babyBorn") }).then(() => drawFamily(true)) }, "Save")));
    return;
  }
  f.append(h("div", { class: "card" }, h("div", { id: "babyHead" })));
  const quick = (label, kind, detail) => h("button", { class: "chip", onclick: () => { act({ action: "baby.log", kind, detail }); toast(label + " logged"); } }, label);
  f.append(h("div", { class: "card" }, h("h2", {}, "Log"),
    h("div", { class: "chips" }, quick("🍼 Feed left", "feed", "left"), quick("🍼 Feed right", "feed", "right"),
      quick("💧 Wet nappy", "nappy", "wet"), quick("💩 Dirty nappy", "nappy", "dirty"), quick("😴 Asleep", "sleep", ""), quick("🌤️ Awake", "wake", ""), quick("🛁 Bath", "bath", "")),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "bottleMl", type: "number", inputmode: "numeric", class: "grow", placeholder: "Bottle (ml)" }),
      h("button", { class: "btn small", onclick: () => { const v = field("bottleMl"); if (v) { act({ action: "baby.log", kind: "feed", detail: "bottle " + v + " ml" }); $("#bottleMl").value = ""; } } }, "Add")),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "weightKg", type: "number", step: "0.01", inputmode: "decimal", class: "grow", placeholder: "Weight (kg)" }),
      h("button", { class: "btn small", onclick: () => { const v = field("weightKg"); if (v) { act({ action: "baby.log", kind: "weight", detail: v + " kg" }); $("#weightKg").value = ""; } } }, "Add")),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "babyNote", class: "grow", placeholder: "Medicine or a note" }),
      h("button", { class: "btn small ghost", onclick: () => { const v = field("babyNote"); if (v) { act({ action: "baby.log", kind: "medicine", detail: v }); $("#babyNote").value = ""; } } }, "Medicine"),
      h("button", { class: "btn small", onclick: () => { const v = field("babyNote"); if (v) { act({ action: "baby.log", kind: "note", detail: v }); $("#babyNote").value = ""; } } }, "Note"))));
  f.append(h("div", { class: "card" }, h("h2", {}, "Today"), h("div", { id: "babyLog" })));
  f.append(h("div", { class: "card" }, h("h2", {}, "Vaccinations"), h("div", { class: "muted" }, "Check the dates in the red book or with your GP; you can add or remove entries."), h("div", { id: "jabs" }),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "jabText", class: "grow", placeholder: "Add an appointment" }),
      h("button", { class: "btn small ghost", onclick: () => { const t = field("jabText"); if (t) { act({ action: "jab.add", text: t }); $("#jabText").value = ""; } } }, "Add"))));
  f.append(h("div", { class: "card" }, h("h2", {}, "Milestones"), h("div", { id: "miles" }),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "mileText", class: "grow", placeholder: "First smile, rolled over…" }),
      h("input", { id: "mileDate", type: "date", style: "width:150px", value: localToday() }),
      h("button", { class: "btn small", onclick: () => { const t = field("mileText"); if (t) { act({ action: "milestone.add", text: t, date: field("mileDate") }); $("#mileText").value = ""; } } }, "Add"))));
}
function babyAge(born) {
  const b = new Date(born + "T12:00:00"), n = new Date(); const days = Math.floor((n - b) / 864e5);
  if (days < 0) return ""; const w = Math.floor(days / 7), d = days % 7;
  if (days < 7 * 13) return `${w} week${w !== 1 ? "s" : ""}${d ? `, ${d} day${d !== 1 ? "s" : ""}` : ""} old`;
  let months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth(); if (n.getDate() < b.getDate()) months--;
  return months < 24 ? `${months} months old` : `${Math.floor(months / 12)} years old`;
}
function jabDue(born, text) {
  const m = text.match(/(\d+)\s*(week|month|year)s?(?:\s*(\d+)\s*months?)?/i); if (!m) return "";
  const d = new Date(born + "T12:00:00"); const n = +m[1], unit = m[2].toLowerCase();
  if (unit === "week") d.setDate(d.getDate() + 7 * n); else if (unit === "month") d.setMonth(d.getMonth() + n);
  else { d.setFullYear(d.getFullYear() + n); if (m[3]) d.setMonth(d.getMonth() + (+m[3])); }
  return d.toISOString().slice(0, 10);
}
function fillBaby() {
  const head = $("#babyHead"); if (!head) return;
  const B = D.baby, log = B.log;
  const last = (k) => [...log].reverse().find(e => e.kind === k);
  const feed = last("feed"), nappy = last("nappy"), sleep = last("sleep"), wake = last("wake");
  const asleep = sleep && (!wake || wake.at < sleep.at);
  head.innerHTML = "";
  head.append(h("div", { class: "big" }, B.name), h("div", { class: "muted" }, babyAge(B.born)),
    h("div", { style: "margin-top:8px" }, feed ? `🍼 Last feed ${ago(feed.at)}${feed.detail ? " (" + feed.detail + ")" : ""} · ${feed.by}` : "🍼 No feeds yet"),
    h("div", {}, nappy ? `🧷 Last nappy ${ago(nappy.at)} (${nappy.detail})` : "🧷 No nappies yet"),
    h("div", {}, asleep ? `😴 Asleep since ${fmtTime(sleep.at)}` : (wake ? `🌤️ Awake since ${fmtTime(wake.at)}` : "")));
  const todays = log.filter(e => localDay(e.at) === localToday());
  const box = $("#babyLog"); box.innerHTML = "";
  const counts = { feed: 0, nappy: 0 }; todays.forEach(e => { if (counts[e.kind] !== undefined) counts[e.kind]++; });
  box.append(h("div", { class: "muted" }, `${counts.feed} feeds · ${counts.nappy} nappies today`));
  const icon = { feed: "🍼", nappy: "🧷", sleep: "😴", wake: "🌤️", weight: "⚖️", note: "📝", medicine: "💊", bath: "🛁" };
  for (const e of [...todays].reverse()) box.append(h("div", { class: "item" }, h("span", {}, icon[e.kind] || "•"),
    h("span", { class: "grow" }, `${fmtTime(e.at)}  ${e.kind}${e.detail ? " · " + e.detail : ""}`, h("span", { class: "muted" }, "  " + e.by)),
    h("button", { class: "x", onclick: () => act({ action: "baby.delete", entry: e.id }) }, "✕")));
  const jabs = $("#jabs"); jabs.innerHTML = "";
  for (const j of B.jabs) { const due = jabDue(B.born, j.text);
    jabs.append(h("div", { class: "item" }, h("input", { type: "checkbox", checked: !!j.done, onchange: () => act({ action: "jab.toggle", jab: j.id }) }),
      h("span", { class: "grow" + (j.done ? " done" : "") }, j.text, h("span", { class: "muted" }, j.done ? "  · done " + j.done : (due ? "  · around " + due : ""))),
      h("button", { class: "x", onclick: () => act({ action: "jab.delete", jab: j.id }) }, "✕"))); }
  const miles = $("#miles"); miles.innerHTML = "";
  if (!B.milestones.length) miles.append(h("div", { class: "muted" }, "None yet."));
  for (const m of [...B.milestones].sort((a, b) => a.date < b.date ? 1 : -1)) miles.append(h("div", { class: "item" },
    h("span", { class: "grow" }, m.text, h("span", { class: "muted" }, "  · " + m.date)),
    h("button", { class: "x", onclick: () => act({ action: "milestone.delete", milestone: m.id }) }, "✕")));
}

// -- money
const CATS = ["Food shopping", "Eating out", "Baby", "Household", "Bills", "Transport", "Shopping", "Gifts", "Health", "Other"];
function buildMoney(f) {
  f.append(h("div", { class: "card" }, h("h2", {}, "Who owes whom"), h("div", { id: "bal" })));
  const others = () => PEOPLE.length > 1;
  f.append(h("div", { class: "card" }, h("h2", {}, "Add a cost"),
    h("div", { class: "row" }, h("input", { id: "exWhat", class: "grow", placeholder: "What for" }),
      h("input", { id: "exAmt", type: "number", step: "0.01", inputmode: "decimal", placeholder: "£", style: "width:110px" })),
    h("div", { class: "grid", style: "margin-top:8px" },
      h("div", {}, h("div", { class: "muted" }, "Paid by"), select("exPaid", PEOPLE.length ? PEOPLE : [ME], ME)),
      h("div", {}, h("div", { class: "muted" }, "Category"), select("exCat", CATS, "Food shopping"))),
    h("div", { style: "margin-top:8px" }, h("div", { class: "muted" }, "Split"),
      h("select", { id: "exSplit" }, h("option", { value: "equal" }, "Split equally"),
        others() ? h("option", { value: "other" }, "All for the other person") : null, h("option", { value: "own" }, "Just theirs (not shared)"))),
    h("button", { class: "btn", style: "margin-top:10px", onclick: () => {
      const amt = field("exAmt"); if (!amt) return toast("Enter an amount");
      act({ action: "expense.add", what: field("exWhat"), amount: amt, paid_by: field("exPaid"), split: field("exSplit"), category: field("exCat") });
      $("#exWhat").value = ""; $("#exAmt").value = ""; } }, "Add")));
  f.append(h("div", { class: "card" }, h("h2", {}, "This month"), h("div", { id: "month" })));
  f.append(h("div", { class: "card" }, h("h2", {}, "Bills and subscriptions"), h("div", { id: "bills" }),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "billName", class: "grow", placeholder: "Name, e.g. Netflix" }),
      h("input", { id: "billAmt", type: "number", step: "0.01", inputmode: "decimal", placeholder: "£", style: "width:90px" })),
    h("div", { class: "row", style: "margin-top:8px" }, h("input", { id: "billNext", type: "date", class: "grow" }),
      h("select", { id: "billEvery", style: "width:120px" }, h("option", { value: "month" }, "Monthly"), h("option", { value: "year" }, "Yearly"), h("option", { value: "week" }, "Weekly")),
      h("button", { class: "btn small", onclick: () => { act({ action: "bill.add", name: field("billName"), amount: field("billAmt"), next: field("billNext"), every: field("billEvery") }); $("#billName").value = ""; $("#billAmt").value = ""; } }, "Add"))));
  f.append(h("div", { class: "card" }, h("h2", {}, "Recent"), h("div", { id: "recent" })));
}
function fillMoney() {
  const bal = $("#bal"); if (!bal) return; bal.innerHTML = "";
  const entries = Object.entries(D.balances);
  if (entries.length < 2) bal.append(h("div", { class: "muted" }, "Pair both phones to split costs between you."));
  else {
    for (const [p, v] of entries) bal.append(h("div", { class: "item" }, h("span", { class: "grow" }, p),
      h("b", { style: "color:" + (v < 0 ? "var(--red)" : "var(--green)") }, Math.abs(v) < 0.01 ? "square" : (v > 0 ? "is owed " : "owes ") + money(Math.abs(v)))));
    const debtor = entries.find(([, v]) => v < -0.009), creditor = entries.find(([, v]) => v > 0.009);
    if (debtor && creditor) { const amt = Math.min(-debtor[1], creditor[1]).toFixed(2);
      bal.append(h("button", { class: "btn small", style: "margin-top:8px", onclick: () => { if (confirm(`Record ${debtor[0]} paying ${creditor[0]} ${money(amt)}?`)) act({ action: "settle", from: debtor[0], to: creditor[0], amount: amt }); } }, `Settle up: ${debtor[0]} pays ${creditor[0]} ${money(amt)}`)); }
  }
  const ym = localToday().slice(0, 7);
  const spent = {}; let total = 0;
  for (const e of D.money.expenses) if (localDay(e.at).slice(0, 7) === ym && e.split !== "settle") { spent[e.category] = (spent[e.category] || 0) + e.amount; total += e.amount; }
  const month = $("#month"); month.innerHTML = "";
  month.append(h("div", { class: "big" }, money(total)), h("div", { class: "muted" }, "Tap a category to set a monthly budget."));
  for (const c of CATS) { const s = spent[c] || 0, b = D.money.budgets[c]; if (!s && !b) continue;
    month.append(h("div", { style: "margin-top:10px", onclick: () => { const v = prompt("Monthly budget for " + c + " (£, blank to remove)", b || ""); if (v !== null) act({ action: "budget.set", category: c, amount: v }); } },
      h("div", { class: "row" }, h("span", { class: "grow" }, c), h("span", {}, money(s) + (b ? " of " + money(b) : ""))),
      b ? h("div", { class: "bar" + (s > b ? " over" : "") }, h("div", { style: `width:${Math.min(100, s / b * 100)}%` })) : null)); }
  month.append(h("div", { class: "chips", style: "margin-top:10px" }, CATS.filter(c => !spent[c] && !D.money.budgets[c]).map(c =>
    h("button", { class: "chip", onclick: () => { const v = prompt("Monthly budget for " + c + " (£)"); if (v) act({ action: "budget.set", category: c, amount: v }); } }, "+ " + c))));
  const bills = $("#bills"); bills.innerHTML = "";
  if (!D.money.bills.length) bills.append(h("div", { class: "muted" }, "None yet. You'll get a reminder 3 days before each one."));
  for (const b of [...D.money.bills].sort((a, c) => a.next < c.next ? -1 : 1)) bills.append(h("div", { class: "item" },
    h("span", { class: "grow" }, b.name, h("span", { class: "muted" }, `  · ${b.next}${b.amount ? " · " + money(b.amount) : ""} · ${b.every}ly`)),
    h("button", { class: "btn small ghost", onclick: () => act({ action: "bill.paid", bill: b.id }) }, "Paid"),
    h("button", { class: "x", onclick: () => act({ action: "bill.delete", bill: b.id }) }, "✕")));
  const recent = $("#recent"); recent.innerHTML = "";
  const list = [...D.money.expenses].reverse().slice(0, 25);
  if (!list.length) recent.append(h("div", { class: "muted" }, "No costs yet."));
  const splitWord = { equal: "split", other: "for the other", own: "own", settle: "settle up" };
  for (const e of list) recent.append(h("div", { class: "item" },
    h("span", { class: "grow" }, e.what, h("div", { class: "muted" }, `${fmtDay(e.at)} · ${e.paid_by} paid · ${splitWord[e.split] || e.split} · ${e.category}`)),
    h("b", {}, money(e.amount)),
    h("button", { class: "x", onclick: () => { if (confirm("Delete " + e.what + "?")) act({ action: "expense.delete", expense: e.id }); } }, "✕")));
}

// -- games
const GNAME = { connect4: "Connect Four", ttt: "Noughts and crosses" };
function buildGames(f) {
  if (openGame) { f.append(h("div", { id: "gameBox" })); return; }
  const others = PEOPLE.filter(p => p !== ME);
  f.append(h("div", { class: "card" }, h("h2", {}, "New game"),
    others.length ? h("div", {},
      h("div", { class: "grid" }, select("gKind", Object.values(GNAME), "Connect Four"), select("gWith", others, others[0])),
      h("button", { class: "btn", style: "margin-top:10px", onclick: () => {
        const kind = Object.keys(GNAME).find(k => GNAME[k] === field("gKind"));
        act({ action: "game.new", kind, with: field("gWith") }); } }, "Start"))
      : h("div", { class: "muted" }, "Pair a second phone to play each other.")));
  f.append(h("div", { class: "card" }, h("h2", {}, "Games"), h("div", { id: "gameList" })));
}
function fillGames() {
  if (openGame) return drawBoard();
  const box = $("#gameList"); if (!box) return; box.innerHTML = "";
  if (!D.games.length) box.append(h("div", { class: "muted" }, "No games yet."));
  for (const g of D.games) {
    const other = g.players.find(p => p !== ME) || g.players[1];
    const state = g.winner ? (g.winner === "draw" ? "Draw" : g.winner === ME ? "You won 🎉" : other + " won") : (g.turn === ME ? "Your move" : other + "'s move");
    box.append(h("div", { class: "item", onclick: () => { openGame = g.id; drawFamily(true); } },
      h("span", { class: "grow" }, GNAME[g.kind] + " with " + other, h("div", { class: "muted", style: g.turn === ME && !g.winner ? "color:var(--green);font-weight:700" : "" }, state)), h("span", { class: "muted" }, "›")));
  }
}
function drawBoard() {
  const box = $("#gameBox"); const g = D.games.find(x => x.id === openGame); if (!box) return;
  box.innerHTML = "";
  box.append(h("button", { class: "btn small ghost", onclick: () => { openGame = ""; drawFamily(true); } }, "‹ All games"));
  if (!g) return box.append(h("p", {}, "That game has gone."));
  const mine = g.players[0] === ME ? "1" : "2";
  const other = g.players.find(p => p !== ME);
  const state = g.winner ? (g.winner === "draw" ? "It's a draw." : g.winner === ME ? "You won! 🎉" : other + " won.") : (g.turn === ME ? "Your move" : "Waiting for " + other + "…");
  const card = h("div", { class: "card" }, h("h2", {}, GNAME[g.kind]), h("div", { class: "muted" },
    (g.kind === "connect4" ? `You are ${mine === "1" ? "red" : "yellow"}. ` : `You are ${mine === "1" ? "✕" : "◯"}. `) + state));
  const cols = g.kind === "connect4" ? 7 : 3;
  const board = h("div", { class: "board" + (g.kind === "ttt" ? " ttt" : ""), style: `grid-template-columns:repeat(${cols},1fr);max-width:${g.kind === "ttt" ? 300 : 420}px` });
  g.board.forEach((v, i) => board.append(h("button", { class: "cell" + (v ? " p" + v : "") + (g.last === i ? " last" : ""),
    onclick: () => { if (g.winner || g.turn !== ME) return toast(g.winner ? "Game over" : "Not your turn"); act({ action: "game.move", game: g.id, cell: g.kind === "connect4" ? i % 7 : i }); } })));
  card.append(board);
  if (g.winner) card.append(h("button", { class: "btn", onclick: () => { act({ action: "game.new", kind: g.kind, with: other }); openGame = ""; } }, "Rematch"));
  card.append(h("button", { class: "btn small ghost", style: "margin-left:8px", onclick: () => { if (confirm("Delete this game?")) { act({ action: "game.delete", game: g.id }); openGame = ""; } } }, "Delete"));
  box.append(card);
}

// ---------------------------------------------------------------- start
go();
load(true).catch(() => {});
setInterval(() => { if (!document.hidden && route === "family") load().catch(() => {}); }, 3000);
setInterval(pollFeed, 2500);
setInterval(() => { if (!document.hidden && route === "control") refreshStatus(); }, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { load().catch(() => {}); if (route === "control") refreshStatus(); } });
</script>
</body>
</html>
'''


def register(bot):
    """Nothing to start: amaanah.py serves PAGE."""
