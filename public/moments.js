// Short animations and sounds when a guest's order moves forward.
const moments = (() => {
  const confetti = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const x = Math.round(Math.cos(angle) * (70 + (i % 3) * 18));
    const y = Math.round(Math.sin(angle) * (48 + (i % 4) * 10) - 26);
    return `<i style="--x:${x}px;--y:${y}px;--r:${i * 67}deg;--c:${["#e2a93b", "#8d2438", "#4f8a63", "#f8d799"][i % 4]}"></i>`;
  }).join("");
  const scenes = {
    Preparing: {
      title: "Now cooking",
      text: "Our kitchen has started your order.",
      art: `<svg viewBox="0 0 200 150">
 <g class="flames"><path fill="#d9692b" d="M66 140c-10-14 4-20 2-34 12 8 16 22 8 34z"/><path fill="#f0a63a" d="M90 142c-13-16 5-24 3-41 15 10 19 27 9 41z"/><path fill="#d9692b" d="M117 140c-10-14 4-20 2-34 12 8 16 22 8 34z"/></g>
 <g class="steam" fill="none" stroke="#fff3d8" stroke-width="4" stroke-linecap="round"><path d="M72 62c-8-9 8-14 0-25"/><path d="M95 56c-8-9 8-14 0-25"/><path d="M118 62c-8-9 8-14 0-25"/></g>
 <g class="toss"><circle cx="76" cy="84" r="8" fill="#b5532a"/><circle cx="96" cy="81" r="9" fill="#d98a35"/><circle cx="116" cy="84" r="8" fill="#a33b2b"/><path d="M84 74q8-11 17-3-7 8-17 3z" fill="#69a86f"/><path d="M107 76q5-10 14-6-3 9-14 6z" fill="#69a86f"/></g>
 <g class="pan"><path fill="#20262a" d="M46 86h102c-3 23-20 32-51 32s-48-9-51-32z"/><rect x="144" y="86" width="50" height="9" rx="4.5" fill="#99651f"/><rect x="43" y="82" width="108" height="8" rx="4" fill="#3a444a"/></g></svg>`,
    },
    Ready: {
      title: "It’s ready!",
      text: "Your food is on its way to your table.",
      art: `<svg viewBox="0 0 200 150">
 <g class="rays" stroke="#f8d799" stroke-width="5" stroke-linecap="round"><path d="M100 10v15M52 26l9 13M148 26l-9 13M22 64l15 6M178 64l-15 6"/></g>
 <g class="bell"><rect x="94" y="34" width="12" height="13" rx="4" fill="#f8d799"/><path fill="#e2a93b" d="M44 108c0-36 24-62 56-62s56 26 56 62z"/><path fill="none" stroke="#fbe6b4" stroke-width="6" stroke-linecap="round" d="M60 94c3-17 12-28 26-34"/></g>
 <rect x="34" y="110" width="132" height="13" rx="6.5" fill="#99651f"/></svg>`,
    },
    Served: {
      title: "Enjoy your meal!",
      text: "Thank you for dining with Jabili.",
      art: `<div class="confetti">${confetti}</div><svg viewBox="0 0 200 150">
 <g class="steam" fill="none" stroke="#fff3d8" stroke-width="4" stroke-linecap="round"><path d="M82 66c-8-9 8-14 0-25"/><path d="M102 60c-8-9 8-14 0-25"/><path d="M122 66c-8-9 8-14 0-25"/></g>
 <path fill="#f0c35c" d="M58 114c4-28 20-40 43-40s39 12 43 40z"/><path fill="#b5532a" d="M80 86q12-12 24-3 10 7-2 14-20 4-22-11zM108 92q12-6 17 4-5 10-17 6z"/><path fill="#69a86f" d="M96 76q8-13 19-5-6 11-19 5z"/>
 <path fill="#fff9ed" d="M24 112h152c-6 14-26 20-76 20s-70-6-76-20z"/>
 <g class="lid"><circle cx="100" cy="42" r="7" fill="#f8d799"/><path fill="#cfd8d3" d="M38 112c0-38 26-64 62-64s62 26 62 64z"/><path fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" d="M56 98c3-19 14-31 29-37"/></g></svg>`,
    },
  };

  let wanted = true,
    audio;
  try {
    wanted = localStorage.getItem("jabiliSound") !== "off";
  } catch {}
  // Phones only allow sound after the guest has tapped the page.
  function wake() {
    if (!wanted) return;
    try {
      audio ||= new AudioContext();
      if (audio.state !== "running") audio.resume().catch(() => {});
    } catch {}
  }
  for (const type of ["click", "keydown"])
    document.addEventListener(type, wake);

  function note(frequency, at, length, volume, type = "sine") {
    const o = audio.createOscillator(),
      g = audio.createGain(),
      t = audio.currentTime + at;
    o.type = type;
    o.frequency.value = frequency;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + length + 0.05);
  }
  function sizzle() {
    const seconds = 1.8,
      rate = audio.sampleRate,
      buffer = audio.createBuffer(1, rate * seconds, rate),
      data = buffer.getChannelData(0);
    let pop = 0;
    for (let i = 0; i < data.length; i++) {
      if (Math.random() < 0.0009) pop = 1;
      pop *= 0.992;
      data[i] = (Math.random() * 2 - 1) * (0.3 + pop * 0.7);
    }
    const source = audio.createBufferSource(),
      filter = audio.createBiquadFilter(),
      g = audio.createGain(),
      t = audio.currentTime;
    source.buffer = buffer;
    filter.type = "highpass";
    filter.frequency.value = 3200;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter).connect(g).connect(audio.destination);
    source.start(t);
  }
  const sounds = {
    Preparing() {
      note(196, 0, 0.18, 0.16, "triangle");
      note(294, 0.09, 0.2, 0.12, "triangle");
      sizzle();
    },
    Ready() {
      for (const at of [0, 0.42])
        for (const [f, v] of [[1319, 0.16], [2637, 0.07], [3960, 0.035]])
          note(f, at, 1.1, v);
    },
    Served() {
      [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.11, 0.55, 0.13, "triangle"));
      for (const f of [523, 659, 784]) note(f, 0.5, 1.1, 0.06);
    },
  };
  function sound(state) {
    if (wanted && audio?.state === "running") sounds[state]();
  }

  const card = Object.assign(document.createElement("div"), { id: "moment" });
  card.setAttribute("popover", "manual");
  card.setAttribute("aria-hidden", "true"); // The order button already announces the change.
  document.body.append(card);
  const queue = [];
  let showing = false;
  function next() {
    const item = queue.shift();
    showing = !!item;
    if (!item) return;
    const scene = scenes[item.state];
    card.className = "on " + item.state;
    card.innerHTML = `<div class="art">${scene.art}</div><small>Order #${Number(item.id)}</small><strong>${scene.title}</strong><p>${scene.text}</p>`;
    // The top layer keeps the card above an open order sheet.
    try {
      card.showPopover();
    } catch {}
    sound(item.state);
    setTimeout(() => card.classList.add("bye"), 3900);
    setTimeout(() => {
      try {
        card.hidePopover();
      } catch {}
      card.className = "";
      card.innerHTML = "";
      next();
    }, 4200);
  }
  return {
    // Changes older than three minutes happened while the guest was away: skip them.
    play(ticket) {
      if (!scenes[ticket.state] || Date.now() - ticket.updated > 180000) return;
      const waiting = queue.findIndex((q) => q.id === ticket.id);
      if (waiting >= 0) queue.splice(waiting, 1);
      queue.push({ id: ticket.id, state: ticket.state });
      if (!showing) next();
    },
    get on() {
      return wanted;
    },
    toggle() {
      wanted = !wanted;
      try {
        localStorage.setItem("jabiliSound", wanted ? "on" : "off");
      } catch {}
      if (wanted) wake();
      else audio?.suspend().catch(() => {});
      return wanted;
    },
  };
})();
