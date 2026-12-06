// Run with: npm test (Node's built-in test runner, no transpiler needed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Decoder } from "cbor-x";
import * as CSL from "@emurgo/cardano-serialization-lib-asmjs/cardano_serialization_lib.js";
import {
  bytesToHex,
  encodePayload,
  encodePayloadHex,
  encodeRegistrationHex,
} from "../src/lib/registration-encoder.js";
import { legacyPayloadHex, legacyRegistrationHex } from "./helpers.js";

const decoder = new Decoder({ mapsAsObjects: false });
const decode = (hex) => decoder.decode(Buffer.from(hex, "hex"));
const isBytes = (v) => v instanceof Uint8Array;

const POLICY = "11".repeat(28);
const SCRIPT = ["22".repeat(64), "33".repeat(20)];
const SIG = "44".repeat(64);
const KEY = "55".repeat(32);

// A full registration using every field Nexus writes. No text value looks like
// hex, so the old encoder handled it correctly.
function fullData(overrides = {}) {
  return {
    1: [0, POLICY, SCRIPT],
    2: [25, 26, 27, 68, 86],
    3: [0],
    4: 12345,
    5: "https://oracle.example.org/",
    6: {
      25: {
        0: 1,
        1: {
          0: "Cool Project",
          1: ["This is my project", "with more words to follow"],
          2: ["https://", "static.example.org/icon.png"],
          3: ["https://", "static.example.org/banner.png"],
          4: 0,
          5: [["twitter", ["https://", "twitter.com/example"]]],
          6: "Some Artist",
        },
      },
      68: {
        0: 1,
        1: { 0: "Other Project", 4: 1 },
      },
      26: {
        0: 1,
        1: [
          {
            0: [POLICY, "7370616365636f696e73"],
            1: "spacecoins",
            2: ["The community token", "-", ""],
            3: "SPACE",
            4: 6,
            5: ["https://", "spacecoins.example.org"],
            6: [
              "ipfs://",
              "bafkreibva6x6dwxqksmnozg44vpixja6jlhm2w7ueydkyk4lpxbowdbqly",
            ],
            7: [POLICY, "aabb"],
          },
        ],
      },
      27: {
        0: 1,
        1: {
          1: "0.05",
          2: [
            "addr_test1qqp7uedmne8vjzue66hknx87jspg56qhkm4gp6ahyw7kaahevmtcux",
            "lpy25nqhaljc70094vfu8q4knqyv6668cvwhsq64gt89",
          ],
        },
      },
      86: {
        0: 1,
        // TokenUpdateFields is bound to details[1] and writes both
        // addresses inside it.
        1: {
          1: [
            "addr_test1qqp7uedmne8vjzue66hknx87jspg56qhkm4gp6ahyw7kaahevmtcux",
          ],
          2: [
            "addr_test1qqp7uedmne8vjzue66hknx87jspg56qhkm4gp6ahyw7kaahevmtcux",
          ],
        },
      },
    },
    ...overrides,
  };
}

test("output is plain CBOR: no tag 259 on maps, no tag 64 on bytes", () => {
  const hex = encodePayloadHex({ 1: [0, POLICY, SCRIPT], 2: [], 3: [0], 4: 7 });
  // a4 map of 4; key 1 -> 3 element array; policy id is a 28 byte string (0x581c)
  assert.ok(hex.startsWith("a401830058" + "1c" + POLICY));
  assert.ok(!hex.includes("d90103") && !hex.includes("d840"));
});

test("a hex-looking ticker stays text", () => {
  const data = fullData();
  data[6][26][1][0][3] = "BEEF";
  data[6][25][1][0] = "CAFE";
  const decoded = decode(encodePayloadHex(data));
  const token = decoded.get(6).get(26).get(1)[0];
  assert.equal(token.get(3), "BEEF");
  assert.equal(decoded.get(6).get(25).get(1).get(0), "CAFE");
  assert.ok(!isBytes(token.get(3)));
});

test("digit-only and short hex-looking text stays text, even where the old encoder broke it", () => {
  const data = fullData();
  data[6][27][1][1] = "1"; // old encoder wrote an empty byte string
  data[6][26][1][0][1] = "100";
  data[6][26][1][0][2] = ["a", "dead", "beef"];
  const decoded = decode(encodePayloadHex(data));
  const details = decoded.get(6);
  assert.equal(details.get(27).get(1).get(1), "1");
  const token = details.get(26).get(1)[0];
  assert.equal(token.get(1), "100");
  assert.deepEqual(token.get(2), ["a", "dead", "beef"]);
});

