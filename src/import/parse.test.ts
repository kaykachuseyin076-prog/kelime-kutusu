// Akıllı içe aktarma testleri: her fikstürün her satırı için beklenen İngilizce/Türkçe/örnek.
import { describe, expect, test } from 'vitest';
import { editRow, markDuplicates, normalizeSeparator, parseList, rowsToEntries, swapRow, type ParseResult } from './parse';

const FIXTURES = import.meta.glob<string>('./fixtures/*', { query: '?raw', import: 'default', eager: true });
const fx = (name: string): string => {
  const t = FIXTURES[`./fixtures/${name}`];
  if (t === undefined) throw new Error(`fikstür yok: ${name}`);
  return t;
};

/** [en, tr, örnek?] — örnek yoksa boş dize */
type Exp = [string, string, string?];

function pairs(r: ParseResult): Exp[] {
  return r.rows.map((x) => [x.en, x.tr, x.example ?? '']);
}

function expectRows(r: ParseResult, exp: Exp[]) {
  expect(pairs(r)).toEqual(exp.map(([en, tr, ex]) => [en, tr, ex ?? '']));
}

const EXPECTED: Record<string, { sep: string | null; mode: string; rows: Exp[] }> = {
  "alternating-blocks.txt": {
    sep: null,
    mode: "alternating-lines",
    rows: [
    ["procrastinate", "ertelemek, işi sürüncemede bırakmak", "I always procrastinate when I have to write an essay."],
    ["overwhelm", "bunaltmak, ezmek", "The amount of homework overwhelmed me."],
    ["take for granted", "hafife almak, kanıksamak"],
    ["get the hang of", "alışmak, işin püf noktasını kavramak", "It took me a week to get the hang of the new software."],
    ["make ends meet", "geçinebilmek, iki yakasını bir araya getirmek"],
    ["run into", "(birine) rastlamak, karşılaşmak", "I ran into an old friend at the station."],
    ["bear in mind", "aklında tutmak, göz önünde bulundurmak"],
    ["keep up with", "-e ayak uydurmak, yetişmek"],
    ],
  },
  "alternating.txt": {
    sep: null,
    mode: "alternating-lines",
    rows: [
    ["resilient", "dayanıklı, çabuk toparlanan"],
    ["reluctant", "isteksiz, gönülsüz"],
    ["thrive", "gelişmek, büyümek"],
    ["undermine", "baltalamak, zayıflatmak"],
    ["vague", "belirsiz, muğlak"],
    ["vivid", "canlı, parlak"],
    ["yield", "vermek, üretmek; boyun eğmek"],
    ["tedious", "sıkıcı, usandırıcı"],
    ["subtle", "ince, belli belirsiz"],
    ["scarce", "kıt, az bulunur"],
    ["robust", "sağlam, güçlü"],
    ["prudent", "sağduyulu, tedbirli"],
    ["pursue", "peşinden koşmak, sürdürmek"],
    ["profound", "derin, köklü"],
    ["prevail", "galip gelmek, hüküm sürmek"],
    ["obsolete", "modası geçmiş, eskimiş"],
    ["mitigate", "hafifletmek"],
    ["lucid", "açık, anlaşılır"],
    ["inevitable", "kaçınılmaz"],
    ["hinder", "engellemek"],
    ],
  },
  "comma-multi.txt": {
    sep: "comma",
    mode: "pairs-per-line",
    rows: [
    ["get over", "atlatmak, üstesinden gelmek"],
    ["look after, take care of", "bakmak, ilgilenmek"],
    ["run out of", "tükenmek, bitmek"],
    ["abandon", "terk etmek, bırakmak"],
    ["in spite of", "-e rağmen", "In spite of the rain, we went out."],
    ["by the way", "bu arada"],
    ["first of all", "her şeyden önce, ilk olarak"],
    ["improve", "geliştirmek, iyileştirmek"],
    ["reduce", "azaltmak"],
    ["increase", "artırmak, çoğalmak"],
    ["avoid", "kaçınmak, sakınmak"],
    ["borrow", "ödünç almak"],
    ["lend", "ödünç vermek"],
    ["complain about", "şikayet etmek"],
    ["apologize", "özür dilemek"],
    ["however", "ancak, fakat"],
    ["therefore", "bu yüzden, bu nedenle"],
    ["although", "-e rağmen, -dığı halde"],
    ["whereas", "oysa, -iken"],
    ["eventually", "sonunda, nihayetinde"],
    ["get rid of", "-den kurtulmak"],
    ],
  },
  "dash-numbered.txt": {
    sep: "dash",
    mode: "pairs-per-line",
    rows: [
    ["look up", "(sözlükte) bakmak, aramak"],
    ["look forward to", "dört gözle beklemek"],
    ["put up with", "katlanmak, tahammül etmek"],
    ["run out of", "tükenmek, bitmek"],
    ["give in", "pes etmek, teslim olmak"],
    ["turn down", "reddetmek; (sesi) kısmak"],
    ["break down", "bozulmak"],
    ["carry out", "yürütmek, gerçekleştirmek"],
    ["take after", "(birine) benzemek"],
    ["set off", "yola çıkmak"],
    ["figure out", "anlamak, çözmek"],
    ["point out", "belirtmek, işaret etmek"],
    ["make up", "uydurmak; barışmak"],
    ["hand in", "teslim etmek"],
    ["go on", "devam etmek"],
    ["show off", "hava atmak, gösteriş yapmak"],
    ["work out", "spor yapmak; çözmek"],
    ["pick up", "almak; (dil) kapmak"],
    ["get on with sb", "biriyle iyi geçinmek"],
    ["well-known", "ünlü, tanınmış"],
    ["up-to-date", "güncel"],
    ["long-term", "uzun vadeli"],
    ["self-confident", "kendine güvenen"],
    ["at least", "en azından"],
    ["in order to", "-mek için"],
    ["as soon as possible", "mümkün olan en kısa sürede"],
    ["on the other hand", "öte yandan"],
    ["by the way", "bu arada"],
    ["once in a blue moon", "kırk yılda bir"],
    ["it's up to you", "sana kalmış"],
    ["break the ice", "buzları kırmak"],
    ],
  },
  "examples.txt": {
    sep: "dash",
    mode: "pairs-per-line",
    rows: [
    ["come across", "rastlamak", "I came across an old photo yesterday."],
    ["figure out", "anlamak, çözmek", "I can't figure out this problem."],
    ["run out of", "tükenmek", "We have run out of milk."],
    ["get over", "atlatmak", "It took him months to get over the flu."],
    ["look forward to", "dört gözle beklemek", "I look forward to hearing from you."],
    ["turn up", "ortaya çıkmak, gelmek", "He turned up late to the meeting."],
    ["give up", "vazgeçmek", "She gave up smoking last year."],
    ["carry on", "devam etmek", "Carry on with your work, please."],
    ["end up", "sonunda bir yere varmak", "If you don't study, you'll end up failing."],
    ["make sense", "anlamlı olmak, mantıklı gelmek", "It doesn't make sense to me."],
    ],
  },
  "excel-tab.txt": {
    sep: "tab",
    mode: "pairs-per-line",
    rows: [
    ["abandon", "terk etmek, bırakmak", "They had to abandon the car in the snow."],
    ["abundant", "bol, bereketli"],
    ["accomplish", "başarmak, gerçekleştirmek", "She accomplished all her goals."],
    ["acquire", "edinmek, elde etmek"],
    ["adequate", "yeterli", "The food was adequate for everyone."],
    ["advocate", "savunmak, desteklemek"],
    ["ambiguous", "belirsiz, iki anlamlı", "His answer was deliberately ambiguous."],
    ["anticipate", "önceden tahmin etmek, beklemek"],
    ["apparent", "açık, belli"],
    ["assess", "değerlendirmek"],
    ["assume", "varsaymak, farz etmek", "Don't assume that everyone agrees with you."],
    ["attain", "ulaşmak, erişmek"],
    ["bring up", "(konuyu) açmak; (çocuk) yetiştirmek", "She was brought up by her grandparents."],
    ["call off", "iptal etmek", "They called off the meeting."],
    ["come up with", "(fikir) bulmak, ortaya atmak"],
    ["cope with", "başa çıkmak"],
    ["crucial", "çok önemli, kritik"],
    ["deceive", "aldatmak, kandırmak"],
    ["decline", "reddetmek; azalmak"],
    ["deliberately", "kasten, bilerek"],
    ["deprive", "mahrum bırakmak"],
    ["diminish", "azalmak, azaltmak"],
    ["dwell on", "(bir şey üzerinde) durmak, kafaya takmak"],
    ["emerge", "ortaya çıkmak"],
    ["endure", "katlanmak, dayanmak"],
    ["enhance", "artırmak, geliştirmek"],
    ["evident", "belli, aşikar"],
    ["exaggerate", "abartmak", "Don't exaggerate!"],
    ["feasible", "yapılabilir, uygulanabilir"],
    ["get rid of", "-den kurtulmak", "I need to get rid of these old clothes."],
    ],
  },
  "mixed-direction.txt": {
    sep: "dash",
    mode: "pairs-per-line",
    rows: [
    ["give up", "vazgeçmek"],
    ["put off", "ertelemek"],
    ["look after", "bakmak"],
    ["run out of", "tükenmek"],
    ["get over", "atlatmak"],
    ["turn down", "reddetmek"],
    ["carry on", "devam etmek"],
    ["come across", "rastlamak"],
    ["take off", "havalanmak; çıkarmak"],
    ["figure out", "anlamak, çözmek"],
    ["set up", "kurmak"],
    ["find out", "öğrenmek"],
    ["get along with", "iyi geçinmek"],
    ["break down", "bozulmak"],
    ["in spite of", "-e rağmen"],
    ["on purpose", "bilerek, kasten"],
    ["pay attention to", "dikkat etmek"],
    ["make a decision", "karar vermek"],
    ["make up one's mind", "karar vermek"],
    ["keep in touch", "iletişimi sürdürmek"],
    ["very", "çok"],
    ["take part in", "katılmak"],
    ["take place", "yer almak"],
    ["pay off", "karşılığını almak"],
    ["think about", "düşünmek"],
    ["look for", "aramak"],
    ["search for sth", "bir şeyi aramak"],
    ["pencil", "kalem"],
    ["table", "masa"],
    ],
  },
  "no-turkish-letters.txt": {
    sep: "dash",
    mode: "pairs-per-line",
    rows: [
    ["pencil", "kalem"],
    ["table", "masa"],
    ["apple", "elma"],
    ["house", "ev"],
    ["book", "kitap"],
    ["car", "araba"],
    ["sea", "deniz"],
    ["new", "yeni"],
    ["old", "eski"],
    ["good", "iyi"],
    ["long", "uzun"],
    ["thin", "ince"],
    ["window", "pencere"],
    ["money", "para"],
    ["weather", "hava"],
    ["road", "yol"],
    ["water", "su"],
    ["hand", "el"],
    ["blue", "mavi"],
    ["black", "siyah"],
    ["rich", "zengin"],
    ["pot", "tencere"],
    ["towel", "havlu"],
    ["soap", "sabun"],
    ["cat", "kedi"],
    ["cow", "inek"],
    ["pear", "armut"],
    ["lemon", "limon"],
    ["coffee", "kahve"],
    ],
  },
  "phrasal-sb-sth.txt": {
    sep: "colon",
    mode: "pairs-per-line",
    rows: [
    ["put sth off", "(bir şeyi) ertelemek"],
    ["put sb off", "(birinin) hevesini kaçırmak"],
    ["look sth up", "(bir şeyi sözlükte) aramak"],
    ["turn sb down", "(birini) geri çevirmek"],
    ["let sb down", "(birini) hayal kırıklığına uğratmak"],
    ["talk sb into sth", "(birini bir şeye) ikna etmek"],
    ["bring sth up", "(bir konuyu) gündeme getirmek"],
    ["call sb back", "(birini) geri aramak"],
    ["pick sb up", "(birini) arabayla almak"],
    ["cheer sb up", "(birinin) moralini düzeltmek"],
    ["fill sth in", "(bir formu) doldurmak"],
    ["give sth away", "(bir şeyi) bedavaya vermek; (sır) açığa vurmak"],
    ["hand sth over", "teslim etmek, devretmek"],
    ["make sth up", "(bir şey) uydurmak"],
    ["point sth out", "(bir şeye) dikkat çekmek"],
    ["sort sth out", "(bir sorunu) çözmek, halletmek"],
    ["take sth back", "(söz) geri almak; iade etmek"],
    ["throw sth away", "(bir şeyi) çöpe atmak"],
    ["try sth on", "(giysi) denemek"],
    ["turn sth off", "kapatmak"],
    ["work sth out", "(bir şeyi) çözmek, anlamak"],
    ["look up to sb", "(birine) saygı duymak, örnek almak"],
    ["look down on sb", "(birini) küçümsemek"],
    ["get on sb's nerves", "(birinin) sinirine dokunmak"],
    ["make up one's mind", "karar vermek"],
    ],
  },
  "realistic-mixed.txt": {
    sep: "dash",
    mode: "pairs-per-line",
    rows: [
    ["abandon", "terk etmek"],
    ["abundant", "bol"],
    ["accurate", "doğru, kesin"],
    ["achieve", "başarmak"],
    ["adapt to", "-e uyum sağlamak"],
    ["adjust", "ayarlamak, uyarlamak"],
    ["admire", "hayran olmak"],
    ["afford", "(parası) yetmek, karşılayabilmek"],
    ["aggressive", "saldırgan"],
    ["allow", "izin vermek"],
    ["amazed", "şaşkın, hayret içinde"],
    ["annoying", "sinir bozucu"],
    ["anxious", "endişeli, kaygılı"],
    ["apparently", "görünüşe göre"],
    ["appreciate", "takdir etmek; minnettar olmak"],
    ["approach", "yaklaşmak; yaklaşım"],
    ["argue", "tartışmak"],
    ["arrange", "düzenlemek, ayarlamak"],
    ["attempt", "girişim; denemek"],
    ["aware of", "-in farkında"],
    ["awkward", "garip, rahatsız edici"],
    ["behave", "davranmak"],
    ["belong to", "-e ait olmak"],
    ["benefit", "fayda, yarar"],
    ["blame", "suçlamak"],
    ["borrow", "ödünç almak"],
    ["bother", "rahatsız etmek"],
    ["brave", "cesur"],
    ["brief", "kısa, öz"],
    ["budget", "bütçe"],
    ["burden", "yük"],
    ["calm down", "sakinleşmek"],
    ["capable of", "-ebilecek yetenekte"],
    ["careless", "dikkatsiz"],
    ["cause", "neden olmak; sebep"],
    ["challenge", "meydan okuma, zorluk"],
    ["claim", "iddia etmek"],
    ["collapse", "çökmek"],
    ["commit", "(suç) işlemek; adamak"],
    ["compare", "karşılaştırmak"],
    ["compete", "yarışmak, rekabet etmek"],
    ["complain", "şikayet etmek"],
    ["concern", "endişe, kaygı"],
    ["confident", "kendinden emin"],
    ["confuse", "kafasını karıştırmak"],
    ["consider", "göz önünde bulundurmak, düşünmek"],
    ["consist of", "-den oluşmak"],
    ["convince", "ikna etmek"],
    ["cope with", "başa çıkmak", "She coped with the stress very well."],
    ["crowded", "kalabalık"],
    ["curious", "meraklı"],
    ["", "Ters yazdıklarım"],
    ["decide", "karar vermek"],
    ["refuse", "reddetmek"],
    ["deny", "inkar etmek"],
    ["dependent", "bağımlı"],
    ["deserve", "hak etmek"],
    ["describe", "tarif etmek"],
    ["destroy", "yok etmek"],
    ["determine", "belirlemek"],
    ["develop", "geliştirmek"],
    ["different", "farklı"],
    ["disappointed", "hayal kırıklığına uğramış"],
    ["discover", "keşfetmek"],
    ["distract", "dikkatini dağıtmak"],
    ["divide", "bölmek"],
    ["earn", "kazanmak"],
    ["effort", "çaba"],
    ["embarrassed", "utanmış"],
    ["encourage", "cesaretlendirmek"],
    ["enormous", "devasa, kocaman"],
    ["entire", "tüm, bütün"],
    ["essential", "gerekli, temel"],
    ["eventually", "sonunda"],
    ["exhausted", "bitkin"],
    ["expand", "genişlemek"],
    ["expect", "beklemek"],
    ["experience", "deneyim; yaşamak"],
    ["explain", "açıklamak"],
    ["explore", "keşfetmek"],
    ["extremely", "son derece"],
    ["fail", "başarısız olmak"],
    ["get along with sb", "biriyle iyi geçinmek"],
    ["get rid of sth", "bir şeyden kurtulmak"],
    ["give sb a hand", "birine yardım etmek"],
    ["go through", "(zor bir şey) yaşamak"],
    ["hang out with", "takılmak"],
    ["hold on", "beklemek"],
    ["keep an eye on", "göz kulak olmak"],
    ["look into", "araştırmak, incelemek"],
    ["make up for", "telafi etmek"],
    ["put up with", "katlanmak"],
    ["fast", "hızlı"],
    ["slow", "yavaş"],
    ["quiet", "sessiz"],
    ["pencil", "kalem"],
    ["table", "masa"],
    ["book", "kitap"],
    ["happen", "olmak, meydana gelmek"],
    ["abandon", "terk etmek, vazgeçmek"],
    ["hesitate", ""],
    ["obey", "itaat etmek"],
    ],
  },
  "reversed-equals.txt": {
    sep: "equals",
    mode: "pairs-per-line",
    rows: [
    ["give up", "vazgeçmek"],
    ["put off", "ertelemek"],
    ["put sth off", "(bir şeyi) ertelemek"],
    ["put up with", "katlanmak"],
    ["table", "masa"],
    ["pencil", "kalem"],
    ["apple", "elma"],
    ["book", "kitap"],
    ["car", "araba"],
    ["house", "ev"],
    ["sea", "deniz"],
    ["new", "yeni"],
    ["old", "eski"],
    ["good", "iyi"],
    ["bad", "kötü"],
    ["look after", "bakmak, ilgilenmek"],
    ["look forward to", "dört gözle beklemek"],
    ["in spite of", "-e rağmen"],
    ["fall in love with sb", "birine aşık olmak"],
    ["eventually", "sonunda"],
    ["actually", "aslında"],
    ["almost", "neredeyse"],
    ["completely", "tamamen"],
    ],
  },
};
describe('fikstürler: her satır birebir', () => {
  for (const [file, exp] of Object.entries(EXPECTED)) {
    test(file, () => {
      const r = parseList(fx(file));
      expect(r.separator).toBe(exp.sep);
      expect(r.mode).toBe(exp.mode);
      expectRows(r, exp.rows);
    });
  }

  test('Windows satır sonları (\\r\\n) aynı sonucu verir', () => {
    for (const f of ['excel-tab.txt', 'dash-numbered.txt', 'alternating-blocks.txt', 'realistic-mixed.txt']) {
      expectRows(parseList(fx(f).replace(/\n/g, '\r\n')), EXPECTED[f].rows);
    }
  });

  test('durumlar: ters satırlar yer değiştirir, belirsizler sarı, eksikler kırmızı', () => {
    const rev = parseList(fx('reversed-equals.txt'));
    expect(rev.orientation).toBe('tr-left');
    expect(rev.rows.every((x) => x.swapped && x.status === 'ok')).toBe(true);
    expect(rev.skipped).toEqual([{ lineNo: 1, raw: 'Türkçe = İngilizce', reason: 'header' }]);

    const mixed = parseList(fx('mixed-direction.txt'));
    expect(mixed.stats.swapped).toBe(14);
    expect(mixed.stats.errors).toBe(0);

    const plain = parseList(fx('no-turkish-letters.txt'));
    expect(plain.rows.filter((x) => x.status === 'warning').map((x) => x.en)).toEqual(['pot', 'soap']);
    expect(plain.rows.filter((x) => x.swapped).map((x) => x.en)).toEqual(['cat', 'cow', 'pear', 'lemon', 'coffee']);

    const real = parseList(fx('realistic-mixed.txt'));
    expect(real.stats.errors).toBe(2);
    expect(real.rows.find((x) => x.en === 'hesitate')?.issues[0]).toMatch(/yalnızca bir taraf|Türkçe karşılığı/);
    expect(real.skipped.map((s) => s.reason)).toEqual(['header', 'title', 'title']);
    const dup = real.rows.filter((x) => x.duplicate === 'list');
    expect(dup.map((x) => [x.en, x.duplicateOf])).toEqual([['abandon', 3]]);
  });

  test('örnek cümleler ve notlar ayrılır', () => {
    const r = parseList(fx('examples.txt'));
    const giveUp = r.rows.find((x) => x.en === 'give up')!;
    expect(giveUp.example).toBe('She gave up smoking last year.');
    expect(giveUp.note).toBe('Geçen yıl sigarayı bıraktı.');
  });
});

