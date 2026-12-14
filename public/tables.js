const printStyle = document.createElement("style");
document.head.append(printStyle);
const message = document.querySelector("#address");
async function start() {
  const r = await fetch("/links");
  if (!r.ok) {
    message.innerHTML =
      '<a href="/admin">Sign in as manager</a> and return to Table codes.';
    return;
  }
  const { origin, links, lan, live } = await r.json();
  message.textContent =
    (lan
      ? "Wi-Fi · Reserve this IP before printing. "
      : origin.startsWith("https")
        ? "HTTPS · Test a scan before printing. "
        : "Computer only · Restart with Start-Jabili-WiFi.cmd for phone access. ") +
    origin +
    (live ? "" : " · Trial menu");
  const main = document.querySelector("main");
  links.forEach((url, i) => {
    const article = document.createElement("article");
    article.innerHTML = `<img class="logo" src="/moon.svg" alt=""><h2>JABILI</h2><small>Restaurant · Srikakulam</small><strong>Table ${String(i + 1).padStart(2, "0")}</strong><img class="qr" alt="Menu for table ${i + 1}" src="/qr.svg?table=${i + 1}"><b>Scan to order</b><span lang="te">మెనూ కోసం స్కాన్ చేయండి.</span><a target="_blank" rel="noopener"></a>`;
    const a = article.querySelector("a");
    a.href = url;
    a.textContent = url;
    main.append(article);
  });
  await Promise.all([...document.images].map((i) => i.decode()));
  document.querySelector("#commands").hidden = false;
  document.querySelector("#downloadPNGs").onclick = async e => {
    const button = e.currentTarget;
    button.disabled = true;
    button.textContent = "Preparing PNGs…";
    try {
      if (!window.JSZip) await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/zip.js"; script.onload = resolve; script.onerror = () => reject(Error("Could not prepare download. Retry."));
        document.head.append(script);
      });
      const zip = new window.JSZip();
      for (let i = 1; i <= links.length; i++) {
        const response = await fetch("/qr.svg?table=" + i);
        if (!response.ok) throw Error("Sign in as manager and retry.");
        const svgUrl = URL.createObjectURL(await response.blob());
        const image = new Image(); image.src = svgUrl;
        await image.decode();
        try {
          const canvas = document.createElement("canvas"); canvas.width = canvas.height = 900;
          const ctx = canvas.getContext("2d"); ctx.fillStyle = "white"; ctx.fillRect(0, 0, 900, 900); ctx.drawImage(image, 0, 0, 900, 900);
          const png = await new Promise(ok => canvas.toBlob(ok, "image/png"));
          zip.file("Jabili-Table-" + String(i).padStart(2,"0") + ".png", await png.arrayBuffer());
        } finally { URL.revokeObjectURL(svgUrl); }
      }
      zip.file("Addresses.txt", links.map((link, i) => "Table " + (i + 1) + "  " + link).join("\r\n"));
      const blob = await zip.generateAsync({type:"blob"});
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "Jabili-Table-PNGs.zip"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; button.textContent = "Download 10 PNGs"; }
  };
  document.querySelectorAll("[data-mm]").forEach(
    (b) =>
      (b.onclick = () => {
        printStyle.textContent = "@page{size:" + b.dataset.mm + ";margin:0}";
        window.print();
      }),
  );
}
start().catch(
  () =>
    (message.textContent = "Could not prepare codes. Refresh before printing."),
);
