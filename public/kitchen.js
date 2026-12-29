const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
let list = [],
  tableCount = 10,
  calls = [],
  filter = "Active",
  seat = 0,
  open = true,
  counterHere = true, // Whether a counter page is open somewhere.
  online = false,
  clock = 0,
  sound,
  ring = false,
  lastChime = 0,
  awake,
  started = false,
  version = "",
  pending = false,
  again = false,
  moving = new Map(), // Taps already shown here that the server has not confirmed yet.
  attended = new Set(),
  allCalls = false, // Whether every table request is shown, or just the first few.
  drawnCalls = new Set(),
  epoch = 0;
const next = {
  New: ["Preparing", "Accept order"],
  Preparing: ["Ready", "Mark ready"],
  Ready: ["Served", "Mark served"],
};
// The counter and the captain share this board. The counter accepts orders; the captain looks after tables.
const captain = document.body.classList.contains("captain"),
  // The counter waits for new orders, the captain for food that is ready.
  due = captain ? "Ready" : "New",
  pageTitle = document.title;
// The captain accepts new orders while the counter page is closed, or when one has waited two minutes.
const covering = () => captain && !counterHere;
const isLate = (t) => captain && t.state === "New" && Date.now() + clock - t.placed > 122000;
const isDue = (t) => t.state === due || (t.state === "New" && covering()) || isLate(t);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const callKey = (c) => c.seat + c.kind + c.placed;
const actions = $(".actions"),
  error = $("#error");
