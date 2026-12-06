// Checks made just before a registration is put in a transaction: the data is
// still the data that was signed, and every witness signs it.
//
// `csl` is the cardano-serialization-lib module (PublicKey and Ed25519Signature
// are used), passed in so the check does not depend on how it is bundled.
export function staleOrBadSignature(encodedHex, currentHex, witnesses, csl) {
  if (!encodedHex || encodedHex !== currentHex) {
    return "The registration has changed since it was encoded. Close this window, choose Publish again and sign the new data.";
  }
  const payload = Uint8Array.from(
    encodedHex.match(/../g).map((b) => parseInt(b, 16))
  );
  for (const [key, signature] of witnesses) {
    let ok = false;
    try {
      ok = csl.PublicKey.from_hex(key).verify(
        payload,
        csl.Ed25519Signature.from_hex(signature)
      );
    } catch (e) {
      ok = false;
    }
    if (!ok) {
      return `The signature from key ${key} does not match the registration as it is now. Remove it and sign again.`;
    }
  }
  return null;
}
