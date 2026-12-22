const BLOCK = 4 * 1024 * 1024;

// Dropbox content_hash: SHA-256 of each 4 MiB block, then SHA-256 of the concatenated digests.
export async function contentHash(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength === 0) {
    return hex(await sha256(new Uint8Array()));
  }
  const blocks: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += BLOCK) {
    blocks.push(await sha256(bytes.subarray(offset, offset + BLOCK)));
  }
  const joined = new Uint8Array(blocks.length * 32);
  for (let index = 0; index < blocks.length; index += 1) {
    joined.set(blocks[index]!, index * 32);
  }
  return hex(await sha256(joined));
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", copy));
}

function hex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}
