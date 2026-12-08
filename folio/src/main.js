import { setLocale, t } from "./i18n.js";
import { Presence } from "./presence.js";
import { Prefs } from "./store/prefs.js";
import { Scope } from "./store/scope.js";
import { App } from "./ui/app.js";
import { h } from "./ui/dom.js";

const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme?.mode === "dark" ? "dark" : "light";
};

const screen = (root, title, text, busy = false) => {
  root.replaceChildren(h("main", { class: "fatal", role: busy ? "status" : "alert", "aria-busy": busy ? "true" : null },
    h("span", { class: "brand-mark is-large", "aria-hidden": "true" }, h("span", {}, "F")),
    h("h1", {}, title), text ? h("p", {}, text) : null));
};

/** Connects to the Stellarr session, reads the pages and mounts Folio into `root`. */
export const boot = async (connect, root) => {
  const session = await connect({ initialState: {} });
  setLocale(session.locale?.get?.() ?? session.context.locale);
  applyTheme(session.theme?.get?.());
  session.theme?.subscribe?.(applyTheme);
  screen(root, t("Otwieram dokumenty…"), "", true);

  const capabilities = new Set(session.capabilities ?? []);
  if (!capabilities.has("storage.shared") && !capabilities.has("storage")) {
    screen(root, t("Folio nie ma gdzie zapisywać"), t("Ta wersja Stellarr nie daje aktywnościom pamięci na strony. Poproś właściciela serwera o aktualizację."));
    return null;
  }
  const watch = capabilities.has("storage.watch");
  let app = null;
  const onChange = (what, detail) => app?.changed(what, detail);
  const scopes = {};
  if (session.storage?.channel) {
    scopes.channel = new Scope("channel", session.storage.channel, {
      watch,
      onChange,
      announce: (key, revision) => session.send("changed", { s: "channel", k: key, r: revision }),
    });
  }
  if (capabilities.has("storage.mine")) scopes.mine = new Scope("mine", session.storage.mine, { watch, onChange });
  if (!Object.keys(scopes).length) {
    screen(root, t("Tu nie ma miejsca na dokumenty"), t("Prywatne strony wymagają nowszego Stellarr. Na kanale głosowym możesz pisać strony wspólne z innymi."));
    return null;
  }

  const prefs = new Prefs(session.progress);
  const started = await Promise.allSettled([prefs.load(), ...Object.values(scopes).map((scope) => scope.start())]);
  const failure = started.find((result) => result.status === "rejected")?.reason;
  if (failure) {
    const code = failure?.code;
    if (code === "permission") {
      screen(root, t("Folio czeka na zgodę"), t("Właściciel serwera musi pozwolić tej aktywności zapisywać dane (Cockpit → Aktywności)."));
      return null;
    }
    if (code === "unavailable") {
      screen(root, t("Folio nie ma gdzie zapisywać"), t("Ta wersja Stellarr nie daje aktywnościom pamięci na strony. Poproś właściciela serwera o aktualizację."));
      return null;
    }
    throw failure;
  }

  // Without notices, other people's writes come as messages and a slow poll.
  if (!watch) {
    session.on("changed", (data) => {
      const scope = scopes[data?.s];
      if (scope && typeof data.k === "string" && Number.isInteger(data.r)) void scope.heard({ key: data.k, revision: data.r, deleted: false });
    });
    setInterval(() => {
      for (const scope of Object.values(scopes)) void scope.reload().catch(() => undefined);
    }, 20_000);
  }

  const presence = scopes.channel ? new Presence(session, () => app?.presenceChanged()) : null;
  const mount = () => {
    app?.dispose();
    app = new App(root, { session, scopes, presence, prefs });
    // Handle for automated browser checks.
    window.__folio = { session, scopes, app, presence };
  };
  mount();
  session.locale?.subscribe?.((locale) => {
    const before = document.documentElement.lang;
    setLocale(locale);
    if (document.documentElement.lang !== before) mount();
  });
  const flush = () => {
    for (const scope of Object.values(scopes)) void scope.flush();
    void prefs.save();
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  return app;
};

export const fail = (root, error) => {
  console.error(error);
  screen(root, t("Nie udało się otworzyć Folio"), t("Otwórz je ponownie z kanału głosowego albo z Aktywności w Stellarr."));
};
