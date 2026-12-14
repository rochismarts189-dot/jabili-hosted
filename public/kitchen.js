const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
let list = [],
  filter = "Active",
  seat = 0,
  open = true,
  online = false,
  clock = 0,
  sound,
  ring = false,
  started = false,
  version = "",
  pending = false,
  epoch = 0;
const next = {
  New: ["Preparing", "Start cooking"],
  Preparing: ["Ready", "Mark ready"],
  Ready: ["Served", "Mark served"],
};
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
    if (r.status === 401) login();
    const result = await r.json();
    if (!r.ok) throw Error(result.error || "Check connection");
    return result;
  } finally {
    clearTimeout(timer);
  }
}
function login() {
  epoch++;
  started = false;
  online = false;
  list = [];
  version = "";
  $("main").hidden = actions.hidden = true;
  $("#auth").hidden = false;
  $("#board").replaceChildren();
}
$("#auth").onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api("/login", { password: $("#pass").value });
    $("#pass").value = "";
    error.textContent = "";
    await refresh();
  } catch (e) {
    error.textContent = e.message;
  }
};
$("#leave").onclick = async () => {
  await api("/logout", {});
  location.reload();
};
$("#sound").onclick = async () => {
  sound ??= new AudioContext();
  await sound.resume();
  ring = !ring;
  $("#sound").textContent = ring ? "Sound on" : "Sound off";
  if (ring) chime();
};
function chime() {
  if (!ring) return;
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
    .querySelectorAll("time")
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
        `<button data-view="${f}" aria-pressed="${filter === f}">${f} · ${by(f).length}</button>`,
    )
    .join("");
  $("#seats").innerHTML = Array.from({ length: 11 }, (_, i) => {
    const count = active.filter((t) => !i || i === t.seat).length;
    return `<button aria-pressed="${seat === i}" data-seat="${i}">${i ? "T" + String(i).padStart(2, "0") : "All tables"}${count ? "<b>" + count + "</b>" : ""}</button>`;
  }).join("");
  const shown = by(filter);
  if (filter === "History") shown.reverse();
  $("#announce").textContent =
    (!open ? "Ordering paused. " : "") +
    (active.some((t) => t.state === "New" && !shown.includes(t))
      ? "New orders are hidden by this filter. Choose All tables and Active."
      : "");
  $("#intake").textContent = open ? "Pause orders" : "Resume orders";
  $("#board").innerHTML =
    shown
      .map((t) => {
        const action = next[t.state];
        return `<article class="${t.state}"><div class="head"><div><span class="state">${t.state}</span><strong>Table ${String(t.seat).padStart(2, "0")}</strong></div><div class="right">#${t.id}<br>${action ? '<time data-time="' + t.placed + '"></time>' : new Date(t.updated).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</div></div>
 <div class="body">${t.items.map((i) => `<div class="item"><b>${i.qty}×</b><div>${esc(i.name)}${i.option ? " · " + esc(i.option) : ""}<small>${esc(i.category)} ${esc(i.sub)}</small></div></div>`).join("")}${t.note ? "<p><strong>Guest note</strong><br>" + esc(t.note) + "</p>" : ""}</div>
 <div class="foot">${action ? `${t.state !== "Ready" ? '<button data-id="' + t.id + '" data-to="Declined">Decline</button>' : ""}<button class="go" data-id="${t.id}" data-to="${action[0]}">${action[1]}</button>` : "<small>" + t.state + " · ₹" + t.total + "</small>"}</div></article>`;
      })
      .join("") ||
    '<div class="empty"><img width="58" src="/moon.svg" alt="">' +
      (filter === "History"
        ? "No completed tickets in the last 12 hours."
        : seat
          ? "No matching tickets for table " + seat + "."
          : "No " +
            (filter === "Active" ? "active" : filter.toLowerCase()) +
            " orders.") +
      "</div>";
  tick();
}
async function refresh() {
  if (pending) return;
  pending = true;
  const old = epoch;
  try {
    const result = await api("/queue");
    if (old !== epoch) return;
    const fresh =
      started &&
      result.tickets.some(
        (t) => t.state === "New" && !list.some((p) => p.id === t.id),
      );
    started = true;
    online = true;
    $("#auth").hidden = true;
    $("main").hidden = actions.hidden = false;
    $("#sync").textContent = "● Live";
    $("#sync").classList.remove("off");
    clock = result.now - Date.now();
    list = result.tickets;
    open = result.open;
    const key = JSON.stringify([open, list]);
    if (key !== version) {
      version = key;
      render();
    }
    if (fresh) chime();
  } catch (e) {
    online = false;
    $("#sync").textContent = "Offline · reconnecting";
    $("#sync").classList.add("off");
    if (!started && $("#auth").hidden)
      error.textContent = "Cannot reach kitchen. Retrying…";
  } finally {
    pending = false;
  }
}
async function change(path, body, button) {
  if (!online) return;
  button.disabled = true;
  error.textContent = "";
  try {
    await api(path, body);
  } catch (e) {
    error.textContent = e.message;
  } finally {
    button.disabled = false;
    await refresh();
  }
}
$("#intake").onclick = (e) =>
  change("/intake", { open: !open }, e.currentTarget);
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { view, seat: s, id, to } = b.dataset;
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
    change("/advance", { id: t.id, from: t.state, to }, b);
  }
});
refresh();
setInterval(() => {
  if (started || $("#auth").hidden) refresh();
}, 4000);
setInterval(tick, 10000);
