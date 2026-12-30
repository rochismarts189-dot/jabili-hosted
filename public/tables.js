const printStyle = document.createElement("style");
document.head.append(printStyle);
const message = document.querySelector("#address");
const main = document.querySelector("main");
const commands = document.querySelector("#commands");
const count = document.querySelector("#count");
const countNote = document.querySelector("#countNote");
let links = [];
// Browsers each word a lost connection differently.
const plain = (error) =>
  error instanceof TypeError ? "No internet connection. Check the Wi-Fi and try again." : error.message;
const pad = (n) => String(n).padStart(2, "0");
async function draw() {
  commands.hidden = true;
  document.querySelector("#tables").value = links.length;
  main.replaceChildren(
    ...links.map((url, i) => {
      const article = document.createElement("article");
      article.innerHTML = `<img class="logo" src="/logo-dark.svg" alt=""><h2>JABILI</h2><small>Restaurant · Srikakulam</small><strong>Table ${pad(i + 1)}</strong><img class="qr" alt="Menu for table ${i + 1}" src="/qr.svg?table=${i + 1}"><b>Scan to order</b><span lang="te">మెనూ కోసం స్కాన్ చేయండి.</span><a target="_blank" rel="noopener"></a>`;
      const a = article.querySelector("a");
      a.href = url;
      a.textContent = url;
      return article;
    }),
  );
  await Promise.all([...main.querySelectorAll("img")].map((i) => i.decode()));
  commands.hidden = false;
}
async function start() {
  const r = await fetch("/links");
  if (r.status >= 500) throw Error();
  if (!r.ok) {
    message.innerHTML =
      '<a href="/admin">Sign in as manager</a> and return to Table codes.';
    return;
  }
  const data = await r.json();
  links = data.links;
  message.textContent =
    (data.lan
      ? "Wi-Fi · Reserve this IP before printing. "
      : data.origin.startsWith("https")
        ? "HTTPS · Test a scan before printing. "
        : "Computer only · Restart with Start-Jabili-WiFi.cmd for phone access. ") +
    data.origin +
    (data.live ? "" : " · Trial menu");
  count.hidden = false;
  await draw();
}
count.onsubmit = async (e) => {
  e.preventDefault();
  const wanted = Number(document.querySelector("#tables").value);
  if (
    wanted < links.length &&
    !confirm(
      `Reduce to ${wanted} tables? Printed codes above table ${wanted} will stop working until you add those tables back.`,
    )
  )
    return;
  const button = count.querySelector("button");
  button.disabled = true;
  countNote.textContent = "Making codes…";
  try {
    const r = await fetch("/seats", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Menu": "1" },
      body: JSON.stringify({ count: wanted }),
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error);
    links = data.links;
    await draw();
    countNote.textContent = `${links.length} table codes are ready. Codes you already printed have not changed.`;
  } catch (error) {
    countNote.textContent =
      plain(error) || "Could not update the codes. Try again.";
  } finally {
    button.disabled = false;
  }
};
async function loadZip() {
  if (window.JSZip) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/zip.js";
    script.onload = resolve;
    script.onerror = () =>
      reject(Error("Could not prepare download. Retry."));
    document.head.append(script);
  });
}
async function png(svg) {
  const url = URL.createObjectURL(svg);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 900;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 900, 900);
    ctx.drawImage(image, 0, 0, 900, 900);
    return await new Promise((ok) => canvas.toBlob(ok, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
// Packs are built here, one code at a time, so many tables never overload the server.
document.querySelectorAll("[data-pack]").forEach((button) => {
  const type = button.dataset.pack,
    title = button.textContent;
  button.onclick = async () => {
    button.disabled = true;
    try {
      await loadZip();
      const zip = new window.JSZip();
      for (let i = 1; i <= links.length; i++) {
        button.textContent = `Preparing ${i} of ${links.length}…`;
        const response = await fetch("/qr.svg?table=" + i);
        if (!response.ok) throw Error("Sign in as manager and retry.");
        const svg = await response.blob();
        const file = type === "png" ? await png(svg) : svg;
        zip.file(`Jabili-Table-${pad(i)}.${type}`, await file.arrayBuffer());
      }
      zip.file(
        "Addresses.txt",
        links.map((link, i) => `Table ${i + 1}  ${link}`).join("\r\n"),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await zip.generateAsync({ type: "blob" }));
      a.download = `Jabili-Table-${type.toUpperCase()}s.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (error) {
      countNote.textContent = plain(error);
    } finally {
      button.disabled = false;
      button.textContent = title;
    }
  };
});
document.querySelectorAll("[data-mm]").forEach((button) => {
  button.onclick = () => {
    printStyle.textContent = "@page{size:" + button.dataset.mm + ";margin:0}";
    window.print();
  };
});
start().catch(
  () =>
    (message.textContent = "Could not prepare codes. Refresh before printing."),
);