describe('gizli (ayarlamada kullanılmayan) karışık liste', () => {
  test('doğruluk ≥ %97', () => {
    const r = parseList(fx('holdout-mixed.txt'));
    const exp = fx('holdout-mixed.expected.tsv')
      .split('\n')
      .filter((l: string) => l && !l.startsWith('#'))
      .map((l: string) => l.split('\t'));
    const byLine = new Map(r.rows.map((x) => [x.lineNo, x]));
    let ok = 0;
    const wrong: string[] = [];
    for (const [n, en, tr, ex] of exp) {
      const row = byLine.get(Number(n));
      const good =
        en === '!'
          ? !row || row.status !== 'ok'
          : !!row && row.status !== 'error' && row.en === en && row.tr === tr && (row.example ?? '') === (ex ?? '');
      if (good) ok++;
      else wrong.push(`${n}: ${row?.en} || ${row?.tr}`);
    }
    const acc = ok / exp.length;
    console.info(`Gizli liste doğruluğu: ${ok}/${exp.length} = ${(acc * 100).toFixed(1)}%`, wrong);
    expect(acc).toBeGreaterThanOrEqual(0.97);
    // Ayrıştırılan satır sayısı beklenenle aynı (fazladan satır yok)
    expect(r.rows.length).toBe(exp.length);
  });
});

