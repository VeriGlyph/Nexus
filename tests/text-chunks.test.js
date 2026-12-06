import { test } from "node:test";
import assert from "node:assert/strict";
import nexusCommon from "../src/plugins/nexus-common.js";
import { byteLength } from "../src/lib/text-chunks.js";

let helpers;
nexusCommon.install({ mixin: (m) => (helpers = m.methods) });

const fits = (pieces) => pieces.every((p) => byteLength(p) <= 64);

test("text that already fits is wrapped as before", () => {
  const description =
    "This is my project and it has a description that runs past sixty four characters";
  assert.deepEqual(helpers.wordwrap(description, 64), [
    "This is my project and it has a description that runs past sixty",
    "four characters",
  ]);
  assert.deepEqual(helpers.hardwrap("a".repeat(100), 64), [
    "a".repeat(64),
    "a".repeat(36),
  ]);
  assert.deepEqual(
    helpers.breakURI("https://static.example.org/icon.png", 64),
    ["https://", "static.example.org/icon.png"]
  );
});

test("a multibyte description is wrapped by bytes, not characters", () => {
  const pieces = helpers.wordwrap("é".repeat(40) + " more words", 64);
  assert.ok(fits(pieces));
  assert.equal(
    pieces.join("").replace(/\s/g, ""),
    "é".repeat(40) + "morewords"
  );
});

test("a word longer than 64 bytes is broken", () => {
  const word = "https://example.org/" + "a".repeat(60);
  const pieces = helpers.wordwrap(`See ${word} for details`, 64);
  assert.ok(fits(pieces));
  assert.ok(pieces.join("").includes(word.slice(0, 64)));
});

test("URI and hard wraps keep every piece within 64 bytes and never cut a character", () => {
  const long = "https://example.org/" + "é".repeat(50) + "/end";
  for (const pieces of [
    helpers.breakURI(long, 64),
    helpers.hardwrap("é".repeat(70), 64),
  ]) {
    assert.ok(fits(pieces));
    pieces.forEach((p) => assert.ok(!p.includes("�")));
  }
  assert.equal(helpers.hardwrap("é".repeat(70), 64).join(""), "é".repeat(70));
  assert.equal(helpers.breakURI("", 64), null);
});

test("a description round-trips through wrap and join unchanged", () => {
  const samples = {
    ascii:
      "This is my project and it has a description that runs well past sixty four characters in total",
    accented:
      "Une façade élégante et très détaillée, déjà vue à Noël, naïve et brûlée à la française, ça alors",
    accentedNoSpaces: "façade".repeat(30),
    cjk: "日本語のテキストはスペースを使わないので一つの長い単語として扱われます。これは六十四バイトを超えます。",
    cjkWithSpaces:
      "日本語のテキスト は スペースを使う ので 文の途中で折り返されます。 これは六十四バイトを超える長い文です。",
    longUrl:
      "See https://example.org/" + "a".repeat(90) + " for the full details",
    urlThenWords: "https://" + "b".repeat(70) + " and then some more words",
  };
  for (const [name, text] of Object.entries(samples)) {
    const pieces = helpers.wordwrap(text, 64);
    assert.ok(fits(pieces), name);
    assert.equal(helpers.joinWrapped(pieces, 64), text, name);
    // Typing the joined text again gives the same pieces.
    assert.deepEqual(
      helpers.wordwrap(helpers.joinWrapped(pieces, 64), 64),
      pieces,
      name
    );
  }
});

test("words are never cut unless one alone is longer than 64 bytes", () => {
  const pieces = helpers.wordwrap(
    "façade ".repeat(8) + "élégante ".repeat(6) + "détaillée",
    64
  );
  assert.ok(fits(pieces));
  pieces.forEach((p) =>
    p
      .split(" ")
      .forEach((w) => assert.ok(/^(façade|élégante|détaillée)$/.test(w), w))
  );
});

test("ASCII text that fits wraps exactly as before", () => {
  let seed = 7;
  const next = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const words = ["a", "bc", "def", "ghij", "klmno", "pqrstu", "https://x.y/z"];
  for (let i = 0; i < 300; i++) {
    const text = Array.from(
      { length: 1 + next(40) },
      () => words[next(7)]
    ).join(" ");
    const old = text.match(/.{1,64}(\s|$)|\S+?(\s|$)/g).map((s) => s.trim());
    assert.deepEqual(helpers.wordwrap(text, 64), old);
  }
});
