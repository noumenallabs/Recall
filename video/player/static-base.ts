// The player is served from its own folder, so files from public/ sit next to its page.
// staticFile() reads this base (a path starting with /); it has to be set before any module calls it.
(window as unknown as { remotion_staticBase: string }).remotion_staticBase =
  new URL(".", document.baseURI).pathname.replace(/\/$/, "");
