// Small DOM helpers. All text goes in as text, never as markup, so an agent's words can't become page code.

/** Makes an element: h("p", {class: "hint"}, "text", child). Keys starting with "on" add listeners. */
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "style") for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else if (key === "checked" || key === "value" || key === "selected") node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const $ = (id) => document.getElementById(id);

/** Reads a short message out for screen readers. */
export function announce(text) {
  const box = $("announce");
  box.textContent = "";
  setTimeout(() => { box.textContent = text; }, 60);
}

let nextId = 0;
export const newId = (stem) => `${stem}-${(nextId += 1)}`;

/** Offers data as a JSON file, or text as it is. Nothing is sent anywhere. */
export function saveFile(name, data) {
  const text = typeof data === "string";
  const url = URL.createObjectURL(new Blob([text ? data : JSON.stringify(data, null, 2)], { type: text ? "text/csv" : "application/json" }));
  const link = h("a", { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let line = Promise.resolve();

/**
 * Shows one question at a time and resolves to the chosen value. Escape always means the refusal.
 * Focus starts on the heading, so a stray Enter can't agree to anything.
 * With `needs`, a function that builds a check, every other answer stays shut until the check is done.
 */
export function askInDialog({ heading, body, refuse, options, needs = null }) {
  const run = () => new Promise((resolve) => {
    const dialog = $("question");
    const back = document.activeElement;
    let answer = refuse.value;
    let ready = !needs;
    const others = options.map((o) => h("button", { class: `button ${o.look ?? "main"}`, type: "button", "aria-disabled": ready ? null : "true", onclick: () => (ready ? choose(o.value)() : announce("Tick every line first.")) }, o.label));
    const check = needs?.((done) => {
      ready = done;
      for (const button of others) button.setAttribute("aria-disabled", String(!done));
    });
    const choose = (value) => () => {
      answer = value;
      dialog.close();
    };
    dialog.replaceChildren(
      h("h2", { id: "question-title", tabindex: "-1" }, heading), ...body.filter(Boolean), ...(check ? [check] : []),
      h("p", { class: "row" }, h("button", { class: "button", type: "button", onclick: choose(refuse.value) }, refuse.label),
        ...others),
    );
    dialog.addEventListener("close", () => {
      if (back?.isConnected) back.focus();
      resolve(answer);
    }, { once: true });
    dialog.showModal();
    $("question-title").focus();
  });
  line = line.then(run, run);
  return line;
}
