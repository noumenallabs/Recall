// Local stand-in for the Design canvas runtime, used only by ../render.cjs. Not part of the app.
// Minimal local stand-in for the Design canvas runtime: renders one artboard statically.
window.DCLogic = class {
  constructor(props) {
    this.props = props || {};
    this.state = {};
  }
  setState() {}
};
document.addEventListener("DOMContentLoaded", () => {
  const code = document.querySelector("script[data-dc-script]").textContent;
  const Component = new Function(code + "\nreturn Component;")();
  const vals = new Component({}).renderVals() || {};
  const get = (scope, path) =>
    path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), scope);
  const fill = (s, scope) =>
    s.replace(/\{\{([\w.$]+)\}\}/g, (_, p) => {
      const v = get(scope, p);
      return v == null || typeof v === "function" ? "" : String(v);
    });
  const walk = (node, scope) => {
    if (node.nodeType === 3) {
      if (node.nodeValue.includes("{{"))
        node.nodeValue = fill(node.nodeValue, scope);
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.tagName === "SC-FOR") {
      const m = node.getAttribute("list").match(/\{\{([\w.$]+)\}\}/);
      const list = (m && get(scope, m[1])) || [];
      const as = node.getAttribute("as");
      for (const item of list)
        for (const child of [...node.childNodes]) {
          const c = child.cloneNode(true);
          node.parentNode.insertBefore(c, node);
          walk(c, { ...scope, [as]: item });
        }
      node.remove();
      return;
    }
    for (const a of [...node.attributes]) {
      if (/^on/i.test(a.name)) {
        node.removeAttribute(a.name);
        continue;
      }
      if (a.value.includes("{{"))
        node.setAttribute(a.name, fill(a.value, scope));
    }
    for (const c of [...node.childNodes]) walk(c, scope);
  };
  const root = document.querySelector("x-dc");
  const helmet = root.querySelector("helmet");
  if (helmet) {
    for (const c of [...helmet.children]) document.head.appendChild(c);
    helmet.remove();
  }
  walk(root, vals);
  document.body.dataset.rendered = "1";
});
