// Registrations in the shapes the Nexus form components actually write, and
// real registrations from preprod and mainnet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CSL from "@emurgo/cardano-serialization-lib-asmjs/cardano_serialization_lib.js";
import {
  EncodingError,
  encodePayload,
  encodePayloadHex,
  encodeRegistrationFromPayloadHex,
  encodeRegistrationHex,
} from "../src/lib/registration-encoder.js";
import { decode, legacyPayloadHex, toNexusShape } from "./helpers.js";

const corpus = JSON.parse(
  readFileSync(
    new URL("./fixtures/preprod-mainnet-v1-native.json", import.meta.url)
  )
).txs;
const byHash = (prefix) => corpus.find((t) => t.hash.startsWith(prefix));

const POLICY = "11".repeat(28);
const SCRIPT = ["8200581c" + "22".repeat(28)];
const ADDR = [
  "addr_test1qp9r3mwucuhwqyj3vg7gdlyam2xurku0xj6f9qgamh5vefccd4u3lk",
  "4wm9sjz2zs7mg2vlgtf8ru4v0p0truedrwm67s40jyta",
];
const base = (extra = {}) => ({
  1: [0, POLICY, SCRIPT],
  2: [25],
  3: [0],
  4: 1,
  ...extra,
});
const project = (details) => ({ 25: { 0: 1, 1: details } });

test("CIP-86 as TokenUpdateFields writes it ({0: 1, 1: {1: addr, 2: addr}}) encodes as the old encoder did", () => {
  const data = base({ 2: [86], 6: { 86: { 0: 1, 1: { 1: ADDR, 2: ADDR } } } });
  assert.equal(encodePayloadHex(data), legacyPayloadHex(data));
});

test("CIP-86 registration 81a16019fd7b from preprod re-encodes to its on-chain bytes", () => {
  const tx = byHash("81a16019fd7b");
  const data = toNexusShape(decode(tx.payload_hex));
  assert.deepEqual(Object.keys(data[6][86][1]), ["1", "2"]);
  assert.equal(encodePayloadHex(data), tx.payload_hex);
});

test("CIP-25 image and banner stored as one string stay text, as the old encoder wrote them", () => {
  const data = base({
    6: project({
      0: "Cool",
      2: "https://static.example.org/icon.png",
      3: "https://static.example.org/banner.png",
    }),
  });
  assert.equal(encodePayloadHex(data), legacyPayloadHex(data));
  const details = decode(encodePayloadHex(data)).get(6).get(25).get(1);
  assert.equal(details.get(2), "https://static.example.org/icon.png");
});

test("CIP-25 registration 84804de30a35 from preprod re-encodes to its on-chain bytes", () => {
  const tx = byHash("84804de30a35");
  assert.equal(
    encodePayloadHex(toNexusShape(decode(tx.payload_hex))),
    tx.payload_hex
  );
});

test("cleared optional text is not written", () => {
  const data = base({
    6: project({ 0: "Cool", 1: "", 2: "", 3: "", 6: "" }),
  });
  const details = decode(encodePayloadHex(data)).get(6).get(25).get(1);
  assert.deepEqual([...details.keys()], [0]);
});

test("real v1 native-script registrations: those Nexus still writes re-encode to their on-chain bytes", () => {
  // Registrations that do not fit what Nexus writes, and why.
  const expected = {
    // No script in the scope, and CIP-86 addresses as flat byte strings.
    a1bb74289395: /Policy script must be a list of 3 items/,
    // CIP-26 details as a bare list, not {0: version, 1: [tokens]}.
    "07cdacc3c585": /Fungible token data must be an object/,
    // The nonce is a byte string on chain, a product of the old encoder.
    "031226b3440b": /Nonce must be a whole number/,
    // The script is one byte string, not a list of chunks.
    fbc1371698a0: "differs",
    // The old encoder wrote a cleared Data Oracle URI as empty text; it is now
    // left out.
    "5d17cbffa250": "differs",
  };
  let matched = 0;
  for (const tx of corpus) {
    const data = toNexusShape(decode(tx.payload_hex));
    const note = expected[tx.hash.slice(0, 12)];
    let out;
    try {
      out = encodePayloadHex(data);
    } catch (e) {
      assert.ok(e instanceof EncodingError);
      assert.match(e.message, note, tx.hash);
      continue;
    }
    if (note === "differs") {
      assert.notEqual(out, tx.payload_hex);
    } else {
      assert.equal(note, undefined, `${tx.hash} should not match`);
      assert.equal(out, tx.payload_hex, tx.hash);
      matched++;
    }
  }
  assert.equal(corpus.length, 15);
  assert.equal(matched, 10);
});

