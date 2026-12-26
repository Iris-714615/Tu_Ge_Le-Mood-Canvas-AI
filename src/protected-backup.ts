// TGL1 | 16-byte salt | 12-byte nonce | AES-GCM ciphertext including 16-byte tag.
const header = new TextEncoder().encode("TGL1");
export const envelopeBytes = 48;
export class BackupPasswordError extends Error {}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = new TextEncoder().encode(password);
  const material = await crypto.subtle.importKey("raw", raw, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt }, material,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

export async function sealVolume(blob: Blob, password: string) {
  if (password.trim().length < 10) throw new BackupPasswordError();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: header }, key, await blob.arrayBuffer());
  return new Blob([header, salt, iv, data], { type: "application/octet-stream" });
}

export async function readVolume(blob: Blob, password: string, limit: number) {
  if (blob.size > limit + envelopeBytes) throw new RangeError();
  const prefix = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  if (!header.every((value, i) => prefix[i] === value)) {
    if (blob.size > limit) throw new RangeError();
    return blob.text();
  }
  if (!password || blob.size <= envelopeBytes) throw new BackupPasswordError();
  try {
    const key = await derive(password, prefix.slice(4, 20));
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: prefix.slice(20), additionalData: header }, key, await blob.slice(32).arrayBuffer(),
    );
    return new TextDecoder().decode(data);
  } catch {
    throw new BackupPasswordError();
  }
}
