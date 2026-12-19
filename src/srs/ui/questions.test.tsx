// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Entry } from '../../db/types';

const speak = vi.fn();
vi.mock('../../platform/tts', () => ({ speak: (...a: unknown[]) => speak(...a), stopSpeaking: vi.fn() }));
const check = vi.fn();
vi.mock('../../study/answerCheck', () => ({ checkAnswer: (...a: unknown[]) => check(...a) }));

import { TypeQuestion } from './TypeQuestion';
import { ChoiceQuestion } from './ChoiceQuestion';
import { FlipQuestion } from './FlipQuestion';

const entry = (i: number, extra: Partial<Entry> = {}): Entry => ({
  id: `e${i}`, deckId: 'd', en: `word${i}`, tr: `kelime${i}`, starred: false, order: i, createdAt: 0, updatedAt: 0, ...extra,
});
const pool = [1, 2, 3, 4, 5].map((i) => entry(i));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  speak.mockReset();
  check.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Çift dokunuş korumasını geç */
const settle = () => act(() => void vi.advanceTimersByTime(400));

describe('TypeQuestion', () => {
  it('"neredeyse" → Doğru say ile doğru sayılır', async () => {
    check.mockReturnValue({ verdict: 'almost', note: 'Küçük yazım hatası' });
    const onAnswer = vi.fn();
    render(<TypeQuestion entry={entry(1)} dir="en-tr" onAnswer={onAnswer} autoSpeak={false} speechRate={1} />);
    fireEvent.change(screen.getByLabelText('Cevap'), { target: { value: 'kelme1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kontrol et' }));
    expect(check).toHaveBeenCalledWith('kelme1', 'kelime1', 'tr');
    expect(screen.getByText('Neredeyse!')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Doğru say' }));
    expect(onAnswer).toHaveBeenCalledWith('correct');
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('yanlışta doğru cevap gösterilir; Enter ile devam → wrong', () => {
    check.mockReturnValue({ verdict: 'wrong' });
    const onAnswer = vi.fn();
    render(<TypeQuestion entry={entry(1)} dir="tr-en" onAnswer={onAnswer} autoSpeak={false} speechRate={1} />);
    const input = screen.getByLabelText('Cevap');
    fireEvent.change(input, { target: { value: 'nope' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByText('word1')).toBeTruthy();
    fireEvent.submit(input.closest('form')!);
    expect(onAnswer).toHaveBeenCalledWith('wrong');
  });

  it('doğru cevap kısa süre sonra kendiliğinden devam eder; tr-en\'de İngilizce otomatik okunur', () => {
    check.mockReturnValue({ verdict: 'correct' });
    const onAnswer = vi.fn();
    render(<TypeQuestion entry={entry(1)} dir="tr-en" onAnswer={onAnswer} autoSpeak speechRate={0.8} />);
    expect(speak).not.toHaveBeenCalled(); // önde Türkçe: cevap ele verilmez
    fireEvent.change(screen.getByLabelText('Cevap'), { target: { value: 'word1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kontrol et' }));
    expect(speak).toHaveBeenCalledWith('word1', 'en', 0.8);
    act(() => void vi.advanceTimersByTime(1200));
    expect(onAnswer).toHaveBeenCalledWith('correct');
  });

  it('Bilmiyorum → doğru cevap, devam → wrong', () => {
    const onAnswer = vi.fn();
    render(<TypeQuestion entry={entry(2)} dir="en-tr" onAnswer={onAnswer} autoSpeak={false} speechRate={1} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bilmiyorum' }));
    expect(check).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Devam' }));
    expect(onAnswer).toHaveBeenCalledWith('wrong');
  });
});

describe('ChoiceQuestion', () => {
  it('4 şık; yanlış seçimde kırmızı/yeşil ve Devam → wrong', () => {
    const onAnswer = vi.fn();
    const { container } = render(<ChoiceQuestion entry={pool[0]} dir="en-tr" pool={pool} onAnswer={onAnswer} autoSpeak={false} speechRate={1} />);
    settle();
    const opts = container.querySelectorAll('.srs-choice');
    expect(opts).toHaveLength(4);
    const wrong = Array.from(opts).find((o) => !o.textContent!.endsWith('kelime1'))!;
    fireEvent.click(wrong);
    expect(wrong.className).toContain('is-wrong');
    expect(container.querySelector('.srs-choice.is-correct')!.textContent).toContain('kelime1');
    fireEvent.click(screen.getByRole('button', { name: 'Devam' }));
    expect(onAnswer).toHaveBeenCalledWith('wrong');
  });

  it('doğru şık → kendiliğinden correct; açılır açılmaz dokunuş yok sayılır', () => {
    const onAnswer = vi.fn();
    const { container } = render(<ChoiceQuestion entry={pool[0]} dir="en-tr" pool={pool} onAnswer={onAnswer} autoSpeak={false} speechRate={1} />);
    const right = Array.from(container.querySelectorAll('.srs-choice')).find((o) => o.textContent!.endsWith('kelime1'))!;
    fireEvent.click(right); // çift dokunuş koruması
    expect(right.className).not.toContain('is-correct');
    settle();
    fireEvent.click(right);
    expect(right.className).toContain('is-correct');
    act(() => void vi.advanceTimersByTime(1000));
    expect(onAnswer).toHaveBeenCalledWith('correct');
  });

  it('havuz küçükse çevirmeli karta düşer', () => {
    render(<ChoiceQuestion entry={pool[0]} dir="en-tr" pool={[pool[0]]} onAnswer={vi.fn()} autoSpeak={false} speechRate={1} />);
    expect(screen.getByTestId('flip-question')).toBeTruthy();
  });
});

describe('FlipQuestion', () => {
  it('çevir → Bildim; intro varyantında Sonraki', () => {
    const onAnswer = vi.fn();
    render(<FlipQuestion entry={pool[0]} dir="en-tr" onAnswer={onAnswer} autoSpeak speechRate={1} />);
    expect(speak).toHaveBeenCalledWith('word1', 'en', 1); // önde İngilizce → otomatik okunur
    settle();
    expect(screen.queryByRole('button', { name: 'Bildim' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cevabı göster' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bildim' }));
    expect(onAnswer).toHaveBeenCalledWith('correct');
    cleanup();

    const next = vi.fn();
    render(<FlipQuestion entry={pool[1]} dir="tr-en" onAnswer={next} variant="intro" autoSpeak={false} speechRate={1} />);
    settle();
    fireEvent.click(screen.getByRole('button', { name: 'Çevir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sonraki' }));
    expect(next).toHaveBeenCalledWith('correct');
  });
});
