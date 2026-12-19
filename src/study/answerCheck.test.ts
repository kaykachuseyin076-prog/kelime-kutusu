import { checkAnswer, checkAnswerDetailed, editDistance, meaningKeys, NOTE_TURKISH_CHARS, NOTE_TYPO, typoTolerance } from './answerCheck';
import type { Lang } from './cardFaces';

type Case = [input: string, expected: string, lang: Lang, verdict: 'correct' | 'almost' | 'wrong', note?: string];

const cases: Case[] = [
  // Temel
  ['give up', 'give up', 'en', 'correct'],
  ['Give Up', 'give up', 'en', 'correct'],
  ['  give   up!! ', 'give up', 'en', 'correct'],
  ['"give up"', 'give up', 'en', 'correct'],
  ['', 'give up', 'en', 'wrong'],
  ['   ', 'give up', 'en', 'wrong'],
  ['...', 'vazgeçmek', 'tr', 'wrong'],
  ['give', 'give up', 'en', 'wrong'],
  // Türkçe büyük/küçük harf (İ/i, I/ı)
  ['İLGİLENMEK', 'ilgilenmek', 'tr', 'correct'],
  ['IŞIK', 'ışık', 'tr', 'correct'],
  ['Izin vermek', 'izin vermek', 'tr', 'correct'], // İngilizce klavyeden "I" = i
  // Birden çok anlam
  ['vazgeçmek', 'vazgeçmek, bırakmak', 'tr', 'correct'],
  ['bırakmak', 'vazgeçmek, bırakmak', 'tr', 'correct'],
  ['bırakmak, vazgeçmek', 'vazgeçmek, bırakmak', 'tr', 'correct'],
  ['vazgeçmek bırakmak', 'vazgeçmek, bırakmak', 'tr', 'correct'],
  ['bırakmak, gitmek', 'vazgeçmek, bırakmak', 'tr', 'wrong'],
  ['kısmak', 'reddetmek; (sesi) kısmak', 'tr', 'correct'],
  ['sesi kısmak', 'reddetmek; (sesi) kısmak', 'tr', 'correct'],
  ['ilgilenmek', 'bakmak / ilgilenmek', 'tr', 'correct'],
  ['ilgilenmek', 'bakmak/ilgilenmek', 'tr', 'correct'],
  ['ilgilenmek', 'bakmak veya ilgilenmek', 'tr', 'correct'],
  ['abandon', 'give up or abandon', 'en', 'correct'],
  // "or" / "ya da" kalıpları bölünmez
  ['later', 'sooner or later', 'en', 'wrong'],
  ['sooner or later', 'sooner or later', 'en', 'correct'],
  ['geç', 'er ya da geç', 'tr', 'wrong'],
  // Kelime düzeyinde eğik çizgi
  ['get off the bus', 'get on/off the bus', 'en', 'correct'],
  ['watch out', 'look/watch out', 'en', 'correct'],
  ['look', 'look/watch out', 'en', 'wrong'],
  // Parantez isteğe bağlı
  ['ertelemek', '(bir şeyi) ertelemek', 'tr', 'correct'],
  ['bir şeyi ertelemek', '(bir şeyi) ertelemek', 'tr', 'correct'],
  ['tüketmek', '(bir şeyi) tüketmek, bitirmek', 'tr', 'correct'],
  ['çıkarmak', 'havalanmak; (giysi) çıkarmak', 'tr', 'correct'],
  ['run out', 'run out (of)', 'en', 'correct'],
  ['run out of', 'run out (of)', 'en', 'correct'],
  // İngilizce "to" ve a/an/the
  ['to give up', 'give up', 'en', 'correct'],
  ['give up', 'to give up', 'en', 'correct'],
  ['piece of cake', 'a piece of cake', 'en', 'correct'],
  ['the piece of cake', 'a piece of cake', 'en', 'correct'],
  // sb/sth/someone/something/one's
  ['look after', 'look after sb', 'en', 'correct'],
  ['look after someone', 'look after sb', 'en', 'correct'],
  ['look after somebody', 'look after sb/sth', 'en', 'correct'],
  ['look after him', 'look after sb', 'en', 'correct'],
  ['put it off', 'put sth off', 'en', 'correct'],
  ['put off', 'put sth off', 'en', 'correct'],
  ['look after sb', 'look after', 'en', 'correct'],
  ['make up my mind', 'make up one’s mind', 'en', 'correct'],
  ['make up your mind', "make up one's mind", 'en', 'correct'],
  ['make up ones mind', 'make up one’s mind', 'en', 'correct'],
  ['enjoy yourself', 'enjoy oneself', 'en', 'correct'],
  ['take care of', 'take care of someone or something', 'en', 'correct'],
  ['something', 'something', 'en', 'correct'],
  ['someone', 'something', 'en', 'wrong'],
  ['else', 'something else', 'en', 'wrong'],
  ['bakmak', 'birine bakmak', 'tr', 'correct'],
  // Türkçe ek ipucu
  ['rağmen', '-e rağmen', 'tr', 'correct'],
  ['-e rağmen', '-e rağmen', 'tr', 'correct'],
  // Türkçe karakter eksikliği → doğru + not
  ['vazgecmek', 'vazgeçmek, bırakmak', 'tr', 'correct', NOTE_TURKISH_CHARS],
  ['birakmak', 'vazgeçmek, bırakmak', 'tr', 'correct', NOTE_TURKISH_CHARS],
  ['ustesinden gelmek', 'atlatmak, üstesinden gelmek', 'tr', 'correct', NOTE_TURKISH_CHARS],
  ['dort gozle beklemek', 'dört gözle beklemek', 'tr', 'correct', NOTE_TURKISH_CHARS],
  ['ragmen', '-e rağmen', 'tr', 'correct', NOTE_TURKISH_CHARS],
  // Yanlış özel harf → neredeyse
  ['sıgara', 'sigara', 'tr', 'almost', NOTE_TURKISH_CHARS],
  // Yazım hatası (≤4: 0, 5–8: 1, 9+: 2)
  ['ertelemk', 'ertelemek', 'tr', 'almost', NOTE_TYPO],
  ['erteleem', 'ertelemek', 'tr', 'almost', NOTE_TYPO],
  ['vazgecmk', 'vazgeçmek', 'tr', 'almost', NOTE_TYPO],
  ['recieve', 'receive', 'en', 'almost', NOTE_TYPO], // yer değiştirme = 1
  ['figur out', 'figure out', 'en', 'almost', NOTE_TYPO],
  ['lookafter', 'look after', 'en', 'almost', NOTE_TYPO],
  ['cat', 'car', 'en', 'wrong'],
  ['kurmk', 'kurmak', 'tr', 'almost'],
  ['krmk', 'kurmak', 'tr', 'wrong'],
  ['ertlmek', 'ertelemek', 'tr', 'almost'],
  ['ertlmk', 'ertelemek', 'tr', 'wrong'],
  // Anlam değiştiren farklar yazım hatası sayılmaz
  ['get in', 'get on', 'en', 'wrong'],
  ['take on', 'take off', 'en', 'wrong'],
  ['give in', 'give up', 'en', 'wrong'],
  ['irresponsible', 'responsible', 'en', 'wrong'],
  ['anlaşılmamak', 'anlaşılmak', 'tr', 'wrong'],
  ['gelmemek', 'gelmek', 'tr', 'wrong'],
  // Diğer
  ['dont give up', "don't give up", 'en', 'correct'],
  ['well known', 'well-known', 'en', 'correct'],
  ['cafe', 'café', 'en', 'correct'],
  ['gıve up', 'give up', 'en', 'correct'], // İngilizce cevapta Türkçe klavye ı'sı
  ['hala', 'hâlâ', 'tr', 'correct'],
];

