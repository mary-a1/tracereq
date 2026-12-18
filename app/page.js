'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { verifyExtraction } from '../lib/verify.js';
import { SAMPLES } from '../lib/samples.js';
import { toJiraCsv, toMarkdown, toEmail, parseMeta, download } from '../lib/exporters.js';

const MAX_CHARS = 12000;

const STATUS = {
  supported: { label: 'Supported', hint: 'Exact quote found in the notes' },
  partial: { label: 'Close match', hint: 'Paraphrased. Closest sentence highlighted' },
  assumed: { label: 'Assumption', hint: 'Model says this is its own inference' },
  unverified: { label: 'Unverified', hint: 'Cited quote does not exist in the notes' },
  edited: { label: 'Reviewer edited', hint: 'Changed by a person after review' }
};

const TABS = [
  { id: 'story', label: 'User stories', prompt: 'Will the team build this, and can QA test it? Approve it for the backlog, edit the criteria until they are specific, or reject it.' },
  { id: 'conflict', label: 'Conflicts', prompt: 'Is this disagreement still open? If it was settled, mark it resolved and write the decision. If not, keep it open and name who settles it.' },
  { id: 'question', label: 'Open questions', prompt: 'Does someone need to answer this? If you know the answer, record it. If not, assign a follow-up owner and a date.' },
  { id: 'assumption', label: 'Assumptions', prompt: 'Nobody said these out loud. The model inferred them. Confirm the true ones, assign someone to check the unclear ones, and reject the wrong ones.' },
  { id: 'gaps', label: 'NFR gaps', prompt: 'Does each missing area matter for this change? Mark it as needing attention, or as not relevant so the decision is on record.' }
];

// Review actions per item type. "fields" opens a small form before saving.
const ACTIONS = {
  story: [
    { status: 'approved', label: 'Approve', positive: true },
    { status: 'rejected', label: 'Reject', danger: true }
  ],
  conflict: [
    { status: 'resolved', label: 'Mark resolved', positive: true, fields: ['note'], noteLabel: 'What was decided?' },
    { status: 'open', label: 'Keep open', fields: ['owner', 'due'], ownerLabel: 'Who settles it?' },
    { status: 'rejected', label: 'Not a conflict', danger: true }
  ],
  question: [
    { status: 'answered', label: 'Answered', positive: true, fields: ['note'], noteLabel: 'Answer' },
    { status: 'followup', label: 'Follow up', fields: ['owner', 'due'], ownerLabel: 'Who answers it?' },
    { status: 'rejected', label: 'Not needed', danger: true }
  ],
  assumption: [
    { status: 'confirmed', label: 'Confirm', positive: true },
    { status: 'check', label: 'Needs checking', fields: ['owner', 'due'], ownerLabel: 'Who confirms it?' },
    { status: 'rejected', label: 'Wrong', danger: true }
  ]
};

const DECISION_LABEL = {
  approved: 'Approved',
  rejected: 'Rejected',
  resolved: 'Resolved',
  open: 'Open',
  answered: 'Answered',
  followup: 'Follow up',
  confirmed: 'Confirmed',
  check: 'To confirm'
};

function buildSegments(text, ranges) {
  const points = new Set([0, text.length]);
  ranges.forEach((r) => {
    points.add(r.start);
    points.add(r.end);
  });
  const sorted = [...points].sort((a, b) => a - b);
  const segs = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const s = sorted[i];
    const e = sorted[i + 1];
    if (e <= s) continue;
    segs.push({ key: s, text: text.slice(s, e), covering: ranges.filter((r) => r.start <= s && r.end >= e) });
  }
  return segs;
}

function Badge({ status }) {
  const s = STATUS[status] || STATUS.unverified;
  return (
    <span className={`badge badge-${status}`} title={s.hint}>
      <span className="dot" aria-hidden="true" />
      {s.label}
    </span>
  );
}

