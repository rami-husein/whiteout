import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256Hex, utf8Bytes } from '../../src/core/sha256';

function nodeSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('sha256 (FIPS 180-4)', () => {
  it('matches node:crypto for the empty string', () => {
    expect(sha256Hex(new Uint8Array(0))).toBe(nodeSha256(new Uint8Array(0)));
    expect(sha256Hex(utf8Bytes(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('matches node:crypto for "abc"', () => {
    const bytes = utf8Bytes('abc');
    expect(sha256Hex(bytes)).toBe(nodeSha256(bytes));
    expect(sha256Hex(bytes)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('matches the NIST two-block vector', () => {
    const input = 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq';
    const bytes = utf8Bytes(input);
    expect(sha256Hex(bytes)).toBe(nodeSha256(bytes));
    expect(sha256Hex(bytes)).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });

  it('matches node:crypto for a 1 MB deterministic buffer', () => {
    const buf = new Uint8Array(1024 * 1024);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = (i * 2654435761) & 255;
    }
    expect(sha256Hex(buf)).toBe(nodeSha256(buf));
  }, 30000);
});
