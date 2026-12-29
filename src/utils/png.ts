import { toBase64 } from './crypto';

// png 1 bit, encre noire sur fond transparent, sans compression (blocs deflate stockés)

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

function chunk(type: string, data: Uint8Array): number[] {
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

// flux zlib en blocs stockés de 65535 octets au plus
function zlibStored(raw: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + blocks * 5 + raw.length + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let offset = 2;
  for (let i = 0; i < blocks; i++) {
    const part = raw.subarray(i * 65535, (i + 1) * 65535);
    out[offset] = i === blocks - 1 ? 1 : 0;
    out[offset + 1] = part.length & 255;
    out[offset + 2] = part.length >>> 8;
    out[offset + 3] = ~part.length & 255;
    out[offset + 4] = (~part.length >>> 8) & 255;
    out.set(part, offset + 5);
    offset += 5 + part.length;
  }
  out.set(u32(adler32(raw)), offset);
  return out;
}

// masque : 1 = encre, ligne par ligne ; renvoie une data url
export function maskToPng(mask: Uint8Array, width: number, height: number): string {
  const stride = Math.ceil(width / 8);
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // filtre 0 en tête de ligne
    const row = y * (stride + 1);
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) raw[row + 1 + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  // palette : 0 transparent (blanc), 1 noir
  const header = new Uint8Array([...u32(width), ...u32(height), 1, 3, 0, 0, 0]);
  const bytes = new Uint8Array([
    ...PNG_SIGNATURE,
    ...chunk('IHDR', header),
    ...chunk('PLTE', new Uint8Array([255, 255, 255, 0, 0, 0])),
    ...chunk('tRNS', new Uint8Array([0])),
    ...chunk('IDAT', zlibStored(raw)),
    ...chunk('IEND', new Uint8Array()),
  ]);
  return `data:image/png;base64,${toBase64(bytes)}`;
}
