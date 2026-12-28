// Alerts that arrive even when this page is closed. One tap turns them on for this device.
const alerts = (() => {
  const prompt = document.querySelector("#alertPrompt"),
    works = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    // iPhones and iPads allow alerts only from the Home Screen.
    apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const say = (text, tappable) => {
    prompt.textContent = text;
    prompt.disabled = !tappable;
    prompt.hidden = false;
  };
  async function connect() {
    await navigator.serviceWorker.register("/sw.js");
    const { pushManager } = await navigator.serviceWorker.ready,
      { key } = await api("/alerts?key"),
      options = {
        userVisibleOnly: true,
        applicationServerKey: Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)),
      };
    let device;
    // A new browser often needs a moment before its notification service answers.
    for (const pause of [0, 2000, 4000, 7000]) {
      await new Promise((r) => setTimeout(r, pause));
      try {
        device = await pushManager.subscribe(options);
        break;
      } catch (e) {
        if (e.name === "NotAllowedError" || pause === 7000) throw e;
        // May be left over from an earlier setup of this site.
        await (await pushManager.getSubscription())?.unsubscribe();
      }
    }
    await api("/alerts", { endpoint: device.endpoint });
  }
  // Some browsers never answer when their notification service cannot be reached.
  const inTime = (work) =>
    Promise.race([work, new Promise((_, no) => setTimeout(() => no(Error("No answer")), 60000))]);
  // Keeps trying by itself, because staff may not notice the message.
  let again;
  const failed = () => {
    say("Alerts are not on yet. Trying again soon, or tap to try now.", true);
    clearTimeout(again);
    again = setTimeout(ready, 30000);
  };
  prompt.onclick = async () => {
    clearTimeout(again);
    say("Turning on alerts… This can take a minute the first time.");
    try {
      const answer = await Notification.requestPermission();
      if (answer !== "granted") return ready();
      await inTime(connect());
      say("Alerts are on. This device rings for new orders even when this page is closed.");
      setTimeout(() => (prompt.hidden = true), 6000);
    } catch {
      failed();
    }
  };
  // Called after every sign-in, so a device that already said yes keeps ringing.
  function ready() {
    if (!works) {
      if (apple) say("To get alerts on this iPhone or iPad: tap Share, then Add to Home Screen. Open Jabili from there and sign in once more.");
      else prompt.hidden = true;
    } else if (Notification.permission === "granted") {
      inTime(connect()).then(() => (prompt.hidden = true), failed);
    } else if (Notification.permission === "denied")
      say("Alerts are blocked in this browser. Allow notifications for this site to hear orders when the page is closed.");
    else say("Turn on alerts, so new orders ring even when this page is closed", true);
  }
  return { ready };
})();
