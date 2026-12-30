const $ = (id) => document.getElementById(id),
  el = (tag, text) => {
    let e = document.createElement(tag);
    e.textContent = text;
    return e;
  };
let rows = [],
  rev,
  origin,
  links,
  dirty = false,
  editing,
  local,
  published;
const msg = (t) => ($("message").textContent = t);
const cat = $("category"),
  find = $("find");
const cats = () => [...new Set(rows.map((d) => d.category))];
const blank = () => ({
  id: crypto.randomUUID(),
  category: cat.value,
  name: "",
  sub: "",
  type: "u",
  price: null,
  description: "",
  variants: [],
  available: true,
  featured: false,
});
async function api(url, data) {
  // On a stuck connection the manager must hear about it. Photos may take longer.
  const stop = new AbortController(),
    timer = setTimeout(() => stop.abort(), data instanceof Blob ? 90000 : 25000);
  try {
    const r = await fetch(
      url,
      data === undefined
        ? { signal: stop.signal }
        : {
            method: "POST",
            headers: { "X-Menu": "1" },
            body: data instanceof Blob ? data : JSON.stringify(data),
            signal: stop.signal,
          },
    );
    const value = await r.json().catch(() => ({ error: "The server did not answer properly. Please try again." }));
    if (!r.ok || value.error) throw Error(value.error || "Could not complete request");
    return value;
  } catch (e) {
    throw e?.name === "AbortError" ? Error("No answer from the server. Check the internet and try again.") : e;
  } finally {
    clearTimeout(timer);
  }
}
// The menu texts this page loaded or sent. When an answer got lost, the server may already have our own change.
let known = [];
async function sendMenu(path, more) {
  const send = async () => (rev = (await api(path, { rows, rev, ...more })).rev),
    ours = known,
    text = JSON.stringify(rows);
  known = [...ours, text];
  try {
    await send();
  } catch (e) {
    if (!/^Draft changed elsewhere/.test(e.message)) throw e;
    const now = await api("/draft");
    if (!ours.includes(JSON.stringify(now.rows))) throw e; // Really someone else's change.
    rev = now.rev;
    await send();
  }
  known = [text];
}
// Every failure ends up here, in plain words.
function problem(error) {
  let text = error?.message || "Something went wrong. Please try again.";
  if (error instanceof TypeError && /fetch|load|network/i.test(text)) text = "No internet connection. Check the Wi-Fi and try again.";
  if (error instanceof SyntaxError) text = "That text could not be read. Check for a missing comma, quote or bracket.";
  if (text === "Sign in to continue" && !$("studio").hidden) {
    text = "Your sign-in has ended. Sign in again: your unsaved changes are still here.";
    $("signin").hidden = false;
    if (dlg.open) dlg.close();
    $("signin").scrollIntoView({ block: "center" });
  }
  msg(text);
  if (dlg.open) $("err").textContent = text;
}
addEventListener("unhandledrejection", (e) => {
  e.preventDefault();
  problem(e.reason);
});
addEventListener("error", (e) => e.error && (e.preventDefault(), problem(e.error)));
window.onbeforeunload = (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
};
async function load() {
  try {
    ({ rows, rev, origin, links, local, published } = await api("/draft"));
    known = [JSON.stringify(rows)];
    $("studio").hidden = $("out").hidden = false;
    $("signin").hidden = true;
    $("warning").textContent = local
      ? "Test on the restaurant Wi-Fi and reserve this computer’s IP before printing."
      : "Print after confirming the live menu on a phone.";
    refresh();
    qr();
    msg("");
    showLogins(await api("/logins"), true);
    // A link such as /admin#availability opens that section.
    if (location.hash) [...document.querySelectorAll(".workspace-nav a")].find((a) => a.hash === location.hash)?.click();
  } catch (err) {
    $("signin").hidden = false;
    if (err.message !== "Sign in to continue") msg(err.message);
  }
}
$("signin").onsubmit = async (e) => {
  e.preventDefault();
  const { role } = await api("/login", { password: $("password").value });
  $("password").value = "";
  // Each login opens its own screen.
  if (role !== "manager") return location.replace("/" + role);
  if (dirty) {
    $("signin").hidden = true;
    return msg("Signed in again. Save your draft to keep your changes.");
  }
  await load();
};
$("out").onclick = async () => {
  if (dirty && !confirm("Discard unsaved changes?")) return;
  await api("/logout", {});
  dirty = false;
  location.reload();
};
function refresh(selected = cat.value) {
  cat.replaceChildren();
  $("cats").replaceChildren();
  for (const c of cats()) {
    cat.add(new Option(c, c));
    $("cats").append(new Option(c, c));
  }
  if (cats().includes(selected)) cat.value = selected;
  document.body.classList.toggle("unsaved", dirty);
  $("state").textContent =
    rows.length +
    " dishes · " +
    cats().length +
    " categories · " +
    (dirty
      ? "Unsaved changes"
      : published
        ? "Published menu exists"
        : "Awaiting first review");
  render();
}
function render() {
  const items = $("items");
  items.replaceChildren();
  const visible = rows.filter((d) =>
    find.value
      ? d.name.toLowerCase().includes(find.value.toLowerCase())
      : d.category === cat.value,
  );
  $("summary").textContent = visible.length + " dishes · Select a row to edit";
  for (const d of visible) {
    let b = el(
      "button",
      (d.description?.toLowerCase().includes("estimated")
        ? "Estimate · "
        : "") +
        (d.featured ? "✦ " : "") +
        d.name +
        (d.sub ? " · " + d.sub : ""),
    );
    const values = d.variants.length
      ? d.variants.map((v) => v.price)
      : [d.price];
    b.append(
      el(
        "span",
        d.available
          ? [...new Set(values)]
              .map((n) => (n == null ? "Ask staff" : "₹" + n))
              .join(" / ")
          : "Unavailable",
      ),
    );
    b.dataset.dish = d.id;
    b.onclick = () => edit(d);
    items.append(b);
  }
}
// One-screen form for Telugu names, spice and allergens.
function drawLabels() {
  const pick = $("labelCategory"),
    keep = pick.value || cat.value;
  pick.replaceChildren(...cats().map((c) => new Option(c, c)));
  if (cats().includes(keep)) pick.value = keep;
  const count = () => {
    const n = (k) => rows.filter((d) => d[k]).length;
    $("labelProgress").textContent =
      `Filled in: Telugu ${n("te")}, spice ${n("spice")}, allergens ${n("allergens")} of ${rows.length} dishes`;
  };
  count();
  $("labelList").replaceChildren(
    ...rows
      .filter((d) => d.category === pick.value)
      .map((d) => {
        const line = el("div", ""),
          te = el("input", ""),
          spice = $("spice").cloneNode(true),
          allergens = el("input", "");
        spice.removeAttribute("id");
        te.lang = "te";
        te.placeholder = "Telugu name";
        allergens.placeholder = "Allergens, e.g. Milk, Nuts";
        for (const [key, input] of Object.entries({ te, spice, allergens })) {
          const value = d[key] || "";
          if (key === "spice" && value && ![...spice.options].some((o) => o.value === value))
            spice.add(new Option(value, value));
          input.value = value;
          input.setAttribute(
            "aria-label",
            { te: "Telugu name", spice: "Spice level", allergens: "Allergens" }[key] + " for " + d.name,
          );
          input.onchange = () => {
            const dish = rows.find((x) => x.id === d.id);
            if (!dish) return;
            dish[key] = input.value.trim();
            changed(cat.value);
            count();
          };
        }
        line.append(el("b", d.name + (d.sub ? " · " + d.sub : "")), te, spice, allergens);
        return line;
      }),
  );
}
$("labels").ontoggle = () => $("labels").open && drawLabels();
$("labelCategory").onchange = drawLabels;
cat.onchange = () => {
  find.value = "";
  render();
};
find.oninput = render;
function changed(c) {
  dirty = true;
  refresh(c);
  msg("Changes in memory. Save draft to keep them.");
}
function move(delta) {
  const order = cats(),
    i = cat.selectedIndex,
    j = i + delta;
  if (!order[j]) return;
  [order[i], order[j]] = [order[j], order[i]];
  rows.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  changed(cat.value);
}
$("up").onclick = () => move(-1);
$("down").onclick = () => move(1);
$("rename").onclick = () => {
  const name = prompt("New category name", cat.value)?.trim();
  if (name && name !== cat.value && cats().includes(name)) return msg(`There is already a category called ${name}. Choose another name.`);
  if (name && !cats().includes(name)) {
    rows
      .filter((d) => d.category === cat.value)
      .forEach((d) => (d.category = name));
    changed(name);
  }
};
$("new").onclick = () => {
  const name = prompt("Name your category and add its first dish")?.trim();
  if (name) edit({ ...blank(), category: name });
};
$("add").onclick = () => edit(blank());
const fields = [
  "name",
  "sub",
  "te",
  "description",
  "type",
  "price",
  "spice",
  "allergens",
];
const dlg = document.querySelector("dialog");
backCloses(dlg);
$("png").addEventListener("click", async e => {
  e.preventDefault();
  try {
    const response = await fetch($("svg").href);
    if (!response.ok) throw Error("Sign in as manager before downloading codes.");
    const svg = await response.blob();
    const svgUrl = URL.createObjectURL(svg);
    const image = new Image(); image.src = svgUrl;
    await image.decode();
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 900;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white"; ctx.fillRect(0, 0, 900, 900);
      ctx.drawImage(image, 0, 0, 900, 900);
      const png = await new Promise(ok => canvas.toBlob(ok, "image/png"));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(png); a.download = "Jabili-Table-" + ($("table").value || "Browse") + ".png";
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } finally { URL.revokeObjectURL(svgUrl); }
  } catch (error) { msg(error.message); }
});
// Set while a dish is being saved, because its photo can take a few seconds to upload.
let saving = null;
dlg.addEventListener("close", () => (saving = null));
function edit(d) {
  editing = d;
  saving = null;
  $("edit").reset();
  $("err").textContent = "";
  if (d.spice && ![...$("spice").options].some((o) => o.value === d.spice))
    $("spice").add(new Option(d.spice, d.spice));
  for (const k of fields) $(k).value = d[k] ?? "";
  $("cat").value = d.category;
  const group = rows.filter((x) => x.category === d.category);
  $("position").value = group.includes(d)
    ? group.indexOf(d) + 1
    : group.length + 1;
  $("delete").hidden = !rows.includes(d);
  $("featured").checked = d.featured;
  $("available").checked = d.available;
  $("variants").value = d.variants
    .map((v) => [v.name, v.price ?? "", v.type].join(" | "))
    .join("\n");
  dlg.showModal();
  dlg.scrollTop = 0;
}
$("cancel").onclick = () => dlg.close();
$("delete").onclick = () => {
  if (confirm("Delete " + editing.name + " from the draft?")) {
    rows = rows.filter((d) => d !== editing);
    dlg.close();
    changed(cat.value);
  }
};
$("edit").onsubmit = async (e) => {
  e.preventDefault();
  if (saving) return;
  const mine = (saving = {});
  try {
    await saveDish(mine);
  } finally {
    if (saving === mine) saving = null;
  }
};
async function saveDish(mine) {
  const d = { ...editing };
  for (const k of fields) d[k] = $(k).value.trim();
  d.category = $("cat").value.trim();
  d.price = d.price ? Number(d.price) : null;
  d.available = $("available").checked;
  d.featured = $("featured").checked;
  d.variants = $("variants")
    .value.split("\n")
    .filter((s) => s.trim())
    .map((s) => {
      const [name, price, type] = s.split("|").map((x) => x.trim());
      if (
        (price && !(Number(price) > 0)) ||
        !["u", "n", "v"].includes(type || d.type)
      )
        throw Error("Check option price and type (u, v or n)");
      return {
        name,
        price: price ? Number(price) : null,
        type: type || d.type,
      };
    });
  if (d.type === "m" && !d.variants.length) throw Error("A mixed dish needs its choices, one per line. For example: Veg | 200 | v");
  if (new Set(d.variants.map((v) => v.name)).size < d.variants.length) throw Error("Two choices have the same name.");
  if ($("remove").checked) delete d.image;
  if ($("photo").files.length) {
    $("err").textContent = "Uploading the photo…";
    d.image = (await api("/upload", await webpPhoto($("photo").files[0]))).image;
    if (saving !== mine) return; // Cancelled in the meantime.
  }
  const order = [...new Set([...cats(), d.category])];
  rows = rows.filter((x) => x !== editing);
  const group = rows.filter((x) => x.category === d.category);
  group.splice(Math.max(0, Number($("position").value) - 1), 0, d);
  rows = order.flatMap((c) =>
    c === d.category ? group : rows.filter((x) => x.category === c),
  );
  dlg.close();
  find.value = "";
  changed(d.category);
  refocus("dish", d.id);
}
// The list was drawn again, so put the keyboard back where it was.
const refocus = (key, id) =>
  document.querySelector(`[data-${key}="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
// A double tap must not send the menu twice: the second one would look like someone else's change.
let sendingMenu = false;
const once = (work) => async () => {
  if (sendingMenu) return;
  sendingMenu = true;
  try {
    await work();
  } finally {
    sendingMenu = false;
  }
};
$("save").onclick = once(async () => {
  const snapshot = JSON.stringify(rows);
  msg("Saving…");
  await sendMenu("/save");
  dirty = JSON.stringify(rows) !== snapshot;
  refresh();
  msg(dirty ? "More edits to save" : "Draft saved. Preview before publishing.");
});
$("publish").onclick = once(async () => {
  if (dirty) return msg("Save and preview your draft first.");
  const unknown = rows.filter((d) =>
    d.variants.length
      ? d.variants.some((v) => v.price == null)
      : d.price == null,
  );
  if (
    !confirm(
      "Have you verified all " +
        rows.length +
        " dishes, prices, choices and food types against the source?\n\nAsk staff for pricing — " +
        unknown.map((d) => d.name).join(", ") +
        "\nEstimated prices — " +
        rows
          .filter((d) => d.description?.toLowerCase().includes("estimated"))
          .map((d) => d.name)
          .join(", ") +
        "\n\nPublish the saved draft to guests?",
    )
  )
    return;
  msg("Publishing…");
  await sendMenu("/publish", { confirmed: true });
  published = true;
  refresh();
  msg("Menu published. The QR address is unchanged.");
});
$("export").onclick = () => {
  const a = el("a", "");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" }),
  );
  a.download = "Jabili-menu.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
function qr() {
  const t = $("table").value;
  $("table").max = links.length;
  $("tableCount").textContent = links.length;
  if (t && !(Number.isInteger(+t) && +t >= 1 && +t <= links.length)) return;
  $("table").value = t;
  const q = t ? "?table=" + t : "";
  $("fallback").textContent = t ? links[+t - 1] : origin + "/";
  $("label").textContent = t ? "Table " + t : "";
  $("qr").src = $("svg").href = "/qr.svg" + q;
  $("png").href = "/qr.png" + q;
}
async function webpPhoto(file) {
  if (file.size > 10000000) throw Error("Select a photo under 10 MB");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("This photo could not be opened. Choose a JPG or PNG photo.");
  });
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const save = (type) => new Promise((ok) => canvas.toBlob(ok, type, 0.82));
    const blob = await save("image/webp");
    // iPhones and iPads cannot make WebP files.
    return blob?.type === "image/webp" ? blob : await save("image/jpeg");
  } finally { bitmap.close(); }
}
$("table").oninput = qr;
const style = el("style", "");
document.head.append(style);
document.querySelectorAll("[data-paper]").forEach(
  (b) =>
    (b.onclick = async () => {
      await $("qr").decode();
      style.textContent =
        "@page{size:" +
        (b.dataset.paper === "A6" ? "105mm 148mm" : "148mm 210mm") +
        ";margin:0}";
      document.body.append($("stand"));
      window.print();
    }),
);
window.onafterprint = () => $("slot").append($("stand"));
function csv(text) {
  let a = [],
    row = [],
    quoted = false,
    s = "";
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        s += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(s.trim());
      s = "";
      if (c === "\n") {
        a.push(row);
        row = [];
      }
    } else s += c;
  }
  if (s || row.length) a.push([...row, s.trim()]);
  return a;
}
function sheet(a) {
  if (!a.length) throw Error("No menu rows found");
  let keys = a.shift().map((k) => String(k).trim().toLowerCase());
  return a
    .filter((r) => r.some((x) => x != null && x !== ""))
    .map((row) => Object.fromEntries(keys.map((k, i) => [k, row[i] ?? ""])));
}
function normalize(a, taken = []) {
  if (!Array.isArray(a) || !a.length) throw Error("No menu rows found");
  const ids = new Set(taken),
    kinds = { v: "v", veg: "v", n: "n", "non-veg": "n", nonveg: "n", m: "m", mixed: "m", u: "u", "": "u" };
  return a.map((raw) => {
    const d = {
      ...blank(),
      ...raw,
      category: String(raw?.category ?? "").trim(),
      name: String(raw?.name ?? "").trim(),
    };
    // Adding a menu that was exported from here must not repeat its dish numbers.
    d.id = String(d.id ?? "");
    if (!/^[\w-]{1,120}$/.test(d.id) || ids.has(d.id)) d.id = crypto.randomUUID();
    ids.add(d.id);
    if (!d.category || !d.name)
      throw Error("Every row needs a category and name");
    d.type = kinds[String(d.type ?? "").trim().toLowerCase()] || d.type;
    for (const k of ["sub", "te", "description", "spice", "allergens"]) if (d[k] !== undefined) d[k] = String(d[k] ?? "").trim();
    if (d.available == null || d.available === "") d.available = true; // An empty cell is not a "no".
    d.price =
      d.price == null || d.price === ""
        ? null
        : Number(String(d.price).replace(/[₹,]/g, ""));
    if (d.price !== null && !(d.price > 0))
      throw Error("Check price for " + d.name);
    for (const k of ["available", "featured"])
      d[k] = ["1", "true", "yes"].includes(String(d[k]).toLowerCase());
    if (typeof d.variants === "string")
      d.variants = JSON.parse(d.variants || "[]");
    if (
      !Array.isArray(d.variants) ||
      d.variants.some((v) => !v || typeof v.name !== "string")
    )
      throw Error("Check variants");
    return d;
  });
}
function review(a) {
  if (!Array.isArray(a) || !a.length) throw Error("No menu rows found");
  $("data").value = JSON.stringify(a, null, 2);
  $("review").hidden = false;
  msg("Check " + a.length + " rows. The draft has not changed.");
}
// Excel keeps styled, linked and calculated cells as objects.
const cell = (v) =>
  v == null || v.error
    ? ""
    : v.richText
      ? v.richText.map((part) => part.text).join("")
      : v.result !== undefined
        ? cell(v.result)
        : v.text !== undefined
          ? cell(v.text)
          : v.formula || v.sharedFormula
            ? ""
            : v;
const unreadable = () => {
  throw Error("That file could not be read. Check that it opens on this computer, or choose another file.");
};
async function ocr(file) {
  return (await api("/ocr", file)).text;
}
$("import").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  e.target.value = ""; // So a corrected file with the same name can be chosen again.
  $("review").hidden = $("assisted").hidden = true;
  $("source").replaceChildren();
  $("lines").value = "";
  $("group").value = cat.value;
  if (f.size > 10000000) throw Error("Select a file under 10 MB");
  msg("Reading menu…");
  const ext = f.name.split(".").pop().toLowerCase();
  if (ext === "json") return review(JSON.parse(await f.text()));
  if (ext === "csv") return review(sheet(csv(await f.text())));
  if (ext === "xlsx") {
    if (!window.ExcelJS)
      await new Promise((ok, fail) => {
        let s = el("script", "");
        s.src = "/excel.js";
        s.onload = ok;
        s.onerror = fail;
        document.head.append(s);
      });
    let wb = new window.ExcelJS.Workbook();
    await wb.xlsx.load(await f.arrayBuffer()).catch(unreadable);
    if (!wb.worksheets[0]) unreadable();
    const a = [];
    wb.worksheets[0].eachRow((row) => a.push(Array.from(row.values.slice(1), cell)));
    return review(sheet(a));
  }
  $("assisted").hidden = false;
  if (ext === "pdf") {
    const pdf = await import("/pdf.mjs");
    pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
    const doc = await pdf.getDocument({
      data: await f.arrayBuffer(),
      isEvalSupported: false,
    }).promise.catch(unreadable);
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i),
        canvas = el("canvas", ""),
        viewport = page.getViewport({
          scale: 1800 / Math.max(...page.view.slice(2)),
        });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      $("source").append(canvas);
      const content = await page.getTextContent();
      let lines = new Map();
      for (let item of content.items)
        if (item.str) {
          let y = Math.round(item.transform[5] / 4);
          lines.set(y, (lines.get(y) || "") + " " + item.str);
        }
      $("lines").value +=
        (lines.size
          ? [...lines.values()].join("\n")
          : await ocr(await new Promise((ok) => canvas.toBlob(ok)))) + "\n";
    }
  } else {
    let img = new Image();
    img.src = URL.createObjectURL(f);
    $("source").append(img);
    $("lines").value = await ocr(f);
  }
  msg("Compare with the original. Correct each line before extracting.");
};
$("parse").onclick = () =>
  review(
    $("lines")
      .value.split("\n")
      .filter((x) => x.trim())
      .map((x) => {
        const m = x.match(
          /^(.+?)\s+(?:Rs\.?\s*|₹\s*)?(\d+(?:\.\d+)?)\s*(?:\/-)?\s*$/i,
        );
        return {
          category: $("group").value,
          name: m ? m[1] : x,
          price: m ? Number(m[2]) : null,
        };
      }),
  );
for (const action of ["replace", "append"])
  $(action).onclick = () => {
    const a = normalize(JSON.parse($("data").value), action === "append" ? rows.map((d) => d.id) : []);
    if (
      !confirm("Confirm review of " + a.length + " dishes and " + action + "?")
    )
      return;
    rows = action === "replace" ? a : [...rows, ...a];
    $("review").hidden = true;
    find.value = "";
    changed(a[0].category);
  };
load();

let stock,
  onlyHidden = false,
  busyStock = false;
function drawStock() {
  if (!stock) return;
  const term = $("stockSearch").value.trim().toLowerCase();
  const node = $("stockList");
  node.replaceChildren();
  $("onlyHidden").textContent = "Hidden today (" + stock.hidden.length + ")";
  $("onlyHidden").setAttribute("aria-pressed", String(onlyHidden));
  for (const d of stock.list) {
    const hidden = stock.hidden.includes(d.id);
    if (
      (onlyHidden && !hidden) ||
      ![d.name, d.sub, d.category].join(" ").toLowerCase().includes(term)
    )
      continue;
    const line = el("div", ""),
      title = el("span", d.name),
      btn = el(
        "button",
        hidden ? "Restore" : d.available ? "Hide today" : "Unavailable",
      );
    title.append(el("small", [d.category, d.sub].filter(Boolean).join(" · ")));
    btn.className = hidden ? "restore" : "";
    btn.disabled = !d.available && !hidden;
    btn.dataset.stock = d.id;
    btn.onclick = () =>
      stockRequest({ day: stock.day, id: d.id, name: d.name, hide: !hidden });
    line.append(title, btn);
    node.append(line);
  }
  if (!node.children.length)
    node.textContent = stock.list.length
      ? "No matching dishes."
      : "Publish the menu to manage daily availability.";
}
async function stockRequest(change) {
  if (busyStock) return;
  busyStock = true;
  $("stockMsg").textContent = change ? "Updating…" : "Loading…";
  try {
    stock = await api("/today", change);
    const onList = $("stockList").contains(document.activeElement);
    drawStock();
    if (change && onList) refocus("stock", change.id);
    $("stockMsg").textContent = change
      ? change.name + (change.hide ? " hidden until 4 a.m." : " restored.")
      : "";
  } catch (e) {
    $("stockMsg").textContent = e.message;
  } finally {
    busyStock = false;
  }
}
// The shortcuts at the top open the section they lead to.
for (const link of document.querySelectorAll('.workspace-nav a[href^="#"]'))
  link.addEventListener("click", () => {
    const section = $(link.hash.slice(1));
    if (section.tagName === "DETAILS") section.open = true;
  });
$("availability").ontoggle = () => {
  if ($("availability").open) stockRequest();
};
$("stockSearch").oninput = drawStock;
$("onlyHidden").onclick = () => {
  onlyHidden = !onlyHidden;
  drawStock();
};

// Staff logins: the manager sets the counter and captain passwords, and can sign their devices out.
const loginCards = [...document.querySelectorAll(".login-card")];
function showLogins({ minimum, logins }, first) {
  $("loginsHelp").textContent = `Choose a different password for each, ${minimum} characters or more. Three or four words are easy to remember. Saving a new password signs out the devices using the old one.`;
  for (const card of loginCards) {
    const { changed, devices } = logins.find((l) => l.role === card.dataset.role);
    card.password.minLength = minimum;
    card.querySelector(".login-state").textContent = changed
      ? `On · ${devices} ${devices === 1 ? "device" : "devices"} signed in`
      : "Not set up yet";
    card.querySelector(".login-more").hidden = !changed;
    card.querySelector(".primary").textContent = changed ? "Change password" : "Save password";
  }
  const missing = logins.filter((l) => !l.changed).length;
  $("loginsState").textContent = missing ? "Set up needed" : "Counter and captain";
  if (first && missing) $("staffLogins").open = true;
}
async function changeLogin(card, action, password) {
  const name = card.querySelector("h3").textContent, state = card.querySelector(".login-state");
  try {
    showLogins(await api("/logins", { role: card.dataset.role, action, password }));
    if (action === "set") {
      card.reset();
      state.textContent = `Saved. Give this password to the ${name.toLowerCase()}. It is not shown again.`;
    }
  } catch (e) {
    state.textContent = e.message;
  }
}
for (const card of loginCards) {
  card.onsubmit = (e) => {
    e.preventDefault();
    changeLogin(card, "set", card.password.value);
  };
  card.onclick = (e) => {
    const { action } = e.target.dataset, name = card.querySelector("h3").textContent.toLowerCase();
    if (action === "signout" && confirm(`Sign out every ${name} device?`)) changeLogin(card, action);
    if (action === "off" && confirm(`Turn the ${name} login off? Its devices are signed out and the password stops working.`)) changeLogin(card, action);
  };
}
$("staffLogins").ontoggle = async (e) => {
  if (e.target.open) showLogins(await api("/logins"));
};