function ReviewForm({ action, form, setForm, onSave, onCancel }) {
  return (
    <div className="review-form" onClick={(e) => e.stopPropagation()}>
      {action.fields.includes('note') && (
        <label>
          {action.noteLabel}
          <textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} autoFocus />
        </label>
      )}
      {action.fields.includes('owner') && (
        <div className="two">
          <label>
            {action.ownerLabel || 'Owner'}
            <input value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} placeholder="Name" autoFocus />
          </label>
          <label>
            Due
            <input value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} placeholder="e.g. Wednesday" />
          </label>
        </div>
      )}
      <div className="row">
        <button className="btn small primary" onClick={onSave}>Save</button>
        <button className="btn small ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export default function Home() {
  const [notes, setNotes] = useState('');
  const [sampleId, setSampleId] = useState(null);
  const [phase, setPhase] = useState('input'); // input | loading | results
  const [loadingStep, setLoadingStep] = useState('');
  const [error, setError] = useState('');
  const [run, setRun] = useState(null);
  const [tab, setTab] = useState('story');
  const [activeId, setActiveId] = useState(null);
  const [review, setReview] = useState({});
  const [gapReview, setGapReview] = useState({});
  const [edits, setEdits] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ text: '', criteria: '' });
  const [form, setForm] = useState(null); // { id, status, note, owner, due }
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState(null);
  const [copied, setCopied] = useState(false);
  const notesRef = useRef(null);

  const sample = SAMPLES.find((s) => s.id === sampleId);
  const sampleUnchanged = sample && sample.notes === notes;

  function loadSample(s) {
    setSampleId(s.id);
    setNotes(s.notes);
    setError('');
  }

  function finish(source, extraction, modelInfo) {
    const t0 = performance.now();
    const result = verifyExtraction(notes, extraction);
    const verifyMs = performance.now() - t0;
    const meta = parseMeta(notes);
    setRun({ source, extraction, result, modelInfo, verifyMs, notes, attendees: meta.attendees });
    setTitle(meta.title);
    setReview({});
    setGapReview({});
    setEdits({});
    setEditingId(null);
    setForm(null);
    setActiveId(null);
    setEmail(null);
    setTab('story');
    setPhase('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function runDemo() {
    setPhase('loading');
    setLoadingStep('Verifying the prepared draft against the notes');
    await new Promise((r) => setTimeout(r, 650));
    finish('demo', sample.demoExtraction, null);
  }

  async function runLive() {
    setError('');
    setPhase('loading');
    setLoadingStep('Step 1 of 2: the AI is drafting requirements');
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notes })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong.');
      setLoadingStep('Step 2 of 2: code is checking every item against the notes');
      await new Promise((r) => setTimeout(r, 300));
      finish('live', data.extraction, { provider: data.provider, model: data.model, ms: data.ms });
    } catch (e) {
      setError(e.message);
      setPhase('input');
    }
  }

  const items = useMemo(() => {
    if (!run) return [];
    return run.result.items.map((it) => {
      const e = edits[it.id];
      return e ? { ...it, text: e.text, criteria: e.criteria, reviewStatus: 'edited' } : it;
    });
  }, [run, edits]);

  const ranges = useMemo(() => {
    const out = [];
    items.forEach((it) =>
      it.quotes.forEach((q) => {
        if (q.range) out.push({ start: q.range[0], end: q.range[1], id: it.id, status: q.status });
      })
    );
    return out;
  }, [items]);

  const segments = useMemo(() => (run ? buildSegments(run.notes, ranges) : []), [run, ranges]);

  useEffect(() => {
    if (!activeId || !notesRef.current) return;
    const el = notesRef.current.querySelector('mark.active');
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeId]);

  // An unverified item can't be accepted until a person edits it.
  const blocked = (it, action) => action.positive && it.status === 'unverified' && it.reviewStatus !== 'edited';

  function choose(it, action) {
    const current = review[it.id];
    if (current?.status === action.status && !action.fields) {
      setReview((r) => ({ ...r, [it.id]: undefined }));
      return;
    }
    if (action.fields) {
      setForm({ id: it.id, status: action.status, note: current?.note || '', owner: current?.owner || '', due: current?.due || '' });
      return;
    }
    setReview((r) => ({ ...r, [it.id]: { status: action.status } }));
    setForm(null);
  }

  function saveForm() {
    const { id, ...rest } = form;
    setReview((r) => ({ ...r, [id]: rest }));
    setForm(null);
  }

  function approveAllClean() {
    const next = { ...review };
    items.forEach((it) => {
      if (it.kind === 'story' && it.status === 'supported' && it.vague.length === 0 && !next[it.id]) next[it.id] = { status: 'approved' };
    });
    setReview(next);
  }

  function startEdit(it) {
    setEditingId(it.id);
    setForm(null);
    setDraft({ text: it.text, criteria: it.criteria.join('\n') });
  }

  function saveEdit(id) {
    setEdits((e) => ({
      ...e,
      [id]: { text: draft.text.trim(), criteria: draft.criteria.split('\n').map((l) => l.trim()).filter(Boolean) }
    }));
    setEditingId(null);
  }

  function selectFromNotes(id) {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    setActiveId(id);
    setTab(it.kind);
    setTimeout(() => document.getElementById(`card-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  }

  const openGaps = run ? run.result.gaps.filter((g) => g.status !== 'covered') : [];
  const reviewedCount = items.filter((it) => review[it.id]?.status).length + openGaps.filter((g) => gapReview[g.area]?.status).length;
  const totalCount = items.length + openGaps.length;
  const tabTotal = (id) => (id === 'gaps' ? openGaps.length : items.filter((it) => it.kind === id).length);
  const tabDone = (id) =>
    id === 'gaps' ? openGaps.filter((g) => gapReview[g.area]?.status).length : items.filter((it) => it.kind === id && review[it.id]?.status).length;
  const visible = items.filter((it) => it.kind === tab);
  const approvedStories = items.filter((it) => it.kind === 'story' && review[it.id]?.status === 'approved').length;
  const s = run?.result.summary;
  const exportArgs = { title, attendees: run?.attendees || [], items, review, gaps: run?.result.gaps || [], gapReview };
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'recap';

  function nextTab() {
    const i = TABS.findIndex((t) => t.id === tab);
    if (i < TABS.length - 1) setTab(TABS[i + 1].id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(`Subject: ${email.subject}\n\n${email.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => setPhase('input')} aria-label="TraceReq home">
          <span className="logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          TraceReq
        </button>
        <nav className="byline">
          Built by{' '}
          <a href="https://www.linkedin.com/in/maryanali-" target="_blank" rel="noreferrer">Maryan Ali</a>
          <span className="sep">·</span>
          <a href="https://maryan-portfolio.vercel.app" target="_blank" rel="noreferrer">Portfolio</a>
        </nav>
      </header>

      {phase !== 'results' && (
        <main className="intro">
          <section className="hero">
            <p className="eyebrow">AI requirements assistant with built-in verification</p>
            <h1>Requirements with receipts.</h1>
            <p className="lede">
              Paste a meeting transcript. AI drafts the requirements. Code checks every item against what people actually said. You review it and leave with a recap, action items and a follow-up email.
            </p>
            <ol className="steps">
              <li><span>1</span><div><strong>AI drafts</strong><p>Stories, conflicts, open questions and assumptions, each with a cited quote.</p></div></li>
              <li><span>2</span><div><strong>Code verifies</strong><p>Every quote is matched against the notes. Invented sources get caught, not trusted.</p></div></li>
              <li><span>3</span><div><strong>You review and send</strong><p>Resolve, assign and approve with the source highlighted. Export a recap, Jira tickets and a follow-up email.</p></div></li>
            </ol>
          </section>

          <section className="card input-card" aria-busy={phase === 'loading'}>
            <div className="samples">
              <span className="label">Try a sample</span>
              {SAMPLES.map((sm) => (
                <button key={sm.id} className={`chip ${sampleId === sm.id && sampleUnchanged ? 'on' : ''}`} onClick={() => loadSample(sm)} title={sm.blurb}>
                  {sm.title}
                </button>
              ))}
            </div>
            <label htmlFor="notes" className="sr-only">Meeting notes or transcript</label>
            <textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, MAX_CHARS))}
              placeholder={'Paste meeting notes or a transcript.\n\nTips: put the meeting name on the first line and an "Attendees:" line under it.\nUse speaker names, for example\nDana (Product): We want the bot to use the preferred name.'}
              spellCheck={false}
            />
            <div className="input-meta">
              <span>Use fictional or public text only. Notes go to the AI provider for this one request and are not stored.</span>
              <span>{notes.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}</span>
            </div>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions">
              {sampleUnchanged && (
                <button className="btn ghost" onClick={runDemo} disabled={phase === 'loading'}>
                  View prepared demo <small>free, no AI call</small>
                </button>
              )}
              <button className="btn primary" onClick={runLive} disabled={phase === 'loading' || notes.trim().length < 80}>
                Analyze with AI
              </button>
            </div>
            {phase === 'loading' && (
              <div className="loading">
                <span className="spinner" aria-hidden="true" />
                {loadingStep}
              </div>
            )}
          </section>
        </main>
      )}

      {phase === 'results' && run && (
        <main className="results">
          <div className="title-row">
            <label className="sr-only" htmlFor="title">Meeting title</label>
            <input id="title" className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} />
            {run.attendees.length > 0 && <span className="attendees">{run.attendees.join(', ')}</span>}
          </div>

          {run.source === 'demo' ? (
            <div className="banner">
              <strong>Prepared demo.</strong> This draft was written ahead of time and includes planted mistakes: an invented feature with a fake quote and a paraphrased quote. The verification you see is running live in your browser.
            </div>
          ) : (
            <div className="banner live">
              <strong>Live run.</strong> Drafted by {run.modelInfo?.model} in {(run.modelInfo?.ms / 1000).toFixed(1)}s. Verified in code in {run.verifyMs.toFixed(1)}ms.
            </div>
          )}

          <section className="stats" aria-label="Verification summary">
            <div className="stat hero-stat">
              <span className="num">{s.traceable}%</span>
              <span className="cap">traceable to the notes</span>
            </div>
            <div className="stat"><span className="num ok">{s.supported}</span><span className="cap">supported</span></div>
            <div className="stat"><span className="num warn">{s.partial}</span><span className="cap">close match</span></div>
            <div className="stat"><span className="num info">{s.assumed}</span><span className="cap">assumptions</span></div>
            <div className="stat"><span className="num bad">{s.unverified}</span><span className="cap">unverified</span></div>
            <div className="stat"><span className="num">{s.vagueFlags}</span><span className="cap">vague terms</span></div>
            <div className="stat"><span className="num">{s.gapsOpen}</span><span className="cap">NFR gaps</span></div>
          </section>

          <div className="workspace">
            <aside className="card notes-panel">
              <div className="panel-head">
                <h2>Source notes</h2>
                <span className="legend"><i className="lg-supported" />exact <i className="lg-partial" />close</span>
              </div>
              <div className="notes-body" ref={notesRef}>
                {segments.map((seg) =>
                  seg.covering.length ? (
                    <mark
                      key={seg.key}
                      className={`hl hl-${seg.covering[0].status} ${seg.covering.some((r) => r.id === activeId) ? 'active' : ''}`}
                      onClick={() => selectFromNotes(seg.covering[0].id)}
                      title="Click to see the item built from this text"
                    >
                      {seg.text}
                    </mark>
                  ) : (
                    <span key={seg.key}>{seg.text}</span>
                  )
                )}
              </div>
            </aside>

            <section className="review">
              <div className="tabs" role="tablist">
                {TABS.map((t) => {
                  const total = tabTotal(t.id);
                  const done = tabDone(t.id);
                  return (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} className={`${tab === t.id ? 'on' : ''} ${total && done === total ? 'done' : ''}`} onClick={() => setTab(t.id)}>
                      {t.label} <span className="count">{total && done === total ? '✓' : `${done}/${total}`}</span>
                    </button>
                  );
                })}
              </div>

              <div className="prompt">
                <p>{TABS.find((t) => t.id === tab).prompt}</p>
                {tab === 'story' && (
                  <button className="link" onClick={approveAllClean}>Approve all clean, supported stories</button>
                )}
              </div>

              {tab === 'gaps' ? (
                <div className="gaps">
                  {run.result.gaps.map((g) => {
                    const gr = gapReview[g.area];
                    const editingGap = form?.id === `gap:${g.area}`;
                    return (
                      <div key={g.area} className={`gap ${gr?.status ? 'reviewed' : ''}`}>
                        <div className="gap-main">
                          <span className="gap-area">{g.area}</span>
                          <span className={`pill pill-${g.status}`}>
                            {g.status === 'covered' ? 'Covered' : g.status === 'notes_only' ? 'In notes only' : 'Missing'}
                          </span>
                          <span className="gap-note">
                            {gr?.status === 'attention'
                              ? `Needs attention${gr.owner ? `. Owner: ${gr.owner}` : ''}${gr.due ? `, by ${gr.due}` : ''}`
                              : gr?.status === 'na'
                                ? 'Marked not relevant to this change.'
                                : g.note}
                          </span>
                          {g.status !== 'covered' && (
                            <div className="gap-actions">
                              <button
                                className={`btn small ${gr?.status === 'attention' ? 'primary' : 'ghost'}`}
                                onClick={() => setForm({ id: `gap:${g.area}`, status: 'attention', owner: gr?.owner || '', due: gr?.due || '', note: '' })}
                              >
                                Needs attention
                              </button>
                              <button
                                className={`btn small ${gr?.status === 'na' ? 'primary' : 'ghost'}`}
                                onClick={() => {
                                  setGapReview((x) => ({ ...x, [g.area]: gr?.status === 'na' ? undefined : { status: 'na' } }));
                                  setForm(null);
                                }}
                              >
                                Not relevant
                              </button>
                            </div>
                          )}
                        </div>
                        {editingGap && (
                          <ReviewForm
                            action={{ fields: ['owner', 'due'], ownerLabel: 'Who defines these requirements?' }}
                            form={form}
                            setForm={setForm}
                            onSave={() => {
                              setGapReview((x) => ({ ...x, [g.area]: { status: 'attention', owner: form.owner, due: form.due } }));
                              setForm(null);
                            }}
                            onCancel={() => setForm(null)}
                          />
                        )}
                      </div>
                    );
                  })}
                  {run.result.vagueInNotes.length > 0 && (
                    <div className="vague-notes">
                      <h3>Untestable words in the source notes</h3>
                      <p className="muted">If one of these describes a requirement, it needs a number or a definition. Some will just be casual speech, which you can ignore.</p>
                      <div>{run.result.vagueInNotes.map((v) => <span key={v} className="vchip">{v}</span>)}</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="cards">
                  {visible.length === 0 && <p className="muted empty">Nothing to review here.</p>}
                  {visible.map((it) => {
                    const rv = review[it.id];
                    const shown = it.reviewStatus || it.status;
                    const formAction = form?.id === it.id ? ACTIONS[it.kind].find((a) => a.status === form.status) : null;
                    return (
                      <article
                        key={it.id}
                        id={`card-${it.id}`}
                        className={`item ${activeId === it.id ? 'active' : ''} ${rv?.status === 'rejected' ? 'rejected' : ''} ${rv?.status ? 'reviewed' : ''} st-${it.status}`}
                        onClick={() => setActiveId(it.id)}
                      >
                        <div className="item-head">
                          <Badge status={shown} />
                          {it.vague.map((v) => (
                            <span key={v} className="vchip" title="Untestable word. Replace with a number or definition.">vague: {v}</span>
                          ))}
                          {rv?.status && (
                            <span className={`decision d-${rv.status}`}>
                              {DECISION_LABEL[rv.status]}
                              {rv.owner ? `: ${rv.owner}` : ''}
                              {rv.due ? `, ${rv.due}` : ''}
                            </span>
                          )}
                        </div>

                        {editingId === it.id ? (
                          <div className="editor" onClick={(e) => e.stopPropagation()}>
                            <label>Item<textarea value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} rows={2} /></label>
                            {it.kind === 'story' && (
                              <label>Acceptance criteria, one per line<textarea value={draft.criteria} onChange={(e) => setDraft({ ...draft, criteria: e.target.value })} rows={4} /></label>
                            )}
                            <div className="row">
                              <button className="btn small primary" onClick={() => saveEdit(it.id)}>Save edit</button>
                              <button className="btn small ghost" onClick={() => setEditingId(null)}>Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="item-text">{it.text}</p>
                            {it.criteria.length > 0 && (
                              <ul className="criteria">
                                {it.criteria.map((c, i) => <li key={i}>{c}</li>)}
                              </ul>
                            )}
                            {rv?.note && (
                              <p className="review-note">
                                <strong>{rv.status === 'resolved' ? 'Decision: ' : 'Answer: '}</strong>
                                {rv.note}
                              </p>
                            )}
                          </>
                        )}

                        <div className="sources">
                          {it.quotes.map((q, i) => (
                            <div key={i} className={`source src-${q.status}`}>
                              {q.speaker && <span className="speaker">{q.speaker}</span>}
                              {q.quote ? <q>{q.quote}</q> : <em>No source quote</em>}
                              <span className="check">{q.note}</span>
                              {q.status === 'unverified' && q.closest && q.score > 0.3 && (
                                <span className="check">Nearest sentence: &ldquo;{q.closest}&rdquo;</span>
                              )}
                            </div>
                          ))}
                        </div>

                        {formAction && (
                          <ReviewForm action={formAction} form={form} setForm={setForm} onSave={saveForm} onCancel={() => setForm(null)} />
                        )}

                        <div className="item-actions" onClick={(e) => e.stopPropagation()}>
                          {ACTIONS[it.kind].map((a) => (
                            <button
                              key={a.status}
                              className={`btn small ${rv?.status === a.status ? (a.danger ? 'danger on' : 'primary') : 'ghost'} ${a.danger ? 'danger' : ''}`}
                              onClick={() => choose(it, a)}
                              disabled={blocked(it, a)}
                              title={blocked(it, a) ? 'No source was found. Edit the item to confirm it first.' : ''}
                            >
                              {a.label}
                            </button>
                          ))}
                          <button className="btn small ghost" onClick={() => startEdit(it)}>Edit</button>
                          {it.status === 'unverified' && it.reviewStatus !== 'edited' && <span className="hint">No source found. Edit before accepting.</span>}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {tab !== 'gaps' && tabTotal(tab) > 0 && tabDone(tab) === tabTotal(tab) && (
                <div className="tab-done">
                  All {TABS.find((t) => t.id === tab).label.toLowerCase()} reviewed.
                  <button className="link" onClick={nextTab}>Next: {TABS[TABS.findIndex((t) => t.id === tab) + 1]?.label}</button>
                </div>
              )}

              <details className="raw">
                <summary>View the raw model output</summary>
                <pre>{JSON.stringify(run.extraction, null, 2)}</pre>
              </details>
            </section>
          </div>

          <footer className="exportbar">
            <div className="progress-wrap">
              <span>
                <strong>{reviewedCount}</strong> of {totalCount} reviewed
              </span>
              <div className="progress" aria-hidden="true"><div style={{ width: `${totalCount ? (reviewedCount / totalCount) * 100 : 0}%` }} /></div>
            </div>
            <div className="row">
              <button className="btn ghost" onClick={() => setPhase('input')}>New notes</button>
              <button className="btn ghost" onClick={() => download(`${slug}-recap.md`, toMarkdown(exportArgs), 'text/markdown')} disabled={!reviewedCount}>
                Recap (Markdown)
              </button>
              <button className="btn ghost" onClick={() => download(`${slug}-jira.csv`, toJiraCsv(items, review), 'text/csv')} disabled={!approvedStories}>
                Jira CSV ({approvedStories})
              </button>
              <button className="btn primary" onClick={() => setEmail(toEmail(exportArgs))} disabled={!reviewedCount}>
                Draft follow-up email
              </button>
            </div>
          </footer>

          {email && (
            <div className="modal-back" onClick={() => setEmail(null)}>
              <div className="modal card" role="dialog" aria-label="Follow-up email" onClick={(e) => e.stopPropagation()}>
                <div className="modal-head">
                  <h2>Follow-up email</h2>
                  <button className="link" onClick={() => setEmail(null)}>Close</button>
                </div>
                <p className="muted">Built from your review, with no AI call. Edit anything before you send it.</p>
                <label>
                  Subject
                  <input value={email.subject} onChange={(e) => setEmail({ ...email, subject: e.target.value })} />
                </label>
                <label>
                  Message
                  <textarea rows={16} value={email.body} onChange={(e) => setEmail({ ...email, body: e.target.value })} />
                </label>
                <div className="row end">
                  <a className="btn ghost" href={`mailto:?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.body)}`}>
                    Open in email app
                  </a>
                  <button className="btn primary" onClick={copyEmail}>{copied ? 'Copied' : 'Copy email'}</button>
                </div>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}