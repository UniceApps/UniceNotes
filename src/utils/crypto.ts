import { cbc } from '@noble/ciphers/aes.js';
import { bytesToUtf8 } from '@noble/ciphers/utils.js';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { uuid } from 'expo';

// crypto imposée par les serveurs de PronoteCampus, SoWeSign et Izly, calculée par noble : hermes n'a pas webcrypto

export { hmac } from '@noble/hashes/hmac.js';
export { md5, sha1 } from '@noble/hashes/legacy.js';
export { sha256 };
export { bytesToHex as toHex, bytesToUtf8 as utf8Decode, hexToBytes as fromHex, utf8ToBytes as utf8Encode };

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array, url = false): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64[n & 63] : '=';
  }
  return url ? out.replace(/\+/g, '-').replace(/\//g, '_') : out;
}

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[\s=]/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const index = BASE64.indexOf(char);
    if (index < 0) throw new Error('base64 invalide');
    value = (value << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 255);
    }
  }
  return Uint8Array.from(out);
}

// hermes n'a pas crypto.getRandomValues : deux uuid v4 du générateur sûr du système (244 bits), hachés
export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 32) {
    bytes.set(sha256(utf8ToBytes(uuid.v4() + uuid.v4())).subarray(0, length - i), i);
  }
  return bytes;
}

export function aesCbcEncrypt(data: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
  return cbc(key, iv).encrypt(data);
}

export function aesCbcDecrypt(data: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
  return cbc(key, iv).decrypt(data);
}

// ecdsa-sha256, nonce déterministe (rfc 6979), s bas, signature der
export function signP256(message: Uint8Array, privateKey: Uint8Array): Uint8Array {
  return p256.sign(message, privateKey, { prehash: true, lowS: true, extraEntropy: false, format: 'der' });
}

// éléments d'une séquence der : [tag, contenu]
function derChildren(bytes: Uint8Array): [number, Uint8Array][] {
  const children: [number, Uint8Array][] = [];
  let i = 0;
  while (i < bytes.length) {
    const tag = bytes[i++];
    let length = bytes[i++];
    if (length & 0x80) {
      const count = length & 0x7f;
      length = 0;
      for (let j = 0; j < count; j++) length = length * 256 + bytes[i++];
    }
    children.push([tag, bytes.subarray(i, i + length)]);
    i += length;
  }
  return children;
}

// clé privée p-256 brute depuis un pkcs#8 ou un ecprivatekey (sec1) en base64
export function readP256PrivateKey(base64: string): Uint8Array {
  const [[tag, sequence]] = derChildren(fromBase64(base64));
  if (tag !== 0x30) throw new Error('clé privée invalide');
  let fields = derChildren(sequence);
  if (fields[1]?.[0] === 0x30 && fields[2]?.[0] === 0x04) {
    fields = derChildren(derChildren(fields[2][1])[0][1]);
  }
  const key = fields[1];
  if (!key || key[0] !== 0x04 || key[1].length > 32) throw new Error('clé privée invalide');
  // noble exige 32 octets, certains encodeurs retirent les zéros de tête
  const padded = new Uint8Array(32);
  padded.set(key[1], 32 - key[1].length);
  return padded;
}
