// The phone's back button closes an open sheet instead of leaving the page.
const backCloses = (sheet) => {
  let going = false;
  const here = () => history.state?.sheet === true;
  const enter = () => {
    if (here() || going) return;
    history.scrollRestoration = "manual"; // Closing a sheet must not move the page.
    history.pushState({ sheet: true }, "");
  };
  const leave = () => {
    going = true;
    history.back();
  };
  // Refreshed while a sheet was open.
  if (here()) history.replaceState(null, "");
  history.scrollRestoration = "auto";
  new MutationObserver(() => {
    if (sheet.open) enter();
    else if (here() && !going) leave();
  }).observe(sheet, { attributes: true, attributeFilter: ["open"] });
  addEventListener("popstate", () => {
    if (going) {
      going = false;
      history.scrollRestoration = "auto";
      if (sheet.open) enter(); // Another sheet opened in the meantime.
    } else if (here()) leave(); // The forward button has no sheet to go to.
    else {
      history.scrollRestoration = "auto";
      if (sheet.open) sheet.close();
    }
  });
};