test("unsigned integers from 2^32 up are written as integers, not floats", () => {
  const hex = encodePayloadHex(base({ 4: 2 ** 40 }));
  assert.equal(decode(hex).get(4), 2n ** 40n);
  assert.ok(hex.endsWith("041b0000010000000000"));
  CSL.TransactionMetadatum.from_hex(hex);
  const max = encodePayloadHex(base({ 4: "18446744073709551615" }));
  assert.equal(decode(max).get(4), 2n ** 64n - 1n);
  CSL.TransactionMetadatum.from_hex(max);
  // Small values keep the shortest form.
  assert.ok(encodePayloadHex(base({ 4: 4294967295 })).endsWith("041affffffff"));
  assert.throws(
    () => encodePayload(base({ 4: "18446744073709551616" })),
    /Nonce/
  );
  assert.throws(() => encodePayload(base({ 4: -1 })), /Nonce/);
  assert.throws(() => encodePayload(base({ 4: 1.5 })), /Nonce/);
});

test("required fields are refused when missing, not dropped", () => {
  for (const key of [1, 2, 3, 4]) {
    const data = base();
    data[key] = null;
    assert.throws(
      () => encodePayload(data),
      (e) => e.detail === `payload.${key}`
    );
  }
  assert.throws(
    () =>
      encodePayload(
        base({
          2: [26],
          6: { 26: { 0: 1, 1: [{ 0: [POLICY, "aa"], 2: ["d"] }] } },
        })
      ),
    (e) => /Asset Display Name is required/.test(e.message)
  );
});

test("errors name the form field and keep the path as detail", () => {
  const data = base({
    2: [27],
    6: { 27: { 0: 1, 1: { 1: "x".repeat(65), 2: ADDR } } },
  });
  try {
    encodePayload(data);
    assert.fail("expected a refusal");
  } catch (e) {
    assert.equal(e.message, "Royalty Rate is longer than 64 bytes");
    assert.equal(e.detail, "payload.6.27.1.1");
  }
});

test("a full registration is accepted by Cardano's metadata parser", () => {
  const data = base({
    6: project({ 0: "Cool", 1: ["a b"], 2: "https://a.example/i.png" }),
  });
  CSL.TransactionMetadatum.from_hex(
    encodeRegistrationHex(data, [["55".repeat(32), "44".repeat(64)]])
  );
});

test("a cleared Data Oracle URI is not written", () => {
  assert.ok(!decode(encodePayloadHex(base({ 5: "" }))).has(5));
  assert.equal(
    decode(encodePayloadHex(base({ 5: "https://o.example/" }))).get(5),
    "https://o.example/"
  );
});

test("a negative integer in a field the table does not know is refused", () => {
  const data = base({ 6: project({ 0: "x", 9: -1 }) });
  assert.throws(() => encodePayload(data), /negative/);
});

test("a registration built around encoded payload bytes equals one built from the data", () => {
  const data = base({
    6: project({ 0: "Cool", 2: "https://a.example/i.png" }),
  });
  const witnesses = [["55".repeat(32), "44".repeat(64)]];
  assert.equal(
    encodeRegistrationFromPayloadHex(encodePayloadHex(data), witnesses),
    encodeRegistrationHex(data, witnesses)
  );
});
