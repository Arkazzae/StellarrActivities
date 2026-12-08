import assert from "node:assert/strict";
import { test } from "node:test";
import { fromPlain, plain } from "../src/model/runs.js";
import { Scope } from "../src/store/scope.js";
import { createServer, until } from "./fake-storage.mjs";

const scopeOf = async (server, author, events = []) => {
  const scope = new Scope("channel", server.client(author), { watch: true, delay: 5, onChange: (what, detail) => events.push([what, detail.kind]) });
  await scope.start();
  return scope;
};
const texts = (record) => record.local.blocks.map((block) => plain(block.text ?? []));
const setText = (record, index, text) =>
  record.edit((body) => ({ ...body, blocks: body.blocks.map((block, at) => (at === index ? { ...block, text: fromPlain(text) } : block)) }));
const addBlock = (record, id, text) =>
  record.edit((body) => ({ ...body, blocks: [...body.blocks, { id, type: "p", text: fromPlain(text) }] }));

test("a page one person makes shows up for another through notices", async () => {
  const server = createServer();
  const alice = await scopeOf(server, "alice");
  const bob = await scopeOf(server, "bob");
  const id = await alice.create({ title: "Plan" });
  await until(() => bob.meta(id)?.title === "Plan");
  alice.editMeta(id, (meta) => ({ ...meta, title: "Plan B" }));
  await alice.flush();
  await until(() => bob.meta(id)?.title === "Plan B");
  assert.equal(bob.pages().length, 1);
});

test("two people typing in one page at once both keep their words", async () => {
  const server = createServer({ latency: 3 });
  const alice = await scopeOf(server, "alice");
  const bob = await scopeOf(server, "bob");
  const id = await alice.create({ blocks: [{ id: "a", type: "p", text: fromPlain("hello world") }] });
  const mine = await alice.open(id);
  await until(() => bob.meta(id));
  const theirs = await bob.open(id);
  assert.deepEqual(texts(theirs), ["hello world"]);

  setText(mine, 0, "hello brave world");
  setText(theirs, 0, "hello world!");
  addBlock(theirs, "b", "from bob");
  await Promise.all([mine.flush(), theirs.flush()]);
  await until(() => texts(mine).join("|") === texts(theirs).join("|") && !mine.dirty && !theirs.dirty);
  assert.deepEqual(texts(mine), ["hello brave world!", "from bob"]);
  assert.equal(server.rows.get("b:" + id).revision, Math.max(mine.revision, theirs.revision));
});

test("edits made while a save is on its way are kept and saved after it", async () => {
  const server = createServer({ latency: 10 });
  const alice = await scopeOf(server, "alice");
  const id = await alice.create({ blocks: [{ id: "a", type: "p", text: fromPlain("one") }] });
  const page = await alice.open(id);
  setText(page, 0, "one two");
  const saving = page.flush();
  await new Promise((resolve) => setTimeout(resolve, 3));
  setText(page, 0, "one two three");
  await saving;
  assert.ok(page.dirty);
  await page.flush();
  assert.deepEqual(server.rows.get("b:" + id).value.blocks.map((block) => plain(block.text)), ["one two three"]);
  assert.ok(!page.dirty);
});

test("a page deleted elsewhere tells the one who has it open", async () => {
  const server = createServer();
  const events = [];
  const alice = await scopeOf(server, "alice");
  const bob = await scopeOf(server, "bob", events);
  const id = await alice.create({ title: "Gone soon" });
  await until(() => bob.meta(id));
  await bob.open(id);
  await alice.destroy(id);
  await until(() => events.some(([what, kind]) => what === "body" && kind === "deleted"));
  await until(() => bob.meta(id) === null);
  assert.equal(server.rows.size, 0);
});

test("trash hides a page and its children; restore brings them back", async () => {
  const server = createServer();
  const alice = await scopeOf(server, "alice");
  const parent = await alice.create({ title: "Parent" });
  const child = await alice.create({ title: "Child", parent });
  assert.deepEqual(alice.children(parent).map((page) => page.id), [child]);
  alice.trash(parent);
  assert.deepEqual(alice.children(null), []);
  assert.ok(alice.inTrash(child));
  alice.restore(parent);
  assert.deepEqual(alice.children(null).map((page) => page.id), [parent]);
  assert.equal(alice.move(parent, child), false, "a page cannot go under its own child");
  const second = await alice.create({ title: "Second" });
  assert.ok(alice.move(second, null, parent));
  assert.deepEqual(alice.children(null).map((page) => page.meta.title), ["Second", "Parent"]);
});

test("a save the server refuses as too large reports an error and keeps the edits", async () => {
  const server = createServer({ valueLimit: 200 });
  const events = [];
  const alice = await scopeOf(server, "alice", events);
  const id = await alice.create({});
  const page = await alice.open(id);
  setText(page, 0, "x".repeat(400));
  await page.flush();
  assert.equal(page.error, "tooLarge");
  assert.ok(page.dirty);
  assert.ok(events.some(([what, kind]) => what === "body" && kind === "error"));
});

test("a missed notice reads every meta again", async () => {
  const server = createServer();
  const alice = await scopeOf(server, "alice");
  const id = await alice.create({ title: "Old" });
  // Change it behind the scope's back.
  const row = server.rows.get("m:" + id);
  server.rows.set("m:" + id, { ...row, value: { ...row.value, title: "New" }, revision: row.revision + 100 });
  await alice.reload();
  assert.equal(alice.meta(id).title, "New");
});