test("policy id, script chunk and signature containing d90103 survive unchanged", () => {
  const policy = "d90103" + "ab".repeat(25);
  const chunk = "01" + "d90103" + "cd".repeat(40);
  const sig = "ee".repeat(10) + "d90103" + "ff".repeat(51);
  const key = "d90103" + "99".repeat(29);
  const data = { 1: [0, policy, [chunk]], 2: [25], 3: [0], 4: 1 };
  const payloadHex = encodePayloadHex(data);
  const decoded = decode(payloadHex);
  assert.equal(bytesToHex(decoded.get(1)[1]), policy);
  assert.equal(bytesToHex(decoded.get(1)[2][0]), chunk);

  const full = decode(encodeRegistrationHex(data, [[key, sig]]));
  assert.equal(bytesToHex(full.get(2)[0][0]), key);
  assert.equal(bytesToHex(full.get(2)[0][1]), sig);
  assert.equal(bytesToHex(full.get(1).get(1)[1]), policy);
});

test("every byte field encodes as bytes and every text field as text", () => {
  const witnesses = [[KEY, SIG]];
  const decoded = decode(encodeRegistrationHex(fullData(), witnesses));
  const p = decoded.get(1);
  const bytesPaths = [
    p.get(1)[1],
    ...p.get(1)[2],
    p.get(6).get(26).get(1)[0].get(0)[0],
    p.get(6).get(26).get(1)[0].get(0)[1],
    p.get(6).get(26).get(1)[0].get(7)[0],
    p.get(6).get(26).get(1)[0].get(7)[1],
    decoded.get(2)[0][0],
    decoded.get(2)[0][1],
  ];
  bytesPaths.forEach((v) => assert.ok(isBytes(v), "expected bytes"));

  const c25 = p.get(6).get(25).get(1);
  const token = p.get(6).get(26).get(1)[0];
  const c27 = p.get(6).get(27).get(1);
  const c86 = p.get(6).get(86);
  const textPaths = [
    p.get(5),
    c25.get(0),
    ...c25.get(1),
    ...c25.get(2),
    ...c25.get(3),
    c25.get(5)[0][0],
    ...c25.get(5)[0][1],
    c25.get(6),
    token.get(1),
    ...token.get(2),
    token.get(3),
    ...token.get(5),
    ...token.get(6),
    c27.get(1),
    ...c27.get(2),
    ...c86.get(1).get(1),
    ...c86.get(1).get(2),
  ];
  textPaths.forEach((v) => assert.equal(typeof v, "string"));

  const uints = [
    decoded.get(0),
    p.get(1)[0],
    ...p.get(2),
    p.get(3)[0],
    p.get(4),
    c25.get(4),
    token.get(4),
    p.get(6).get(25).get(0),
    p.get(6).get(26).get(0),
    p.get(6).get(27).get(0),
    p.get(6).get(68).get(0),
    p.get(6).get(86).get(0),
  ];
  uints.forEach((v) => assert.ok(Number.isInteger(v) && v >= 0));
  assert.equal(decoded.get(0), 1);
});

test("an empty asset name is an empty byte string, not empty text", () => {
  const data = fullData();
  data[6][26][1][0][0] = [POLICY, ""];
  const token = decode(encodePayloadHex(data)).get(6).get(26).get(1)[0];
  assert.ok(isBytes(token.get(0)[1]));
  assert.equal(token.get(0)[1].length, 0);
});

test("a CIP-68 label prefix in an asset name is kept as the first four bytes", () => {
  const data = fullData();
  const name = "000de140" + Buffer.from("GiveYouUp").toString("hex");
  data[6][26][1][0][0] = [POLICY, name];
  const token = decode(encodePayloadHex(data)).get(6).get(26).get(1)[0];
  assert.equal(bytesToHex(token.get(0)[1]), name);
});

test("a blank beacon token is not written, a filled one is", () => {
  const blank = fullData();
  blank[6][26][1][0][7] = ["", ""];
  assert.ok(!decode(encodePayloadHex(blank)).get(6).get(26).get(1)[0].has(7));
  const filled = decode(encodePayloadHex(fullData())).get(6).get(26).get(1)[0];
  assert.ok(filled.has(7));
});