describe('biçimler', () => {
  test('ayraç otomatik seçimi ve elle seçim', () => {
    expect(parseList('a\tb\nc\td').separator).toBe('tab');
    expect(parseList('give up - vazgeçmek\nwell-known - ünlü').separator).toBe('dash');
    expect(parseList('give up-vazgeçmek\nwell-known-iyi bilinen').rows.map((x) => [x.en, x.tr])).toEqual([
      ['give up', 'vazgeçmek'],
      ['well-known', 'iyi bilinen'],
    ]);
    expect(normalizeSeparator(' - ')).toBe('dash');
    expect(normalizeSeparator('\t')).toBe('tab');
    expect(normalizeSeparator('=>')).toBe('arrow');
    const forced = parseList('give up; vazgeçmek, bırakmak', { separator: ';' });
    expect(forced.separator).toBe('semicolon');
    expect(forced.rows[0].tr).toBe('vazgeçmek, bırakmak');
  });

  test('saat ve zaman gibi rakam arası iki nokta bölünmez', () => {
    const r = parseList('at 10:30: saat 10:30da\nmeeting: toplantı');
    expect(r.rows[0]).toMatchObject({ en: 'at 10:30', tr: 'saat 10:30da' });
  });

  test('dönüşümlü satır biçimi elle seçilebilir', () => {
    const r = parseList('pot\ntencere\nsoap\nsabun', { mode: 'alternating-lines' });
    expect(r.mode).toBe('alternating-lines');
    expect(r.rows.map((x) => [x.en, x.tr])).toEqual([
      ['pot', 'tencere'],
      ['soap', 'sabun'],
    ]);
  });

  test('dönüşümlü listede eşsiz kalan satır hata olur, kayma düzelir', () => {
    const r = parseList('give up\nvazgeçmek\nput off\nlook after\nbakmak\ncarry on\ndevam etmek');
    expect(r.mode).toBe('alternating-lines');
    expect(r.rows.map((x) => [x.en, x.tr, x.status])).toEqual([
      ['give up', 'vazgeçmek', 'ok'],
      ['put off', '', 'error'],
      ['look after', 'bakmak', 'ok'],
      ['carry on', 'devam etmek', 'ok'],
    ]);
  });

  test('CSV dışa aktarımı: BOM, tırnaklı alanlar, başlığa göre sütunlar', () => {
    const csv = '\uFEFFİngilizce,Türkçe,Örnek cümle,Not\r\ngive up,"vazgeçmek, bırakmak",She gave up smoking.,\r\nput off,ertelemek,,önemli\r\n"say ""hi""",merhaba demek,,\r\nlonely,,,\r\n';
    const r = parseList(csv, { csv: true });
    expect(r.rows.map((x) => [x.en, x.tr, x.example ?? '', x.note ?? '', x.status])).toEqual([
      ['give up', 'vazgeçmek, bırakmak', 'She gave up smoking.', '', 'ok'],
      ['put off', 'ertelemek', '', 'önemli', 'ok'],
      ['say "hi"', 'merhaba demek', '', '', 'ok'],
      ['lonely', '', '', '', 'error'],
    ]);
    const all = '\uFEFFSet,İngilizce,Türkçe,Örnek cümle,Not\nPhrasal Verbs,give up,vazgeçmek,,\nKelimeler,new,yeni,,\n"Set, 2",look after,"bakmak, ilgilenmek","Look after it, please.",\n';
    expect(pairs(parseList(all))).toEqual([
      ['give up', 'vazgeçmek', ''],
      ['new', 'yeni', ''],
      ['look after', 'bakmak, ilgilenmek', 'Look after it, please.'],
    ]);
  });

  test('ayraçsız satır dil sınırından bölünür ama sarı işaretlenir', () => {
    const r = parseList('give up vazgeçmek\nput off ertelemek');
    expect(r.rows.map((x) => [x.en, x.tr, x.status])).toEqual([
      ['give up', 'vazgeçmek', 'warning'],
      ['put off', 'ertelemek', 'warning'],
    ]);
  });

  test('boş girdi', () => {
    const r = parseList('  \n\n');
    expect(r.rows).toEqual([]);
    expect(r.stats.total).toBe(0);
  });
});

