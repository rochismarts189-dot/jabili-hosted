// Visual effects for the customer menu. Ordering never waits for them.
const effects = (() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  // The opening plays once per visit, not on every refresh.
  try {
    if (!calm.matches && !sessionStorage.getItem("jabiliOpened")) {
      sessionStorage.setItem("jabiliOpened", "yes");
      root.classList.add("opening");
      setTimeout(() => root.classList.remove("opening"), 2100);
    }
  } catch {}

  let watcher,
    drawn = false;
  return {
    // Dishes glide in as the guest scrolls to them.
    reveal(container) {
      watcher?.disconnect();
      if (calm.matches || !("IntersectionObserver" in window)) return;
      watcher = new IntersectionObserver(
        (entries) => {
          let order = 0;
          for (const { isIntersecting, target } of entries) {
            if (!isIntersecting) continue;
            target.style.setProperty("--d", Math.min(order++, 6) * 55 + "ms");
            target.classList.remove("wait");
            watcher.unobserve(target);
          }
        },
        { rootMargin: "0px 0px -4% 0px" },
      );
      for (const item of container.querySelectorAll(
        "article, section > h2, h3, .plate",
      )) {
        // Later refreshes must not make dishes blink while a guest is reading them.
        const r = item.getBoundingClientRect();
        item.classList.add("glide");
        if (drawn && r.top < innerHeight && r.bottom > 0) continue;
        item.classList.add("wait");
        watcher.observe(item);
      }
      drawn = true;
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
          : document.querySelectorAll(
              `article:has([data-add="${CSS.escape(id)}"]) .thumb, [data-add="${CSS.escape(id)}"] span`,
            )),
      ].find(onScreen);
      const dock = document.querySelector("#dock");
      const target = dock.hidden ? document.querySelector("#count") : dock;
      document.querySelector("#count").animate(
        [{ scale: 1 }, { scale: 1.55 }, { scale: 1 }],
        { duration: 420, delay: 420, easing: "ease-out" },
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
        { duration: 620, easing: "cubic-bezier(.4, 0, .5, 1)" },
      ).onfinish = () => flying.remove();
      setTimeout(() => flying.remove(), 900);
    },
  };
})();