test("invalid values are refused instead of guessed", () => {
  const badPolicy = fullData({ 1: [0, "1122", SCRIPT] });
  assert.throws(
    () => encodePayload(badPolicy),
    /Policy ID must be 28 bytes long, not 2/
  );
  const odd = fullData();
  odd[6][26][1][0][0] = [POLICY, "abc"];
  assert.throws(
    () => encodePayload(odd),
    /Asset ID must be hex with an even number of digits/
  );
  const long = fullData();
  long[6][25][1][0] = "x".repeat(65);
  assert.throws(
    () => encodePayload(long),
    /Collection Name is longer than 64 bytes/
  );
  assert.throws(
    () => encodePayload(fullData({ 4: "abc" })),
    /Nonce must be a whole number/
  );
  assert.throws(
    () => encodeRegistrationHex(fullData(), [["55".repeat(31), SIG]]),
    /Signing public key must be 32 bytes long/
  );
});

test("a nonce typed into a number field is an unsigned integer", () => {
  const decoded = decode(encodePayloadHex(fullData({ 4: "12345" })));
  assert.equal(decoded.get(4), 12345);
});

test("long scripts and URI parts are split into chunks of at most 64 bytes", () => {
  const data = fullData({ 1: [0, POLICY, "ab".repeat(150)] });
  data[6][25][1][2] = ["https://", "p".repeat(150)];
  const decoded = decode(encodePayloadHex(data));
  const chunks = decoded.get(1)[2];
  assert.deepEqual(
    chunks.map((c) => c.length),
    [64, 64, 22]
  );
  assert.equal(bytesToHex(Buffer.concat(chunks)), "ab".repeat(150));
  const uri = decoded.get(6).get(25).get(1).get(2);
  assert.deepEqual(
    uri.map((c) => c.length),
    [8, 64, 64, 22]
  );
});

test("a registration with no d90103 is byte-identical to the old encoder", () => {
  const data = fullData();
  const witnesses = [
    [KEY, SIG],
    ["66".repeat(32), "77".repeat(64)],
  ];
  const legacy = legacyPayloadHex(data);
  assert.ok(!legacy.includes("d90103"));
  assert.equal(encodePayloadHex(data), legacy);
  assert.equal(
    encodeRegistrationHex(data, witnesses),
    legacyRegistrationHex(data, witnesses)
  );
});

test("a multi-key native script registration round-trips and verifies", () => {
  // Fixed throwaway seeds; these keys guard nothing.
  const keys = ["01", "02", "03"].map((b) =>
    CSL.PrivateKey.from_normal_bytes(Buffer.from(b.repeat(32), "hex"))
  );
  const hashes = keys.map((k) => k.to_public().hash());
  const scripts = CSL.NativeScripts.new();
  hashes.forEach((h) =>
    scripts.add(CSL.NativeScript.new_script_pubkey(CSL.ScriptPubkey.new(h)))
  );
  const script = CSL.NativeScript.new_script_n_of_k(
    CSL.ScriptNOfK.new(2, scripts)
  );
  const scriptHex = script.to_hex();
  assert.ok(scriptHex.length / 2 > 64, "script must need more than one chunk");
  const policyHex = script.hash().to_hex();

  const data = fullData({
    1: [0, policyHex, scriptHex.match(/.{1,128}/g)],
  });
  data[6][26][1][0][3] = "BEEF";
  const signed = encodePayloadHex(data);
  const witnesses = keys
    .slice(0, 2)
    .map((k) => [
      k.to_public().to_hex(),
      k.sign(Buffer.from(signed, "hex")).to_hex(),
    ]);

  const registration = encodeRegistrationHex(data, witnesses);
  const decoded = decode(registration);

  assert.equal(decoded.get(0), 1);
  const payload = decoded.get(1);
  assert.equal(payload.get(1)[0], 0);
  assert.equal(bytesToHex(payload.get(1)[1]), policyHex);
  assert.equal(bytesToHex(Buffer.concat(payload.get(1)[2])), scriptHex);
  assert.ok(payload.get(1)[2].every((c) => isBytes(c) && c.length <= 64));
  assert.deepEqual([...payload.get(2)], [25, 26, 27, 68, 86]);
  assert.equal(payload.get(6).get(26).get(1)[0].get(3), "BEEF");

  // The payload inside the registration is exactly the bytes that were signed.
  assert.equal(encodePayloadHex(data), signed);
  assert.equal(decoded.get(2).length, 2);
  decoded.get(2).forEach(([vkey, sig]) => {
    assert.ok(isBytes(vkey) && vkey.length === 32);
    assert.ok(isBytes(sig) && sig.length === 64);
    const pub = CSL.PublicKey.from_bytes(vkey);
    assert.ok(
      pub.verify(
        Buffer.from(signed, "hex"),
        CSL.Ed25519Signature.from_bytes(sig)
      )
    );
  });

  // Cardano's own metadata parser accepts it as a label 867 value.
  CSL.TransactionMetadatum.from_hex(registration);
});
