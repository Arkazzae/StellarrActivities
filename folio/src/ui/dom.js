/** Element factory: h("button", { class: "x", onclick }, "label"). Text children go in as text. */
export const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key === "style" && typeof value === "object") {
      for (const [name, part] of Object.entries(value)) {
        if (name.startsWith("--")) el.style.setProperty(name, String(part));
        else el.style[name] = part;
      }
    }
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(typeof child === "string" || typeof child === "number" ? document.createTextNode(String(child)) : child);
  }
  return el;
};

export const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = MAC ? "⌘" : "Ctrl";
export const modKey = (event) => (MAC ? event.metaKey : event.ctrlKey);

/**
 * Copies through a synthetic `copy` event: the activity frame has no async
 * clipboard permission, but the copy event needs none.
 */
export const copyToClipboard = (text, html = null) => {
  let done = false;
  const handler = (event) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData("text/plain", text);
    if (html) event.clipboardData.setData("text/html", html);
    event.preventDefault();
    event.stopImmediatePropagation();
    done = true;
  };
  window.addEventListener("copy", handler, true);
  try {
    document.execCommand("copy");
  } catch {
    done = false;
  } finally {
    window.removeEventListener("copy", handler, true);
  }
  return done;
};

/** Saves a Blob as a download (the frame allows downloads). */
export const download = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = h("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export const formatBytes = (bytes) => {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0) + " KB";
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
};

/** A colour of the palette for a person, the same everywhere. */
export const personHue = (id) => {
  let hash = 0;
  for (const char of String(id)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PEOPLE[hash % PEOPLE.length];
};
const PEOPLE = ["#c2410c", "#0f766e", "#7c3aed", "#be123c", "#1d4ed8", "#a16207", "#15803d", "#9d174d"];

export const initials = (name) => {
  const parts = String(name ?? "?").trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
};

/** An avatar: the picture when there is one, else initials on the person's colour. */
export const avatar = (person, size = 22) => {
  const el = h("span", { class: "avatar", title: person.name, style: { "--size": size + "px", "--hue": personHue(person.id) } });
  if (person.avatar && /^(https?:|data:image\/|blob:)/.test(person.avatar)) {
    const img = h("img", { alt: "", src: person.avatar, draggable: "false" });
    img.addEventListener("error", () => img.replaceWith(document.createTextNode(initials(person.name))));
    el.append(img);
  } else el.append(initials(person.name));
  return el;
};
