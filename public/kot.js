// Kitchen order tickets (KOT) on a thermal printer, through the browser's own printing.
const kot = (() => {
  const read = (key, fallback) => {
      try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
      } catch {
        return fallback;
      }
    },
    save = (key, value) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {}
    };
  // These choices belong to this device: only the one beside the printer should print by itself.
  // The order desk has no automatic option: the manager checks each order first.
  const autoBox = $("#kotAuto");
  let auto = !!autoBox && read("kotAuto", false),
    after = read("kotAfter", 0),
    paper = read("kotPaper", 80) === 58 ? 58 : 80,
    printed = read("kotPrinted", []);
  const page = document.createElement("style"),
    sheet = Object.assign(document.createElement("div"), { id: "kot" });
  sheet.setAttribute("aria-hidden", "true");
  document.head.append(page);
  document.body.append(sheet);

  // Kept inside the ticket, so it never prints as a missing picture. Until it arrives, the name is used.
  let logo = "<b>JABILI</b>";
  fetch("/logo-dark.svg")
    .then((r) => (r.ok ? r.text() : ""))
    .then((text) => {
      if (text.startsWith("<svg")) logo = text;
    })
    .catch(() => {});

  const markup = (t) => {
    const portions = t.items.reduce((n, i) => n + i.qty, 0);
    return `<section><header>${logo}<span>Kitchen order ticket</span></header>
 ${t.sample ? "<em>TEST</em>" : t.state === "Declined" ? "<em>DECLINED</em>" : printed.includes(t.id) ? "<em>REPRINT</em>" : ""}
 <div class="where"><strong>TABLE ${String(t.seat).padStart(2, "0")}</strong><span>KOT #${Number(t.id)}</span></div>
 <time>${new Date(t.placed).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
 <table>${t.items.map((i) => `<tr><td>${Number(i.qty)}</td><td>${esc(i.name)}${i.option ? "<i>" + esc(i.option) + "</i>" : ""}<small>${esc([i.category, i.sub].filter(Boolean).join(" · "))}</small></td></tr>`).join("")}</table>
 <div class="sum">${t.items.length} ${t.items.length === 1 ? "item" : "items"} · ${portions} ${portions === 1 ? "portion" : "portions"}</div>
 ${t.note ? `<div class="note"><b>NOTE</b>${esc(t.note)}</div>` : ""}</section>`;
  };
  // Returns how long the browser held the page: a print window holds it, direct printing does not.
  function print(tickets) {
    sheet.className = "w" + paper;
    sheet.innerHTML = tickets.map(markup).join("");
    // Thermal paper is a roll, so make the page exactly as long as the ticket.
    const height = Math.max(
      ...[...sheet.children].map((s) => s.getBoundingClientRect().height),
    );
    page.textContent = `@page { size: ${paper}mm ${Math.ceil((height * 25.4) / 96) + 4}mm; margin: 0; }`;
    // Remember first, so a refresh or a stuck printer never prints the same order again by itself.
    printed = [...new Set([...printed, ...tickets.filter((t) => !t.sample).map((t) => t.id)])].slice(-400);
    save("kotPrinted", printed);
    const start = performance.now();
    window.print();
    return performance.now() - start;
  }

  const box = $("#kotSetup"),
    note = $("#kotNote");
  function show() {
    if (autoBox) autoBox.checked = auto;
    $("#kotPaper").value = String(paper);
    $("#kotState").textContent = auto ? "Automatic" : autoBox ? "Manual" : paper + " mm paper";
  }
  if (autoBox) autoBox.onchange = (e) => {
    auto = e.target.checked;
    save("kotAuto", auto);
    // Start with the next order instead of printing everything already on the board.
    if (auto) {
      after = Math.max(0, ...list.map((t) => t.id));
      save("kotAfter", after);
    }
    note.textContent = auto
      ? "Each new order will print once on this device."
      : "Use Print KOT on an order.";
    show();
  };
  $("#kotPaper").onchange = (e) => {
    paper = Number(e.target.value);
    save("kotPaper", paper);
    show();
  };
  $("#kotTest").onclick = () =>
    print([
      {
        id: 0,
        seat: 1,
        sample: true,
        placed: Date.now(),
        note: "Test print. Do not cook.",
        items: [
          { qty: 2, name: "Gongura Chicken", option: "", category: "Andhra Special", sub: "Chicken" },
          { qty: 1, name: "Veg Manchow Soup", option: "", category: "Soups", sub: "Veg" },
        ],
      },
    ]);
  document.addEventListener("click", (e) => {
    const id = e.target.closest("[data-kot]")?.dataset.kot,
      t = id && list.find((t) => t.id === Number(id));
    if (t) issue(t);
  });
  function issue(t) {
    print([t]);
    render();
  }
  show();
  return {
    issue,
    label: (t) => (printed.includes(t.id) ? "Reprint KOT" : "Print KOT"),
    // Called after every check for orders.
    arrivals(tickets) {
      if (!auto) return;
      const fresh = tickets.filter(
        (t) => next[t.state] && t.id > after && !printed.includes(t.id),
      );
      if (!fresh.length) return;
      const held = print(fresh);
      render();
      if (held > 1500) {
        note.textContent =
          "A print window opened and held this page. Guests cannot order while it stays open. Set up direct printing on this computer, or turn automatic printing off.";
        box.open = true;
      }
    },
  };
})();
