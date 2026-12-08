import assert from "node:assert/strict";
import { test } from "node:test";
import { between, newId, spread } from "../src/model/ids.js";
import {
  attrsAt, fromPlain, hasMark, insert, length, linkAt, normalize, plain, remove, safeHref, setLink, slice, toggleMark,
} from "../src/model/runs.js";
import { cleanBody, hiddenBlocks, listNumber, newBlock, subtreeEnd, turnInto } from "../src/model/blocks.js";
import { mergeBlocks, mergeBody, mergeMeta, mergeRuns, mergeText } from "../src/model/merge.js";
import { fromMarkdown, inlineShortcut, parseInline, shortcutFor, toMarkdown } from "../src/model/markdown.js";

test("ids are short, random and of the alphabet", () => {
  const ids = new Set(Array.from({ length: 500 }, () => newId()));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.match(id, /^[0-9a-z]{10}$/);
});

test("order keys always fit between their neighbours", () => {
  const keys = [between(null, null)];
  for (let round = 0; round < 400; round += 1) {
    const at = (round * 7919) % (keys.length + 1);
    const key = between(keys[at - 1] ?? null, keys[at] ?? null);
    keys.splice(at, 0, key);
  }
  for (let index = 1; index < keys.length; index += 1) assert.ok(keys[index - 1] < keys[index], keys[index - 1] + " < " + keys[index]);
  assert.ok(Math.max(...keys.map((key) => key.length)) < 40);
  const row = spread("a", "b", 5);
  assert.deepEqual([...row].sort(), row);
  assert.ok(row.every((key) => key > "a" && key < "b"));
  assert.throws(() => between("b", "a"));
});

test("runs normalise, slice and insert by UTF-16 offsets", () => {
  const runs = normalize([{ t: "Ab" }, { t: "" }, { t: "cd", m: "b" }, { t: "e", m: "b" }]);
  assert.deepEqual(runs, [{ t: "Ab" }, { t: "cde", m: "b" }]);
  assert.equal(plain(runs), "Abcde");
  assert.equal(length(fromPlain("zażółć 🙂")), 9);
  assert.deepEqual(slice(runs, 1, 3), [{ t: "b" }, { t: "c", m: "b" }]);
  assert.deepEqual(insert(runs, 5, "!"), [{ t: "Ab" }, { t: "cde!", m: "b" }]);
  assert.deepEqual(insert(runs, 0, ">"), [{ t: ">Ab" }, { t: "cde", m: "b" }]);
  assert.deepEqual(remove(runs, 1, 4), [{ t: "A" }, { t: "e", m: "b" }]);
});

test("marks toggle over a range and order themselves", () => {
  let runs = fromPlain("hello world");
  runs = toggleMark(runs, 0, 5, "i");
  runs = toggleMark(runs, 0, 11, "b");
  assert.deepEqual(runs, [{ t: "hello", m: "bi" }, { t: " world", m: "b" }]);
  assert.ok(hasMark(runs, 0, 11, "b"));
  runs = toggleMark(runs, 0, 11, "b");
  assert.deepEqual(runs, [{ t: "hello", m: "i" }, { t: " world" }]);
  assert.deepEqual(toggleMark(runs, 3, 3, "b"), runs);
});

test("typing takes the marks before the caret but does not lengthen a link", () => {
  const runs = normalize([{ t: "go ", m: "b" }, { t: "here", a: "https://a.example" }, { t: " now" }]);
  assert.deepEqual(attrsAt(runs, 2), { m: "b", a: "" });
  assert.deepEqual(attrsAt(runs, 5), { m: "", a: "https://a.example" });
  assert.deepEqual(attrsAt(runs, 7), { m: "", a: "" });
  assert.deepEqual(attrsAt(runs, 0), { m: "b", a: "" });
  assert.deepEqual(linkAt(runs, 4), { href: "https://a.example", start: 3, end: 7 });
  const marked = toggleMark(runs, 4, 5, "b");
  assert.deepEqual(linkAt(marked, 6), { href: "https://a.example", start: 3, end: 7 });
  assert.deepEqual(setLink(runs, 3, 7, null), [{ t: "go ", m: "b" }, { t: "here now" }]);
});

test("only web, mail and phone links are kept", () => {
  assert.equal(safeHref("https://example.com/a?b=1"), "https://example.com/a?b=1");
  assert.equal(safeHref("example.com/docs"), "https://example.com/docs");
  assert.equal(safeHref("mailto:a@b.pl"), "mailto:a@b.pl");
  assert.equal(safeHref("javascript:alert(1)"), null);
  assert.equal(safeHref("JaVaScRiPt:alert(1)"), null);
  assert.equal(safeHref("data:text/html,x"), null);
  assert.equal(safeHref("https://a b"), null);
  assert.equal(safeHref(""), null);
});

