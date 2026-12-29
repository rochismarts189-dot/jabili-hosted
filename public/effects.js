// Visual effects for the customer menu. Ordering never waits for them.
const effects = (() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  // The opening plays while the menu loads, never after it. It is skipped for six hours once seen, or by a tap.
  const start = performance.now();
  let opening = false;
  const lift = () => {
    if (!opening) return;
    opening = false;
    root.classList.add("opened");
    setTimeout(() => root.classList.remove("opening", "opened"), 260);
  };
  try {
    if (!calm.matches && !(Date.now() - localStorage.getItem("jabiliOpened") < 6 * 3600000)) {
      localStorage.setItem("jabiliOpened", Date.now());
      opening = true;
      root.classList.add("opening");
      setTimeout(lift, 1400); // Even on a very slow connection.
      addEventListener("pointerdown", lift, { once: true, passive: true });
    }
  } catch {}

  let watcher,
    drawn = false;
  return {
    // The menu is on the page: let the logo finish (0.7 s from the start) and lift the curtain.
    ready() {
      setTimeout(lift, Math.max(0, 700 - (performance.now() - start)));
    },
    // Dishes rise in just before they reach the screen. They are never hidden, so fast scrolling shows no gaps.
    reveal(container) {
      watcher?.disconnect();
      if (calm.matches || !("IntersectionObserver" in window)) return;
      const again = drawn;
      drawn = true;
      let first = true;
      watcher = new IntersectionObserver(
        (entries) => {
          let order = 0;
          for (const { isIntersecting, target } of entries) {
            if (!isIntersecting) continue;
            watcher.unobserve(target);
            // Later refreshes must not make dishes blink while a guest is reading them.
            if (first && again) continue;
            target.style.setProperty("--d", Math.min(order++, 6) * 28 + "ms");
            target.classList.add("rise");
          }
          first = false;
        },
        { rootMargin: "0px 0px 30px 0px" },
      );
      for (const item of container.querySelectorAll("article, section > h2, h3, .plate")) watcher.observe(item);
    },
    pop(element) {
      if (!calm.matches) element.animate([{ scale: 1.7 }, { scale: 1 }], { duration: 220, easing: "cubic-bezier(.2, 1.6, .4, 1)" });
    },
    // The small photo grows into the large one while the sheet opens underneath.
    grow(from, to) {
      if (calm.matches || !HTMLElement.prototype.showPopover) return;
      const a = from.getBoundingClientRect(),
        b = to.getBoundingClientRect();
      // Where the photo will be once the sheet has finished sliding in.
      const sheet = to.closest("dialog"),
        slide = new DOMMatrix(getComputedStyle(sheet).transform).m42;
      if (!a.width || !b.width || !b.height) return;
      const copy = Object.assign(new Image(), { src: from.src, alt: "", className: "growing" });
      copy.setAttribute("popover", "manual");
      copy.style.cssText = `left:${b.left}px;top:${b.top - slide}px;width:${b.width}px;height:${b.height}px`;
      document.body.append(copy);
      copy.showPopover();
      copy.animate(
        [
          { transform: `translate(${a.left - b.left}px, ${a.top - b.top + slide}px) scale(${a.width / b.width}, ${a.height / b.height})`, opacity: 1 },
          { transform: "none", opacity: 1, offset: 0.8 },
          { transform: "none", opacity: 0 },
        ],
        { duration: 340, easing: "cubic-bezier(.2, .8, .2, 1)" },
      ).onfinish = () => copy.remove();
      setTimeout(() => copy.remove(), 600);
    },
    // The dish photo flies to the order button.
    added(id) {
      navigator.vibrate?.(12);
      if (calm.matches) return;
      const onScreen = (e) => {
        const r = e.getBoundingClientRect();
        return r.width && r.bottom > 0 && r.top < innerHeight;
      };
      const dialog = document.querySelector("dialog[open]");
      const source = [
        ...(dialog
          ? dialog.querySelectorAll(".frame img")
          : [...document.querySelectorAll(`[data-add="${CSS.escape(id)}"]`)].flatMap((b) => [
              ...b.closest("article").querySelectorAll(".thumb"),
              ...b.querySelectorAll("span"),
            ])),
      ].find(onScreen);
      const dock = document.querySelector("#dock");
      const target = dock.hidden ? document.querySelector("#count") : dock;
      document.querySelector("#count").animate(
        [{ scale: 1 }, { scale: 1.55 }, { scale: 1 }],
        { duration: 320, delay: 300, easing: "ease-out" },
      );
      if (!source) return;
      const from = source.getBoundingClientRect(),
        to = target.getBoundingClientRect(),
        size = Math.min(from.width, from.height, 84);
      const flying = document.createElement(source.src ? "img" : "span");
      if (source.src) flying.src = source.src;
      flying.className = "flying";
      flying.alt = "";
      flying.style.cssText = `left:${from.left + from.width / 2 - size / 2}px;top:${from.top + from.height / 2 - size / 2}px;width:${size}px;height:${size}px`;
      document.body.append(flying);
      const x = to.left + to.width / 2 - from.left - from.width / 2,
        y = to.top + to.height / 2 - from.top - from.height / 2;
      flying.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: `translate(${x * 0.35}px, ${y * 0.35 - 70}px) scale(.85) rotate(-8deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${x}px, ${y}px) scale(.18) rotate(14deg)`, opacity: 0.3 },
        ],
        { duration: 480, easing: "cubic-bezier(.4, 0, .5, 1)" },
      ).onfinish = () => flying.remove();
      setTimeout(() => flying.remove(), 700);
    },
  };
})();
