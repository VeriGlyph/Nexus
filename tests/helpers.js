// Shared helpers for the encoder tests.
import { Decoder, encode as legacyEncode } from "cbor-x";
import { Buffer as PolyBuffer } from "buffer/index.js";

export const decoder = new Decoder({ mapsAsObjects: false });
export const decode = (hex) => decoder.decode(Buffer.from(hex, "hex"));

// The encoder as it stood before this change, kept to prove byte identity.
function legacyJsToCbor(obj) {
  const hex_regex = /^[0-9A-Fa-f]+$/g;
  switch (typeof obj) {
    case "object":
      if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length; i++) {
          obj[i] = legacyJsToCbor(obj[i]);
        }
        return obj;
      } else if (PolyBuffer.isBuffer(obj)) {
        return obj;
      } else {
        const cborMap = new Map();
        for (const [key, value] of Object.entries(obj)) {
          cborMap.set(parseInt(key), legacyJsToCbor(value));
        }
        return cborMap;
      }
    default:
      if (obj.match !== undefined) {
        if (obj.match(hex_regex)) {
          return PolyBuffer.from(obj, "hex");
        }
        return obj;
      }
      return obj;
  }
}
export const legacyPayloadHex = (data) =>
  PolyBuffer.from(legacyEncode(legacyJsToCbor(structuredClone(data))))
    .toString("hex")
    .replaceAll("d90103", "");
export function legacyRegistrationHex(data, witnesses) {
  const m = new Map();
  m.set(0, 1);
  m.set(1, legacyJsToCbor(structuredClone(data)));
  m.set(
    2,
    witnesses.map((w) => w.map((s) => PolyBuffer.from(s, "hex")))
  );
  return PolyBuffer.from(legacyEncode(m))
    .toString("hex")
    .replaceAll("d90103", "");
}

// Decoded CBOR back to the JS shape Nexus keeps in registration.data: bytes as
// hex strings, text as strings, maps as objects keyed by integers.
export function toNexusShape(v) {
  if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
  if (v instanceof Map) {
    const o = {};
    for (const [k, x] of v) o[k] = toNexusShape(x);
    return o;
  }
  if (Array.isArray(v)) return v.map(toNexusShape);
  return v;
}
