// Hears about changes the moment they happen. The message holds no order details: the page then asks for its own.
// Without a connection the page simply checks on a timer, as every caller does anyway.
const live = (room, heard, always) => {
  let socket,
    up = false,
    answered = true,
    tries = 0,
    timer;
  const lost = () => {
    up = false;
    socket = null;
    clearTimeout(timer);
    // Never gives up: after a long internet cut the page must not stay on the timer, which costs far more checks.
    timer = setTimeout(connect, (tries < 9 ? Math.min(30000, 700 * 2 ** tries++) : 60000) * (0.7 + Math.random() * 0.6));
  };
  function connect() {
    if (socket || (document.hidden && !always)) return;
    try {
      socket = new WebSocket(location.origin.replace(/^http/, "ws") + "/live?room=" + room);
    } catch {
      return;
    }
    const mine = socket;
    mine.onopen = () => {
      up = answered = true;
      tries = 0;
      heard("all"); // Catch up on anything missed while away.
    };
    mine.onmessage = (e) => {
      answered = true;
      if (e.data !== "pong") heard(e.data);
    };
    mine.onclose = () => mine === socket && lost();
  }
  // A phone can lose its connection without being told.
  setInterval(() => {
    if (!up) return;
    if (!answered) {
      socket.close();
      return lost();
    }
    answered = false;
    socket.send("ping");
  }, 25000);
  const again = () => {
    if (document.hidden) return;
    tries = 0;
    connect();
  };
  document.addEventListener("visibilitychange", again);
  addEventListener("online", again);
  connect();
  return {
    get up() {
      return up;
    },
  };
};
