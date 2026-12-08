import assert from "node:assert/strict";
import { test } from "node:test";
import { htmlToBlocks, pastedContent } from "../src/editor/paste.js";
import { plain } from "../src/model/runs.js";

/* A small DOM-like tree: enough of the node API for the paste parser. */
const text = (data) => ({ nodeType: 3, data, childNodes: [] });
const el = (tag, attrs = {}, ...children) => {
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    childNodes: children.map((child) => (typeof child === "string" ? text(child) : child)),
    getAttribute: (name) => attrs[name] ?? null,
    hasAttribute: (name) => name in attrs,
    get textContent() {
      return node.childNodes.map((child) => (child.nodeType === 3 ? child.data : child.textContent)).join("");
    },
    querySelector: (selector) => (selector.startsWith("input") ? node.childNodes.find((child) => child.tagName === "INPUT" && child.getAttribute("type") === "checkbox") ?? null : null),
  };
  return node;
};
const summary = (blocks) => blocks.map((block) => [block.type, block.depth ?? 0, plain(block.text ?? [])]);

test("pasted HTML keeps headings, lists, marks and safe links only", () => {
  const body = el("body", {},
    el("h1", {}, "Title"),
    el("p", {}, "Some ", el("b", {}, "bold"), " and ", el("a", { href: "https://ok.example" }, "a link"), " and ", el("a", { href: "javascript:alert(1)" }, "a trap")),
    el("ul", {}, el("li", {}, "one", el("ul", {}, el("li", {}, "nested"))), el("li", {}, "two")),
    el("script", {}, "alert(1)"),
    el("pre", {}, "let a = 1;\n  b();"),
    el("blockquote", {}, "Quoted"),
    el("hr"),
    el("span", { style: "font-weight:700" }, "styled"));
  const blocks = htmlToBlocks(body);
  assert.deepEqual(summary(blocks), [
    ["h1", 0, "Title"], ["p", 0, "Some bold and a link and a trap"], ["ul", 0, "one"], ["ul", 1, "nested"], ["ul", 0, "two"],
    ["code", 0, "let a = 1;\n  b();"], ["quote", 0, "Quoted"], ["hr", 0, ""], ["p", 0, "styled"],
  ]);
  const runs = blocks[1].text;
  assert.deepEqual(runs.find((run) => run.t === "bold"), { t: "bold", m: "b" });
  assert.deepEqual(runs.find((run) => run.t === "a link"), { t: "a link", a: "https://ok.example" });
  assert.equal(runs.find((run) => run.t.includes("trap"))?.a, undefined);
  assert.deepEqual(blocks[8].text, [{ t: "styled", m: "b" }]);
});

test("checkbox list items become to-dos", () => {
  const blocks = htmlToBlocks(el("ul", {}, el("li", {}, el("input", { type: "checkbox", checked: "" }), "done"), el("li", {}, "[ ] open")));
  assert.deepEqual(blocks.map((block) => [block.type, block.checked, plain(block.text)]), [["todo", true, "done"], ["todo", false, "open"]]);
});

test("plain text pastes as Markdown when there is no HTML", () => {
  const blocks = pastedContent({ text: "# Head\n- a\n- b" });
  assert.deepEqual(summary(blocks), [["h1", 0, "Head"], ["ul", 0, "a"], ["ul", 0, "b"]]);
  assert.deepEqual(summary(pastedContent({ text: "just words" })), [["p", 0, "just words"]]);
});