async function api(path, data) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(path, {
      signal: ctl.signal,
      ...(data
        ? {
            method: "POST",
            headers: { "X-Menu": "1", "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {}),
    });
    if (r.status === 401) login(path);
    const result = await r.json().catch(() => ({ error: "The server did not answer properly. Please try again." }));
    if (!r.ok || result.error) throw Error(result.error || "Check connection");
    return result;
  } catch (e) {
    // Browsers each word a lost connection differently.
    throw e instanceof TypeError ? Error("No internet connection. Check the Wi-Fi and try again.") : e;
  } finally {
    clearTimeout(timer);
  }
}
function login(path) {
  // Signed out while working: say so, or the counter would quietly stop hearing about orders.
  if (started && path !== "/logout") {
    error.textContent = "You have been signed out. Sign in again to keep seeing orders.";
    chime();
  }
  epoch++;
  started = false;
  online = false;
  list = [];
  calls = [];
  $("#calls").replaceChildren();
  version = "";
  $("main").hidden = actions.hidden = true;
  $("#auth").hidden = false;
  $("#board").replaceChildren();
}
$("#auth").onsubmit = async (e) => {
  e.preventDefault();
  if (wantSound) enableSound(); // Signing in is the tap browsers require for audio.
  try {
    const { role } = await api("/login", { password: $("#pass").value });
    $("#pass").value = "";
    error.textContent = "";
    if (!wrongScreen(role)) await refresh();
  } catch (e) {
    error.textContent = e.message;
  }
};
// Each login opens its own screen. The manager may use both.
function wrongScreen(role) {
  const home = { counter: "/counter", captain: "/captain" }[role];
  if (!home || home === (captain ? "/captain" : "/counter")) return false;
  location.replace(home);
  return true;
}
$("#leave").onclick = async () => {
  try {
    await api("/logout", {});
    location.reload();
  } catch (e) {
    error.textContent = e.message;
  }
};
// Sound is on unless this device turned it off. Browsers only allow it after a tap.
let wantSound = true;
try {
  wantSound = localStorage.getItem("kitchenSound") !== "off";
} catch {}
function showSound() {
  ring = wantSound && sound?.state === "running";
  $("#sound").textContent = ring ? "Sound on" : "Sound off";
  $("#soundPrompt").hidden = ring || !wantSound;
}
async function enableSound() {
  try {
    if (!sound) {
      sound = new AudioContext();
      sound.onstatechange = showSound;
    }
    await sound.resume();
  } catch {}
  showSound();
}
async function setSound(on) {
  wantSound = on;
  try {
    localStorage.setItem("kitchenSound", on ? "on" : "off");
  } catch {}
  if (on) await enableSound();
  showSound();
  chime();
}
$("#sound").onclick = () => setSound(!ring);
$("#soundPrompt").onclick = () => setSound(true);
for (const type of ["click", "keydown"])
  document.addEventListener(type, () => {
    if (wantSound && !ring) enableSound();
  });
showSound();
// Keep the screen on, so staff see new orders.
async function stayAwake() {
  if (!started || document.hidden || (awake && !awake.released)) return;
  try {
    awake = await navigator.wakeLock?.request("screen");
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !started) return;
  stayAwake();
  refresh();
});
function chime() {
  if (!ring) return;
  lastChime = Date.now();
  for (const [i, f] of [660, 880].entries()) {
    const o = sound.createOscillator(),
      g = sound.createGain(),
      t = sound.currentTime + i * 0.19;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    o.connect(g).connect(sound.destination);
    o.start(t);
    o.stop(t + 0.5);
  }
}
function tick() {
  document
    .querySelectorAll("time[data-time]")
    .forEach(
      (e) =>
        (e.textContent =
          Math.max(
            0,
            Math.floor((Date.now() + clock - Number(e.dataset.time)) / 60000),
          ) + " min"),
    );
}
function render() {
  const active = list.filter((t) => next[t.state]);
  for (const [id, state] of [["newTotal", "New"], ["preparingTotal", "Preparing"], ["readyTotal", "Ready"]])
    $("#" + id).textContent = active.filter(t => t.state === state).length;
  const waiting = active.filter((t) => t.state === "New").length;
  // When many tables ask at once, the ones waiting longest show first, so orders stay in view.
  const showing = allCalls || calls.length <= 5 ? calls : calls.slice(0, 4);
  $("#calls").innerHTML = showing
    .map(
      (c) =>
        `<div class="call${drawnCalls.has(callKey(c)) ? "" : " arriving"}"><strong>Table ${String(c.seat).padStart(2, "0")}</strong><span>${c.kind === "Bill" ? "Wants the bill" : "Needs a waiter"}</span><time data-time="${c.placed}"></time><button class="go" data-attend="${callKey(c)}">On my way</button></div>`,
    )
    .join("") + (calls.length > 5 ? `<button id="moreCalls" aria-expanded="${allCalls}">${allCalls ? "Show fewer requests" : `${calls.length - 4} more requests · Show all`}</button>` : "");
  drawnCalls = new Set(showing.map(callKey));
  const attention = active.filter(isDue).length + calls.length;
  document.title = (attention ? "(" + attention + " new) " : "") + pageTitle;
  $("#tableTotal").textContent = new Set(active.map(t => t.seat)).size;
  const selected = list.filter((t) => !seat || t.seat === seat);
  const by = (f) =>
    selected.filter((t) =>
      f === "Active"
        ? next[t.state]
        : f === "History"
          ? !next[t.state]
          : t.state === f,
    );
  $("#filters").innerHTML = ["Active", "New", "Preparing", "Ready", "History"]
    .map(
      (f) =>
        `<button data-view="${f}" aria-pressed="${filter === f}"><b>${by(f).length}</b> ${f}</button>`,
    )
    .join("");
  $("#seats").innerHTML = Array.from({ length: Math.max(tableCount, ...active.map((t) => t.seat)) + 1 }, (_, i) => {
    const count = active.filter((t) => !i || i === t.seat).length;
    return `<button aria-pressed="${seat === i}" data-seat="${i}">${i ? "T" + String(i).padStart(2, "0") : "All tables"}${count ? "<b>" + count + "</b>" : ""}</button>`;
  }).join("");
  const shown = by(filter);
  if (filter === "History") shown.reverse();
  // What this screen must act on comes first, oldest at the top.
  else shown.sort((a, b) => isDue(b) - isDue(a));
  $("#announce").textContent =
    (open ? "" : "Phone ordering is paused. ") +
    (covering() ? "The counter page is closed, so new orders come to you. Accept them and tell the kitchen. " : active.some(isLate) ? "A new order has waited over 2 minutes. You can accept it and tell the kitchen. " : "") +
    (active.some((t) => t.state === "New" && !shown.includes(t))
      ? "New orders are hidden by this filter. Choose All tables and Active."
      : "");
  if (!captain) $("#intake").textContent = open ? "Pause orders" : "Resume orders";
  const before = places();
  $("#board").innerHTML =
    shown
      .map((t) => {
        const action = next[t.state],
          mine = action && !(captain && t.state === "New" && !isDue(t));
        return `<article class="${t.state}" data-ticket="${t.id}"><div class="head"><div><span class="state">${t.state}</span><strong>Table ${String(t.seat).padStart(2, "0")}</strong></div><div class="right">#${t.id}<br>${action ? '<time data-time="' + t.placed + '"></time>' : new Date(t.updated).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</div></div>
 <div class="body">${t.items.map((i) => `<div class="item"><b>${i.qty}×</b><div>${esc(i.name)}${i.option ? " · " + esc(i.option) : ""}<small>${esc(i.category)} ${esc(i.sub)}</small></div></div>`).join("")}${t.note ? "<p><strong>Guest note</strong><br>" + esc(t.note) + "</p>" : ""}${action ? '<div class="total"><span>Total</span> <b>₹' + t.total + "</b></div>" : ""}</div>
 <div class="foot">${mine ? `${t.state !== "Ready" && (!captain || covering() || isLate(t)) ? '<button data-id="' + t.id + '" data-to="Declined">Decline</button>' : ""}<button class="go" data-id="${t.id}" data-to="${action[0]}">${action[1]}</button>` : "<small>" + (action ? "Waiting for the counter to accept" : t.state + " · ₹" + t.total) + "</small>"}${captain || t.state === "New" || !kot.on() ? "" : `<button class="kot" data-kot="${t.id}">${kot.label(t)}</button>`}</div></article>`;
      })
      .join("") ||
    '<div class="empty"><img width="120" height="88" src="/logo-dark.svg" alt="">' +
      (filter === "History"
        ? "No completed tickets in the last 12 hours."
        : seat
          ? "No matching tickets for table " + seat + "."
          : "No " +
            (filter === "Active" ? "active" : filter.toLowerCase()) +
            " orders.") +
      "</div>";
  tick();
  glide(before);
}
// Orders slide to their new place, and new ones arrive with a glow. Only movement the graphics chip handles, so taps never wait.
let drawnOnce = false;
const places = () =>
  new Map([...document.querySelectorAll("#board article")].map((a) => [a.dataset.ticket, a.getBoundingClientRect()]));
