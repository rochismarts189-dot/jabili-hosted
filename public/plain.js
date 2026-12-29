// For phones too old for the full page: a simple list of dishes and prices, so nobody is left with an empty screen.
// Written the old way on purpose, so that every browser can run it.
(function () {
  function line(box, tag, text) {
    var e = document.createElement(tag);
    e.appendChild(document.createTextNode(text));
    box.appendChild(e);
    return e;
  }
  function price(d) {
    var list = d.variants && d.variants.length ? d.variants : [d], text = [], i;
    for (i = 0; i < list.length; i++)
      text.push((list[i] === d ? "" : list[i].name + " ") + (list[i].price == null ? "ask staff" : "₹" + list[i].price));
    return text.join(" · ");
  }
  function show(data) {
    var book = document.getElementById("book"), rows = data && data.rows, last = "", i, row;
    if (!rows || !rows.length || data.preview) return;
    book.innerHTML = "";
    document.body.className += " plain";
    line(book, "p", "This phone’s browser is too old to send orders. Please tell our staff what you would like, or scan the code with another phone.").className = "empty";
    for (i = 0; i < rows.length; i++) {
      if (!rows[i].available) continue;
      if (rows[i].category !== last) line(book, "h2", (last = rows[i].category));
      row = line(book, "p", rows[i].name + (rows[i].sub ? " (" + rows[i].sub + ")" : ""));
      row.className = "plainDish";
      line(row, "b", price(rows[i]));
    }
  }
  window.plainMenu = function () {
    var sent = document.getElementById("menuData"), data;
    try {
      data = JSON.parse(sent.textContent);
    } catch (e) {}
    if (data && data.rows) return show(data);
    var ask = new XMLHttpRequest();
    ask.onload = ask.onerror = function () {
      var answer;
      try {
        answer = JSON.parse(ask.responseText);
      } catch (e) {}
      if (answer && answer.rows) return show(answer);
      var book = document.getElementById("book");
      book.innerHTML = "";
      line(book, "p", "Menu could not load. ").className = "empty";
      line(book.firstChild, "a", "Try again").href = location.href;
    };
    ask.open("GET", "/menu" + location.search);
    ask.send();
  };
  // The full page says when it has started. If its script could not even be read, this takes over.
  window.addEventListener("load", function () {
    if (!window.menuStarted) window.plainMenu();
  });
})();
