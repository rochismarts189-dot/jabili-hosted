// Small additions for phones that have not been updated since about 2021.
if (!Object.hasOwn) Object.hasOwn = (o, key) => Object.prototype.hasOwnProperty.call(o, key);
if (!Array.prototype.findLastIndex) {
  const add = (name, value) => Object.defineProperty(Array.prototype, name, { value, writable: true, configurable: true });
  add("findLastIndex", function (test) {
    for (let i = this.length - 1; i >= 0; i--) if (test(this[i], i, this)) return i;
    return -1;
  });
  add("findLast", function (test) {
    return this[this.findLastIndex(test)];
  });
}
if (!String.prototype.replaceAll)
  String.prototype.replaceAll = function (from, to) {
    return this.split(from).join(to);
  };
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
