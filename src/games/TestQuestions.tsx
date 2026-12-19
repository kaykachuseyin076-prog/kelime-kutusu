// Test sorusu kartları: yazılı, çoktan seçmeli, doğru/yanlış, eşleştirme (dokun-seç).
import { useState, type KeyboardEvent } from 'react';
import { Icon } from '../ui/Icon';
import { facesFor, LANG_LABEL } from '../study/cardFaces';
import { QTYPE_LABEL, type Answers, type ChoiceQ, type MatchQ, type Question, type TfQ, type WrittenQ } from './testGen';

const LETTERS = 'ABCDEFGH';

interface Props {
  q: Question;
  num: number;
  total: number;
  answers: Answers;
  onChange: (a: Answers) => void;
  /** Şıklı / D-Y sorusu ilk kez cevaplandı */
  onAnswered: () => void;
}

function termClass(text: string) {
  const n = text.length;
  return n > 40 ? 'tq-term xs' : n > 22 ? 'tq-term s' : 'tq-term';
}

export function QuestionCard(props: Props) {
  const { q, num, total } = props;
  const numLabel = q.kind === 'match' ? `${num}–${num + q.entries.length - 1} / ${total}` : `${num} / ${total}`;
  return (
    <section className="card tq" id={`tq-${q.id}`} data-testid="test-q" data-kind={q.kind}>
      <div className="tq-head">
        <span className="tq-num">{numLabel}</span>
        <span className="tq-kind">{QTYPE_LABEL[q.kind]}</span>
      </div>
      {q.kind === 'written' && <Written {...props} q={q} />}
      {q.kind === 'choice' && <Choice {...props} q={q} />}
      {q.kind === 'tf' && <TrueFalse {...props} q={q} />}
      {q.kind === 'match' && <Match {...props} q={q} />}
    </section>
  );
}

function Prompt({ text, lang }: { text: string; lang: 'en' | 'tr' }) {
  return (
    <>
      <div className="tq-lang">{LANG_LABEL[lang]}</div>
      <div className={termClass(text)} lang={lang}>{text}</div>
    </>
  );
}

function Written({ q, answers, onChange }: Props & { q: WrittenQ }) {
  const f = facesFor(q.entry, q.dir);
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.tq-input'));
    const next = inputs[inputs.indexOf(e.currentTarget) + 1];
    if (next) next.focus();
    else e.currentTarget.blur();
  };
  return (
    <>
      <Prompt text={f.front} lang={f.frontLang} />
      <input
        className="input tq-input"
        value={answers.written[q.id] ?? ''}
        onChange={(e) => onChange({ ...answers, written: { ...answers.written, [q.id]: e.target.value } })}
        onKeyDown={onKey}
        placeholder={f.backLang === 'tr' ? 'Türkçesini yaz' : 'İngilizcesini yaz'}
        lang={f.backLang}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="next"
        aria-label="Cevap"
      />
    </>
  );
}

