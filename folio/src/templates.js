import { t } from "./i18n.js";
import { newBlock } from "./model/blocks.js";
import { fromPlain } from "./model/runs.js";

const p = (type, text = "", fields = {}) => newBlock(type, { text: fromPlain(text), ...fields });

/** Starting points for a new page: { id, title, icon, blocks() }. */
export const templates = () => [
  {
    id: "meeting",
    title: t("Notatki ze spotkania"),
    icon: "chat:sea",
    blocks: () => [
      p("callout", t("Data, kto był i po co się spotkaliśmy."), { tone: "sky" }),
      p("h2", t("Tematy")),
      p("ul", ""),
      p("h2", t("Ustalenia")),
      p("ul", ""),
      p("h2", t("Kto co robi")),
      p("todo", "", { checked: false }),
    ],
  },
  {
    id: "plan",
    title: t("Plan projektu"),
    icon: "map:moss",
    blocks: () => [
      p("p", t("Jednym zdaniem: co robimy i po co.")),
      p("h2", t("Cel")),
      p("p", ""),
      p("h2", t("Kroki")),
      p("ol", ""),
      p("h2", t("Ryzyka i pytania")),
      p("toggle", t("Otwarte pytania"), { open: true }),
      p("ul", "", { depth: 1 }),
    ],
  },
  {
    id: "tasks",
    title: t("Lista zadań"),
    icon: "check:clay",
    blocks: () => [
      p("h3", t("Teraz")),
      p("todo", "", { checked: false }),
      p("h3", t("Później")),
      p("todo", "", { checked: false }),
      p("h3", t("Zrobione")),
    ],
  },
];