describe('checkAnswer', () => {
  it.each(cases)('%j ↔ %j (%s) → %s', (input, expected, lang, verdict, note) => {
    const r = checkAnswer(input, expected, lang);
    expect(r.verdict).toBe(verdict);
    if (note) expect(r.note).toBe(note);
    if (verdict === 'correct' && !note) expect(r.note).toBeUndefined();
  });

  it('eşleşen anlamı döndürür', () => {
    expect(checkAnswer('bırakmak', 'vazgeçmek, bırakmak', 'tr').matched).toBe('bırakmak');
    expect(checkAnswer('make up my mind', 'make up one’s mind', 'en').matched).toBe('make up one’s mind');
    expect(checkAnswer('ertelemek', 'ertelemek', 'tr')).toEqual({ verdict: 'correct', matched: 'ertelemek' });
  });

  it('yanlışta matched/note yok', () => {
    expect(checkAnswer('xyz', 'ertelemek', 'tr')).toEqual({ verdict: 'wrong' });
  });

  it('fark gösterimi için açılmış biçimi verir', () => {
    expect(checkAnswerDetailed('tüketmk', '(bir şeyi) tüketmek', 'tr').target).toBe('tüketmek');
  });
});

describe('yardımcılar', () => {
  it('editDistance', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('ab', 'ba')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
  });
  it('typoTolerance', () => {
    expect([4, 5, 8, 9, 20].map(typoTolerance)).toEqual([0, 1, 1, 2, 2]);
  });
  it('meaningKeys', () => {
    expect([...meaningKeys('(bir şeyi) tüketmek, bitirmek', 'tr')]).toEqual(['tuketmek', 'bitirmek']);
    expect([...meaningKeys('to look after sb', 'en')]).toEqual(['look after']);
  });
});
