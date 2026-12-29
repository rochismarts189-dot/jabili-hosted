// Short animations and sounds when a guest's order moves forward.
const moments = (() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const steam =
    '<g class="steam" fill="none" stroke="#fff3d8" stroke-width="4" stroke-linecap="round"><path d="M78 60c-9-10 9-15 0-27"/><path d="M100 54c-9-10 9-15 0-27"/><path d="M122 60c-9-10 9-15 0-27"/></g>';
  const scenes = {
    New: {
      title: "Order sent!",
      text: "The restaurant has your order.",
      time: 3000,
      art: `<svg viewBox="0 0 200 150"><path class="trail" d="M14 122C50 128 58 70 92 84s40 8 78-46" fill="none" stroke="#f3d69b" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9"/>
 <g class="plane"><path fill="#fff9ed" d="M176 22 118 46l20 12z"/><path fill="#f3d69b" d="M176 22l-38 36 4 26 11-15z"/><path fill="#e2b768" d="M138 58l4 26 7-19z"/></g></svg>`,
    },
    Preparing: {
      title: "Now cooking",
      text: "Our kitchen has started your order.",
      time: 4400,
      art: `<svg viewBox="0 0 200 150"><defs><radialGradient id="heat"><stop offset="0" stop-color="#ffb347" stop-opacity=".75"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient><linearGradient id="flame" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset=".5" stop-color="#f59a35"/><stop offset="1" stop-color="#d4512a"/></linearGradient></defs>
 <ellipse class="heat" cx="97" cy="122" rx="86" ry="40" fill="url(#heat)"/>
 <g class="flames" fill="url(#flame)"><path d="M52 142c-9-13 4-18 2-31 12 8 14 20 7 31z"/><path d="M72 145c-14-18 5-26 3-46 17 12 20 31 9 46z"/><path d="M96 147c-16-20 6-30 4-52 19 13 23 35 11 52z"/><path d="M121 145c-14-18 5-26 3-46 17 12 20 31 9 46z"/><path d="M143 142c-9-13 4-18 2-31 12 8 14 20 7 31z"/></g>
 ${steam}
 <g class="toss"><circle cx="72" cy="84" r="8" fill="#b5532a"/><circle cx="94" cy="81" r="9" fill="#e09a3f"/><circle cx="118" cy="84" r="8" fill="#a33b2b"/><path d="M80 74q8-11 17-3-7 8-17 3z" fill="#7cbb80"/><path d="M104 76q5-10 14-6-3 9-14 6z" fill="#69a86f"/><path d="M60 78q10-9 16 1" stroke="#d8372a" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="106" cy="86" r="5" fill="#f3d69b"/></g>
 <g class="pan"><path fill="#1b2024" d="M46 86h102c-3 23-20 32-51 32s-48-9-51-32z"/><path fill="none" stroke="#5a676e" stroke-width="4" stroke-linecap="round" d="M58 97c4 8 11 12 20 14"/><rect x="144" y="86" width="50" height="9" rx="4.5" fill="#b98a3f"/><rect x="43" y="82" width="108" height="8" rx="4" fill="#46525a"/></g></svg>`,
    },
    Ready: {
      title: "It’s ready!",
      text: "Your food is on its way to your table.",
      time: 4400,
      art: `<div class="sunburst"></div><svg viewBox="0 0 200 150"><defs><linearGradient id="brass" x2="1" y2="1"><stop offset="0" stop-color="#fff0c4"/><stop offset=".45" stop-color="#e9b54c"/><stop offset="1" stop-color="#b47c25"/></linearGradient></defs>
 <g class="rings" fill="none" stroke="#f8d799" stroke-width="3"><circle cx="100" cy="82" r="56"/><circle cx="100" cy="82" r="56"/></g>
 <g class="bell"><rect x="94" y="32" width="12" height="15" rx="5" fill="url(#brass)"/><path fill="url(#brass)" d="M44 108c0-36 24-62 56-62s56 26 56 62z"/><path fill="none" stroke="#fffaf0" stroke-width="6" stroke-linecap="round" opacity=".8" d="M60 94c3-17 12-28 26-34"/></g>
 <rect x="34" y="110" width="132" height="13" rx="6.5" fill="#8d5f1c"/><rect x="34" y="110" width="132" height="4" rx="2" fill="#d6a14a"/></svg>`,
    },
    Served: {
      title: "Enjoy your meal!",
      text: "Thank you for dining with Jabili.",
      time: 4800,
      art: `<div class="sunburst"></div><svg viewBox="0 0 200 150"><defs><linearGradient id="silver" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#cfd8d3"/><stop offset="1" stop-color="#93a39b"/></linearGradient></defs>
 ${steam}
 <path fill="#f0c35c" d="M58 114c4-28 20-40 43-40s39 12 43 40z"/><path fill="#b5532a" d="M80 86q12-12 24-3 10 7-2 14-20 4-22-11zM108 92q12-6 17 4-5 10-17 6z"/><path fill="#69a86f" d="M96 76q8-13 19-5-6 11-19 5z"/><g fill="#d98a35"><circle cx="74" cy="103" r="3"/><circle cx="96" cy="106" r="3"/><circle cx="126" cy="107" r="3"/></g>
 <path fill="#fff9ed" d="M24 112h152c-6 14-26 20-76 20s-70-6-76-20z"/><path fill="none" stroke="#e2b768" stroke-width="2" d="M34 117c12 9 34 11 66 11s54-2 66-11"/>
 <g class="lid"><circle cx="100" cy="42" r="7" fill="#f8d799"/><path fill="url(#silver)" d="M38 112c0-38 26-64 62-64s62 26 62 64z"/><path fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" d="M56 98c3-19 14-31 29-37"/></g></svg>`,
    },
  };

  // ---- Sound
  let wanted = true,
    audio,
    out;
  try {
    wanted = localStorage.getItem("jabiliSound") !== "off";
  } catch {}
  // Phones only allow sound after the guest has tapped the page.
  function wake() {
    if (!wanted) return;
    try {
      if (!audio) {
        audio = new AudioContext();
        // A soft room echo makes the bells ring naturally.
        const echo = audio.createConvolver(),
          wet = audio.createGain(),
          size = audio.sampleRate * 1.4,
          room = audio.createBuffer(2, size, audio.sampleRate);
        for (let side = 0; side < 2; side++) {
          const data = room.getChannelData(side);
          for (let i = 0; i < size; i++)
            data[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 3;
        }
        echo.buffer = room;
        wet.gain.value = 0.22;
        out = audio.createGain();
        out.connect(audio.destination);
        out.connect(echo).connect(wet).connect(audio.destination);
      }
      if (audio.state !== "running") audio.resume().catch(() => {});
    } catch {}
  }
  for (const type of ["click", "keydown"])
    document.addEventListener(type, wake);

  function note(frequency, at, length, volume, type = "sine", slideTo) {
    const o = audio.createOscillator(),
      g = audio.createGain(),
      t = audio.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(frequency, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + length + 0.05);
  }
  function noise(seconds, volume, from, to, crackle) {
    const rate = audio.sampleRate,
      buffer = audio.createBuffer(1, rate * seconds, rate),
      data = buffer.getChannelData(0);
    let pop = 0;
    for (let i = 0; i < data.length; i++) {
      if (crackle && Math.random() < 0.0009) pop = 1;
      pop *= 0.992;
      data[i] = (Math.random() * 2 - 1) * (crackle ? 0.3 + pop * 0.7 : 1);
    }
    const source = audio.createBufferSource(),
      filter = audio.createBiquadFilter(),
      g = audio.createGain(),
      t = audio.currentTime;
    source.buffer = buffer;
    filter.type = crackle ? "highpass" : "bandpass";
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + seconds * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter).connect(g).connect(out);
    source.start(t);
  }
  const sounds = {
    New() {
      noise(0.55, 0.12, 500, 3800);
      note(660, 0.38, 0.3, 0.1);
      note(990, 0.5, 0.5, 0.1);
    },
    Preparing() {
      note(196, 0, 0.18, 0.16, "triangle");
      note(294, 0.09, 0.2, 0.12, "triangle");
      noise(0.6, 0.12, 260, 900);
      noise(2.2, 0.15, 3000, 3600, true);
    },
    Ready() {
      for (const at of [0, 0.45])
        for (const [f, v] of [[1319, 0.15], [2637, 0.07], [3960, 0.035], [5274, 0.015]])
          note(f, at, 1.5, v);
    },
    Served() {
      [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.11, 0.6, 0.12, "triangle"));
      for (const f of [523, 659, 784, 1047]) note(f, 0.52, 1.5, 0.05);
      [2093, 2637, 3136, 4186].forEach((f, i) => note(f, 0.75 + i * 0.09, 0.6, 0.025));
    },
  };
  function feel(state) {
    if (!wanted) return;
    if (audio?.state === "running") sounds[state]();
    if (state === "Ready") navigator.vibrate?.([120, 70, 120]);
  }

  // ---- Sparks and confetti across the screen
  function particles(canvas, state) {
    const ratio = Math.min(devicePixelRatio || 1, 2),
      w = innerWidth,
      h = innerHeight,
      ctx = canvas.getContext("2d");
    if (!ctx) return () => {};
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.scale(ratio, ratio);
    const any = (a, b) => a + Math.random() * (b - a),
      pick = (list) => list[Math.floor(Math.random() * list.length)];
    const gold = ["#f8d799", "#fff3d3", "#e2a93b"],
      party = [...gold, "#b8324d", "#5fae7f", "#fffaf0"],
      embers = ["#ffb347", "#ff7a2f", "#ffe08a"];
    const bits = [];
    const burst = (n, make) => {
      for (let i = 0; i < n; i++) bits.push({ spin: any(0, 6), turn: any(-0.2, 0.2), born: 0, ...make(i) });
    };
    if (state === "Served")
      // Two cannons from the bottom corners.
      for (const side of [0, 1])
        burst(65, () => ({ x: side * w, y: h * 0.92, vx: (side ? -1 : 1) * any(1.5, w / 62), vy: -any(h / 75, h / 38), g: 0.27, size: any(5, 10), life: any(120, 210), colour: pick(party), born: any(20, 38), flat: true }));
    else if (state === "Preparing")
      burst(46, () => ({ x: w / 2 + any(-120, 120), y: h / 2 + any(20, 60), vx: any(-0.5, 0.5), vy: -any(1, 3.2), g: -0.005, size: any(1.2, 3.2), life: any(50, 110), colour: pick(embers), born: any(0, 170), glow: true }));
    else
      burst(state === "Ready" ? 60 : 34, (i) => {
        const angle = (i / (state === "Ready" ? 60 : 34)) * Math.PI * 2,
          speed = any(2.5, 7);
        return { x: w / 2, y: h / 2 - 50, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, g: 0.03, drag: 0.97, size: any(1.5, 4), life: any(50, 95), colour: pick(gold), born: state === "Ready" ? (i % 2) * 28 : 22, star: true };
      });
    let frame,
      last,
      time = 0;
    const draw = (now) => {
      // Same speed on every phone, whatever its refresh rate.
      const step = Math.min((now - (last ?? now)) / 16.7, 3);
      last = now;
      time += step;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (const p of bits) {
        const age = time - p.born;
        if (age > p.life) continue;
        alive = true;
        if (age < 0) continue;
        const drag = (p.drag ?? 0.992) ** step;
        p.vx *= drag;
        p.vy = p.vy * drag + p.g * step;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.spin += p.turn * step;
        ctx.save();
        ctx.globalAlpha = Math.min(1, ((p.life - age) / p.life) * 2);
        ctx.fillStyle = p.colour;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        if (p.flat) {
          ctx.scale(1, Math.cos(p.spin * 2.4));
          ctx.fillRect(-p.size / 2, -p.size * 0.7, p.size, p.size * 1.4);
        } else if (p.star) {
          const s = p.size * 2;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.quadraticCurveTo(0, 0, s, 0);
          ctx.quadraticCurveTo(0, 0, 0, s);
          ctx.quadraticCurveTo(0, 0, -s, 0);
          ctx.quadraticCurveTo(0, 0, 0, -s);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, 7);
          ctx.fill();
          ctx.globalAlpha *= 0.25;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 2.6, 0, 7);
          ctx.fill();
        }
        ctx.restore();
      }
      if (alive) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }

  // ---- The card
  const stage = Object.assign(document.createElement("div"), { id: "moment" });
  stage.setAttribute("popover", "manual");
  stage.setAttribute("aria-hidden", "true"); // The order button already announces the change.
  document.body.append(stage);
  const queue = [];
  let showing = false;
  function next() {
    const item = queue.shift();
    showing = !!item;
    if (!item) return;
    const scene = scenes[item.state];
    stage.className = "on " + item.state;
    stage.innerHTML = `<canvas></canvas><div class="card"><div class="art">${scene.art}</div><small>Order #${Number(item.id)}</small><strong>${scene.title}</strong><p>${scene.text}</p></div>`;
    // The top layer keeps the card above an open order sheet.
    try {
      stage.showPopover();
    } catch {}
    const stop = calm.matches
      ? () => {}
      : particles(stage.querySelector("canvas"), item.state);
    feel(item.state);
    setTimeout(() => stage.classList.add("bye"), scene.time - 300);
    setTimeout(() => {
      stop();
      try {
        stage.hidePopover();
      } catch {}
      stage.className = "";
      stage.innerHTML = "";
      next();
    }, scene.time);
  }
  return {
    // Changes older than three minutes happened while the guest was away: skip them.
    play(ticket) {
      if (!Object.hasOwn(scenes, ticket.state) || (ticket.now || Date.now()) - ticket.updated > 180000) return;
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
