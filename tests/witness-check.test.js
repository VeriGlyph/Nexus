import { test } from "node:test";
import assert from "node:assert/strict";
import * as CSL from "@emurgo/cardano-serialization-lib-asmjs/cardano_serialization_lib.js";
import { staleOrBadSignature } from "../src/lib/witness-check.js";

// A fixed throwaway key; it guards nothing.
const key = CSL.PrivateKey.from_normal_bytes(Buffer.alloc(32, 7));
const sign = (hex) => [
  key.to_public().to_hex(),
  key.sign(Buffer.from(hex, "hex")).to_hex(),
];

test("a witness over the current bytes passes", () => {
  assert.equal(
    staleOrBadSignature("a1010a", "a1010a", [sign("a1010a")], CSL),
    null
  );
});

test("data edited after encoding is refused", () => {
  assert.match(
    staleOrBadSignature("a1010a", "a1010b", [sign("a1010a")], CSL),
    /has changed since it was encoded/
  );
});

test("a signature over other bytes is refused", () => {
  assert.match(
    staleOrBadSignature("a1010a", "a1010a", [sign("a1010b")], CSL),
    /does not match the registration/
  );
});

test("a malformed witness is refused, not thrown", () => {
  assert.match(
    staleOrBadSignature("a1010a", "a1010a", [["zz", "zz"]], CSL),
    /does not match/
  );
});