test("text merges keep both people's typing", () => {
  assert.equal(mergeText("hello world", "hello brave world", "hello world!"), "hello brave world!");
  assert.equal(mergeText("abc", "Xabc", "abcY"), "XabcY");
  assert.equal(mergeText("abc", "abXc", "abYc"), "abYXc");
  assert.equal(mergeText("same", "same", "changed"), "changed");
  assert.equal(mergeText("same", "changed", "same"), "changed");
  // Both rewrote one word: the later writer's word wins.
  assert.equal(mergeText("one two three", "one 2 three", "one dwa three"), "one 2 three");
  assert.equal(mergeText("a 🙂 b", "a 🙂🙂 b", "a 🙂 b c"), "a 🙂🙂 b c");
  assert.equal(mergeText("abcdef", "aef", "abcdXef"), "aXef");
});

test("rich text merges keep marks from each side", () => {
  const base = fromPlain("hello world");
  const local = toggleMark(base, 0, 5, "b");
  const remote = insert(base, 11, "!", { m: "", a: "" });
  assert.deepEqual(mergeRuns(base, local, remote), [{ t: "hello", m: "b" }, { t: " world!" }]);
});

const block = (id, text, fields = {}) => ({ id, type: "p", text: fromPlain(text), ...fields });
const texts = (blocks) => blocks.map((item) => item.id + ":" + plain(item.text ?? []));

test("block merges apply local inserts, edits and deletes onto the remote list", () => {
  const base = [block("a", "A"), block("b", "B"), block("c", "C")];
  const local = [block("a", "A1"), block("n", "new"), block("c", "C")];
  const remote = [block("a", "A"), block("b", "B"), block("x", "remote"), block("c", "C2")];
  assert.deepEqual(texts(mergeBlocks(base, local, remote)), ["a:A1", "n:new", "x:remote", "c:C2"]);
});

test("a block one side edits and the other deletes survives with the edit", () => {
  const base = [block("a", "A"), block("b", "B")];
  assert.deepEqual(texts(mergeBlocks(base, [block("a", "A"), block("b", "B!")], [block("a", "A")])), ["a:A", "b:B!"]);
  assert.deepEqual(texts(mergeBlocks(base, [block("a", "A")], [block("a", "A"), block("b", "B?")])), ["a:A", "b:B?"]);
  assert.deepEqual(texts(mergeBlocks(base, [block("a", "A")], [block("a", "A2"), block("b", "B")])), ["a:A2"]);
});

test("a moved block lands after its new neighbour and keeps the other side's inserts", () => {
  const base = [block("a", "A"), block("b", "B"), block("c", "C"), block("d", "D")];
  const local = [block("a", "A"), block("c", "C"), block("b", "B"), block("d", "D")];
  const remote = [block("a", "A"), block("b", "B"), block("x", "X"), block("c", "C"), block("d", "D")];
  const merged = mergeBlocks(base, local, remote).map((item) => item.id);
  assert.equal(merged.indexOf("x") >= 0, true);
  assert.ok(merged.indexOf("c") < merged.indexOf("b"), merged.join(""));
  assert.deepEqual(new Set(merged), new Set(["a", "b", "c", "d", "x"]));
});

test("two people typing in one block and adding blocks converge", () => {
  const base = { v: 1, blocks: [block("a", "The plan"), block("b", "Step")] };
  const mine = { v: 1, blocks: [block("a", "The big plan"), block("b", "Step"), block("m", "mine")] };
  const theirs = { v: 1, blocks: [block("a", "The plan!"), block("t", "theirs"), block("b", "Step one")] };
  const merged = mergeBody(base, mine, theirs);
  assert.deepEqual(texts(merged.blocks), ["a:The big plan!", "t:theirs", "b:Step one", "m:mine"]);
  // The other client then merges nothing of its own onto it and gets the same.
  assert.deepEqual(mergeBody(theirs, theirs, merged), merged);
});

test("meta merges the title as text and other fields field by field", () => {
  const base = { title: "Notes", icon: "", parent: null, order: "i" };
  const local = { ...base, title: "Notes 2026" };
  const remote = { ...base, title: "Team notes", icon: "leaf" };
  assert.deepEqual(mergeMeta(base, local, remote), { title: "Team notes 2026", icon: "leaf", parent: null, order: "i" });
  assert.deepEqual(mergeMeta(base, { ...base, trashed: 5 }, remote).trashed, 5);
});

