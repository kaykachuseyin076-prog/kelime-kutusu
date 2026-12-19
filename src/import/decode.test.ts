import { describe, expect, test } from 'vitest';
import { decodeBytes, looksMisdecoded } from './decode';

const enc = (s: string) => new TextEncoder().encode(s);

describe('dosya kodlaması', () => {
  test('UTF-8 (BOM ile ve BOM olmadan)', () => {
    expect(decodeBytes(enc('give up\tvazgeçmek'))).toEqual({ text: 'give up\tvazgeçmek', encoding: 'utf-8' });
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc('ağaç - tree')]);
    expect(decodeBytes(bom).text).toBe('ağaç - tree');
  });

  test('UTF-16LE (Excel "Unicode metin")', () => {
    const s = 'kelime\tanlam\nçiçek\tflower';
    const bytes = new Uint8Array(2 + s.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < s.length; i++) {
      bytes[2 + i * 2] = s.charCodeAt(i) & 0xff;
      bytes[3 + i * 2] = s.charCodeAt(i) >> 8;
    }
    expect(decodeBytes(bytes)).toEqual({ text: s, encoding: 'utf-16le' });
  });

  test('windows-1254 (eski Türkçe Excel CSV)', () => {
    // "değiştirmek;change" — ğ=0xF0, ş=0xFE, i ASCII
    const bytes = new Uint8Array([0x64, 0x65, 0xf0, 0x69, 0xfe, 0x74, 0x69, 0x72, 0x6d, 0x65, 0x6b, 0x3b, 0x63, 0x68, 0x61, 0x6e, 0x67, 0x65]);
    expect(decodeBytes(bytes)).toEqual({ text: 'değiştirmek;change', encoding: 'windows-1254' });
  });

  test('bozuk çözülmüş metin tanınır', () => {
    expect(looksMisdecoded('deÄŸiÅŸtirmek')).toBe(true);
    expect(looksMisdecoded('değiştirmek')).toBe(false);
  });
});
