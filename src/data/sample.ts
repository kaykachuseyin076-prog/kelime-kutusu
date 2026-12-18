// İlk açılışta "Örnek set ekle" ile eklenen küçük set.
import { addEntries, createDeck } from '../db/repo';
import type { Deck } from '../db/types';

export const SAMPLE_ENTRIES: { en: string; tr: string; example?: string }[] = [
  { en: 'give up', tr: 'vazgeçmek, bırakmak', example: 'She gave up smoking last year.' },
  { en: 'look after', tr: 'bakmak, ilgilenmek', example: 'Can you look after my cat this weekend?' },
  { en: 'put off', tr: 'ertelemek', example: "Don't put off your homework until tomorrow." },
  { en: 'get over', tr: 'atlatmak, üstesinden gelmek', example: 'It took him months to get over the flu.' },
  { en: 'run out of', tr: '(bir şeyi) tüketmek, bitirmek', example: 'We have run out of milk.' },
  { en: 'look forward to', tr: 'dört gözle beklemek', example: 'I look forward to hearing from you.' },
  { en: 'take off', tr: 'havalanmak; (giysi) çıkarmak', example: 'The plane took off on time.' },
  { en: 'come across', tr: 'rastlamak, tesadüfen bulmak', example: 'I came across an old photo yesterday.' },
  { en: 'turn down', tr: 'reddetmek; (sesi) kısmak', example: 'He turned down the job offer.' },
  { en: 'carry on', tr: 'devam etmek', example: 'Carry on with your work.' },
  { en: 'figure out', tr: 'anlamak, çözmek', example: "I can't figure out this problem." },
  { en: 'break down', tr: 'bozulmak; yıkılmak', example: 'Our car broke down on the highway.' },
  { en: 'set up', tr: 'kurmak', example: 'They set up a new company.' },
  { en: 'find out', tr: 'öğrenmek, ortaya çıkarmak', example: 'I found out the truth.' },
  { en: 'get along with', tr: 'iyi geçinmek', example: 'I get along with my roommate.' },
  { en: 'take care of', tr: 'ilgilenmek, bakmak' },
  { en: 'in spite of', tr: '-e rağmen', example: 'In spite of the rain, we went out.' },
  { en: 'as soon as possible', tr: 'en kısa zamanda' },
  { en: 'make up one’s mind', tr: 'karar vermek' },
  { en: 'on purpose', tr: 'bilerek, kasten', example: 'He broke the vase on purpose.' },
];

export async function addSampleDeck(): Promise<Deck> {
  const deck = await createDeck('Örnek: Phrasal Verbs', { description: 'Uygulamayı denemek için örnek set' });
  await addEntries(deck.id, SAMPLE_ENTRIES);
  return deck;
}