test("bodies read from storage drop what they cannot show", () => {
  const body = cleanBody({ blocks: [{ id: "a", type: "p", text: [{ t: "x" }] }, { id: "a", type: "p" }, { id: "b", type: "evil" }, null, { id: "c", type: "ul", depth: 99 }] });
  assert.deepEqual(body.blocks.map((item) => [item.id, item.depth ?? 0]), [["a", 0], ["c", 6]]);
  assert.equal(cleanBody(null).blocks.length, 1);
  assert.deepEqual(turnInto(block("a", "hi", { depth: 2 }), "todo"), { id: "a", type: "todo", text: [{ t: "hi" }], depth: 2, checked: false });
});

test("numbered items count within their level and toggles hide their content", () => {
  const blocks = [
    { id: "1", type: "ol" }, { id: "2", type: "ol" }, { id: "2a", type: "ol", depth: 1 }, { id: "3", type: "ol" },
    { id: "p", type: "p" }, { id: "4", type: "ol" },
  ];
  assert.deepEqual(blocks.map((item, index) => (item.type === "ol" ? listNumber(blocks, index) : 0)), [1, 2, 1, 3, 0, 1]);
  const toggles = [
    { id: "t", type: "toggle" }, { id: "in", type: "p", depth: 1 }, { id: "deep", type: "p", depth: 2 },
    { id: "out", type: "p" }, { id: "o", type: "toggle", open: true }, { id: "shown", type: "p", depth: 1 },
  ];
  assert.deepEqual([...hiddenBlocks(toggles)], [1, 2]);
  assert.equal(subtreeEnd(toggles, 0), 3);
  assert.equal(subtreeEnd(toggles, 3), 4);
});

test("inline Markdown parses marks, links and escapes", () => {
  assert.deepEqual(parseInline("a **bold _both_** `x*y` [link](https://e.example) ~~gone~~ \\*lit\\*"), [
    { t: "a " }, { t: "bold ", m: "b" }, { t: "both", m: "bi" }, { t: " " }, { t: "x*y", m: "c" }, { t: " " },
    { t: "link", a: "https://e.example" }, { t: " " }, { t: "gone", m: "s" }, { t: " *lit*" },
  ]);
  assert.deepEqual(parseInline("[bad](javascript:alert(1))"), [{ t: "[bad](javascript:alert(1))" }]);
  assert.deepEqual(parseInline("see https://e.example/a."), [{ t: "see " }, { t: "https://e.example/a", a: "https://e.example/a" }, { t: "." }]);
  assert.deepEqual(parseInline("snake_case_name"), [{ t: "snake_case_name" }]);
});

test("Markdown makes blocks and a page goes back to Markdown", () => {
  const source = [
    "# Title", "", "Some *text*", "on two lines", "", "- one", "  - nested", "1. first", "2. second",
    "- [ ] todo", "- [x] done", "> quote", "---", "```js", "let a = 1;", "```",
  ].join("\n");
  const blocks = fromMarkdown(source);
  assert.deepEqual(blocks.map((item) => [item.type, item.depth ?? 0, plain(item.text ?? [])]), [
    ["h1", 0, "Title"], ["p", 0, "Some text\non two lines"], ["ul", 0, "one"], ["ul", 1, "nested"], ["ol", 0, "first"],
    ["ol", 0, "second"], ["todo", 0, "todo"], ["todo", 0, "done"], ["quote", 0, "quote"], ["hr", 0, ""], ["code", 0, "let a = 1;"],
  ]);
  assert.equal(blocks[7].checked, true);
  assert.equal(blocks[10].lang, "js");
  const markdown = toMarkdown({ title: "Page", blocks });
  assert.match(markdown, /^# Page\n\n## Title\n\nSome _text_ {2}\non two lines\n\n- one\n {2}- nested\n1\. first\n2\. second\n- \[ \] todo\n- \[x\] done\n\n> quote\n\n---\n\n```js\nlet a = 1;\n```\n$/);
});

test("typed prefixes turn a block into another type", () => {
  assert.deepEqual(shortcutFor("# "), { type: "h1", fields: {} });
  assert.deepEqual(shortcutFor("[x] "), { type: "todo", fields: { checked: true } });
  assert.equal(shortcutFor("#"), null);
  assert.equal(newBlock("hr").text, undefined);
});

test("closing marks typed around a word turn into formatting", () => {
  assert.deepEqual(inlineShortcut("a **bold**"), { start: 2, end: 10, inner: "bold", mark: "b", size: 2 });
  assert.deepEqual(inlineShortcut("x *it*"), { start: 2, end: 6, inner: "it", mark: "i", size: 1 });
  assert.equal(inlineShortcut("a **bold*"), null);
  assert.deepEqual(inlineShortcut("`code`"), { start: 0, end: 6, inner: "code", mark: "c", size: 1 });
  assert.deepEqual(inlineShortcut("~~gone~~"), { start: 0, end: 8, inner: "gone", mark: "s", size: 2 });
  assert.equal(inlineShortcut("snake_case_"), null);
  assert.equal(inlineShortcut("2 * 3 *"), null);
});