function glide(before) {
  const first = !drawnOnce;
  drawnOnce = true;
  if (calm.matches || document.hidden) return;
  const now = places();
  for (const a of document.querySelectorAll("#board article")) {
    const from = before.get(a.dataset.ticket),
      to = now.get(a.dataset.ticket);
    if (to.top > innerHeight + 200) continue;
    if (from) {
      const x = from.left - to.left,
        y = from.top - to.top;
      if (x || y)
        a.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2, .8, .2, 1)" });
    } else
      a.animate([{ opacity: 0, transform: "translateY(18px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: first ? 260 : 320, easing: "cubic-bezier(.2, 1.3, .4, 1)" });
    if (!from && !first && a.classList.contains(due)) a.classList.add("fresh");
  }
}
// While a finger is on the screen nothing moves under it, so a tap always lands on what was pressed.
let pressing,
  late = false;
const release = () => {
  clearTimeout(pressing);
  pressing = 0;
  if (late && started) render();
  late = false;
};
const hold = (ms) => {
  clearTimeout(pressing);
  pressing = setTimeout(release, ms);
};
// A browser can forget to report a release, so a new order never waits longer than this.
addEventListener("pointerdown", () => hold(1200), true);
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => hold(60), true);
async function refresh() {
  if (pending) return (again = true);
  pending = true;
  again = false;
  checked = Date.now();
  const old = epoch;
  try {
    const result = await api(captain ? "/queue?view=captain" : "/queue");
    if (old !== epoch || wrongScreen(result.role)) return;
    const wasDue = new Set(list.filter(isDue).map((t) => t.id));
    counterHere = result.counter !== false;
    const fresh =
      started &&
      result.tickets.some(
        (t) => isDue(t) && !wasDue.has(t.id),
      ) ||
      (started &&
        result.calls.some(
          (c) =>
            !calls.some(
              (p) =>
                p.seat === c.seat && p.kind === c.kind && p.placed === c.placed,
            ),
        ));
    if (!started) alerts.ready();
    started = true;
    online = true;
    $("#manage").hidden = result.role !== "manager";
    $("#auth").hidden = true;
    $("main").hidden = actions.hidden = false;
    $("#sync").textContent = "● Live";
    $("#sync").classList.remove("off");
    clock = result.now - Date.now();
    // Keep showing what was just tapped while the server confirms it.
    list = result.tickets.map((t) => (moving.has(t.id) ? { ...t, state: moving.get(t.id) } : t));
    calls = result.calls.filter((c) => !attended.has(callKey(c)));
    tableCount = result.seats || tableCount;
    open = result.open;
    const key = JSON.stringify([open, counterHere, list.filter(isDue).length, list, calls, tableCount]);
    if (key !== version) {
      version = key;
      if (pressing) late = true;
      else render();
    }
    // Repeat every 20 seconds until someone picks the order or request up.
    if (
      fresh ||
      ((calls.length || list.some(isDue)) &&
        Date.now() - lastChime > 20000)
    )
      chime();
    stayAwake();
  } catch (e) {
    online = false;
    $("#sync").textContent = "Offline · reconnecting";
    $("#sync").classList.add("off");
    if (!started && $("#auth").hidden)
      error.textContent = "Cannot reach the restaurant. Retrying…";
  } finally {
    pending = false;
    if (again && started) refresh();
  }
}
async function change(path, body, button) {
  if (!online) return;
  button.disabled = true;
  error.textContent = "";
  // Show the result at once, then confirm it. If the server refuses, the next check puts everything back.
  epoch++;
  if (path === "/advance") {
    moving.set(body.id, body.to);
    list = list.map((t) =>
      t.id === body.id ? { ...t, state: body.to, updated: Date.now() + clock } : t,
    );
    render();
  } else if (path === "/attend") {
    attended.add(callKey(body));
    calls = calls.filter((c) => c !== body);
    render();
  }
  try {
    await api(path, body);
    return true;
  } catch (e) {
    // When signed out, the sign-in form already says so.
    if ($("#auth").hidden) error.textContent = e.name === "AbortError" ? "No answer from the server. Checking…" : e.message;
    version = "";
    // Put the order or request back as it was; the next check brings the true state.
    if (started && path === "/advance")
      list = list.map((t) => (t.id === body.id && t.state === body.to ? { ...t, state: body.from } : t));
    if (started && path === "/attend" && !calls.includes(body)) calls = [...calls, body];
    if (started) render();
  } finally {
    button.disabled = false;
    if (path === "/advance") moving.delete(body.id);
    if (path === "/attend") attended.delete(callKey(body));
    epoch++;
    refresh();
  }
}
if (!captain)
  $("#intake").onclick = (e) =>
    change("/intake", { open: !open }, e.currentTarget);
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { view, seat: s, id, to, attend } = b.dataset;
  if (b.id === "moreCalls") {
    allCalls = !allCalls;
    render();
  }
  const call = attend && calls.find((c) => callKey(c) === attend);
  if (call) change("/attend", call, b);
  if (view) {
    filter = view;
    render();
  }
  if (s != null) {
    seat = +s;
    render();
  }
  if (id) {
    const t = list.find((t) => t.id === +id);
    if (
      to === "Declined" &&
      !confirm(
        "Decline ticket #" +
          id +
          " at table " +
          t.seat +
          "? The guest will see this.",
      )
    )
      return;
    const sent = await change("/advance", { id: t.id, from: t.state, to }, b);
    // Print only once the order is ours, so two screens never print the same new order.
    if (sent && !captain && to === "Preparing" && kot.on()) kot.issue(t);
  }
});
document.addEventListener("DOMContentLoaded", refresh);
// Changes arrive at once. The timer covers a lost connection and tells guests that staff are here.
const link = live("staff", () => started && refresh(), true);
let checked = 0;
function beat() {
  if (!started && !$("#auth").hidden) return;
  if (Date.now() - checked > (link.up && online ? 14000 : 2500)) refresh();
}
// Browsers slow a page's own timers when another program covers it. A worker's timer keeps going, so the counter still counts as open.
try {
  const timer = new Worker(URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 3000)"])));
  timer.onmessage = beat;
  timer.onerror = () => setInterval(beat, 3000);
} catch {
  setInterval(beat, 3000);
}
setInterval(tick, 10000);