describe('satır işlemleri', () => {
  test('swapRow tarafları değiştirir ve belirsizliği kaldırır', () => {
    const [row] = parseList(fx('no-turkish-letters.txt')).rows.filter((x) => x.en === 'pot');
    expect(row.status).toBe('warning');
    const s = swapRow(row);
    expect([s.en, s.tr, s.swapped, s.status, s.confidence]).toEqual(['tencere', 'pot', true, 'ok', 'high']);
    expect(swapRow(s)).toMatchObject({ en: 'pot', tr: 'tencere', swapped: false });
  });

  test('editRow düzeltir; boş taraf hata kalır', () => {
    const [row] = parseList('hesitate').rows;
    expect(row.status).toBe('error');
    expect(editRow(row, { tr: 'tereddüt etmek' })).toMatchObject({ en: 'hesitate', tr: 'tereddüt etmek', status: 'ok', issues: [] });
    expect(editRow(row, { en: '' }).status).toBe('error');
  });

  test('tekrarlar: listede ve sette', () => {
    const r = parseList('Give up - vazgeçmek\nto give up - bırakmak\nput off - ertelemek', { existing: [{ en: 'put off', tr: 'ertelemek' }] });
    expect(r.rows.map((x) => x.duplicate ?? null)).toEqual([null, 'list', 'deck']);
    expect(r.stats.duplicates).toBe(2);
    expect(r.rows[2].issues).toContain('Bu sette zaten var');
    // Düzenlemeden sonra yeniden hesaplanır
    const edited = markDuplicates([r.rows[0], editRow(r.rows[1], { en: 'give in' })]);
    expect(edited.map((x) => x.duplicate ?? null)).toEqual([null, null]);
  });

  test('rowsToEntries hatalıları atlar, örnek ve notu taşır', () => {
    const r = parseList('give up - vazgeçmek - She gave up smoking.\nhesitate\nput off - ertelemek');
    expect(rowsToEntries(r.rows)).toEqual([
      { en: 'give up', tr: 'vazgeçmek', example: 'She gave up smoking.' },
      { en: 'put off', tr: 'ertelemek' },
    ]);
  });
});

describe('hız', () => {
  test('600 satır hızlı ayrıştırılır', () => {
    const src = [fx('realistic-mixed.txt'), fx('mixed-direction.txt'), fx('holdout-mixed.txt'), fx('excel-tab.txt'), fx('phrasal-sb-sth.txt'), fx('dash-numbered.txt')].join('\n');
    let text = '';
    while (text.split('\n').length < 600) text += src + '\n';
    const t0 = performance.now();
    const r = parseList(text);
    const ms = performance.now() - t0;
    console.info(`${text.split('\n').length} satır: ${ms.toFixed(0)} ms, ${r.rows.length} kayıt`);
    expect(r.rows.length).toBeGreaterThan(450);
    expect(ms).toBeLessThan(1500);
  });
});