function Choice({ q, answers, onChange, onAnswered }: Props & { q: ChoiceQ }) {
  const f = facesFor(q.entry, q.dir);
  const picked = answers.choice[q.id];
  return (
    <>
      <Prompt text={f.front} lang={f.frontLang} />
      <div className="tq-choices">
        {q.choices.map((c, i) => (
          <button
            key={c}
            type="button"
            className={`tq-choice ${picked === c ? 'on' : ''}`}
            aria-pressed={picked === c}
            onClick={() => {
              onChange({ ...answers, choice: { ...answers.choice, [q.id]: c } });
              if (picked == null) onAnswered();
            }}
          >
            <span className="tq-letter">{LETTERS[i]}</span>
            <span className="grow" lang={f.backLang}>{c}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function TrueFalse({ q, answers, onChange, onAnswered }: Props & { q: TfQ }) {
  const f = facesFor(q.entry, q.dir);
  const v = answers.tf[q.id];
  const set = (b: boolean) => {
    onChange({ ...answers, tf: { ...answers.tf, [q.id]: b } });
    if (v == null) onAnswered();
  };
  return (
    <>
      <div className="tq-tf">
        <div className="tq-tf-side">
          <div className="tq-lang">{LANG_LABEL[f.frontLang]}</div>
          <div className={termClass(f.front)}>{f.front}</div>
        </div>
        <div className="tq-tf-eq" aria-hidden>=</div>
        <div className="tq-tf-side">
          <div className="tq-lang">{LANG_LABEL[f.backLang]}</div>
          <div className={`${termClass(q.shown)} tq-shown`}>{q.shown}</div>
        </div>
      </div>
      <div className="tq-tf-btns">
        <button type="button" className={`tq-choice tq-tf-btn ${v === true ? 'on' : ''}`} aria-pressed={v === true} onClick={() => set(true)}>
          <Icon name="check" /> Doğru
        </button>
        <button type="button" className={`tq-choice tq-tf-btn ${v === false ? 'on' : ''}`} aria-pressed={v === false} onClick={() => set(false)}>
          <Icon name="x" /> Yanlış
        </button>
      </div>
    </>
  );
}

/** Eşleştirme: bir kelimeye dokun (ya da sıradakine otomatik), sonra anlamına dokun. */
function Match({ q, answers, onChange }: Props & { q: MatchQ }) {
  const picks = answers.match[q.id] ?? {};
  const firstEmpty = (p: Record<string, number>, after = -1) => {
    const ids = q.entries.map((e) => e.id);
    for (let k = 1; k <= ids.length; k++) {
      const id = ids[(after + k) % ids.length];
      if (p[id] == null) return id;
    }
    return null;
  };
  const [active, setActive] = useState<string | null>(() => firstEmpty(picks));
  const usedBy = new Map<number, string>();
  for (const [id, idx] of Object.entries(picks)) usedBy.set(idx, id);
  const f0 = facesFor(q.entries[0], q.dir);

  const assign = (idx: number) => {
    const target = active ?? firstEmpty(picks);
    if (!target) return;
    const next = { ...picks };
    const prevOwner = usedBy.get(idx);
    if (prevOwner && prevOwner !== target) delete next[prevOwner];
    if (next[target] === idx) delete next[target];
    else next[target] = idx;
    onChange({ ...answers, match: { ...answers.match, [q.id]: next } });
    setActive(firstEmpty(next, q.entries.findIndex((e) => e.id === target)));
  };

  return (
    <>
      <div className="tq-instr">
        Bir kelimeye, sonra anlamına dokun · <span className="faint">{LANG_LABEL[f0.frontLang]} → {LANG_LABEL[f0.backLang]}</span>
      </div>
      <div className="tq-m-terms">
        {q.entries.map((e, i) => {
          const f = facesFor(e, q.dir);
          const idx = picks[e.id];
          return (
            <button
              key={e.id}
              type="button"
              className={`tq-m-term ${active === e.id ? 'active' : ''} ${idx != null ? 'filled' : ''}`}
              onClick={() => setActive(active === e.id ? null : e.id)}
              data-testid="match-term"
            >
              <span className="tq-m-num">{i + 1}</span>
              <span className="grow">
                <span className="tq-m-front" lang={f.frontLang}>{f.front}</span>
                <span className={`tq-m-slot ${idx != null ? 'set' : ''}`}>
                  {idx != null ? (
                    <>
                      <b>{LETTERS[idx]}</b> {q.options[idx]}
                    </>
                  ) : active === e.id ? (
                    'Aşağıdan anlamını seç'
                  ) : (
                    'Anlamı seçilmedi'
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="tq-m-options">
        {q.options.map((o, idx) => {
          const owner = usedBy.get(idx);
          const ownerNum = owner ? q.entries.findIndex((e) => e.id === owner) + 1 : 0;
          return (
            <button
              key={idx}
              type="button"
              className={`tq-choice tq-m-opt ${owner ? 'used' : ''} ${owner && owner === active ? 'on' : ''}`}
              onClick={() => assign(idx)}
              data-testid="match-option"
            >
              <span className="tq-letter">{LETTERS[idx]}</span>
              <span className="grow" lang={f0.backLang}>{o}</span>
              {owner && <span className="tq-m-owner">{ownerNum}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}
