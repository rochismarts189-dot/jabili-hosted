// Gets the menu as early as possible, before the rest of the page is ready.
(() => {
  const ask = () => fetch("/menu" + location.search).then((r) => r.json());
  // Cloudflare puts the menu at the end of the page itself. Ask separately only if it is missing.
  window.earlyMenu = document.documentElement.dataset.menu
    ? new Promise((done) =>
        document.addEventListener("DOMContentLoaded", () => {
          let sent;
          try {
            sent = JSON.parse(document.getElementById("menuData").textContent);
          } catch {}
          done(sent?.rows ? sent : ask());
        }),
      )
    : ask();
  // menu.js shows the message if this fails.
  window.earlyMenu.catch(() => {});
})();
