// Seçilen dosyanın baytlarını metne çevirir: UTF-8 (BOM'lu/BOM'suz), UTF-16 (Excel "Unicode metin")
// ve eski Türkçe Windows dosyaları (windows-1254).

export interface Decoded {
  text: string;
  encoding: 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1254';
}

function tryDecode(label: string, bytes: Uint8Array, fatal = false): string | null {
  try {
    return new TextDecoder(label, { fatal }).decode(bytes);
  } catch {
    return null;
  }
}

/** Mojibake ya da bozuk karakter içeriyor mu? */
export function looksMisdecoded(text: string): boolean {
  return /\uFFFD/.test(text) || /Ã[§¶¼‡–œ]|Ä[±°Ÿž]|Å[Ÿž]/.test(text);
}

export function decodeBytes(buf: ArrayBuffer | Uint8Array): Decoded {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: tryDecode('utf-16le', bytes.subarray(2)) ?? '', encoding: 'utf-16le' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: tryDecode('utf-16be', bytes.subarray(2)) ?? '', encoding: 'utf-16be' };
  // BOM'suz UTF-16: ASCII karakterlerin yarısı sıfır bayt
  const n = Math.min(bytes.length, 400);
  let evenZero = 0;
  let oddZero = 0;
  for (let i = 0; i < n; i++) if (bytes[i] === 0) (i % 2 ? oddZero++ : evenZero++);
  if (n >= 8 && oddZero > n / 4 && evenZero < n / 20) return { text: tryDecode('utf-16le', bytes) ?? '', encoding: 'utf-16le' };
  if (n >= 8 && evenZero > n / 4 && oddZero < n / 20) return { text: tryDecode('utf-16be', bytes) ?? '', encoding: 'utf-16be' };

  const utf8 = tryDecode('utf-8', bytes, true);
  if (utf8 !== null && !looksMisdecoded(utf8)) return { text: utf8.replace(/^\uFEFF/, ''), encoding: 'utf-8' };
  const tr = tryDecode('windows-1254', bytes);
  if (tr !== null) return { text: tr, encoding: 'windows-1254' };
  return { text: (tryDecode('utf-8', bytes) ?? '').replace(/^\uFEFF/, ''), encoding: 'utf-8' };
}

/** Tarayıcıda bir File nesnesini okur. */
export function readTextFile(file: File): Promise<Decoded> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(decodeBytes(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error ?? new Error('Dosya okunamadı'));
    r.readAsArrayBuffer(file);
  });
}
