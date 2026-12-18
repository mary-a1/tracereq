// Turns a reviewed run into the things people actually send:
// a meeting recap (Markdown), a Jira CSV, and a follow-up email.
// No AI is used here. Everything comes from the reviewer's decisions.

export const STATUS_LABEL = {
  supported: 'Supported',
  partial: 'Close match',
  assumed: 'Assumption',
  unverified: 'Unverified',
  edited: 'Reviewer edited'
};

// Pull a title and attendee list from the top of the notes.
export function parseMeta(notes = '') {
  const lines = String(notes).split('\n').map((l) => l.trim()).filter(Boolean);
  let title = lines[0] || 'Meeting recap';
  const prefix = title.match(/^(call notes|meeting notes|notes|kickoff|working session|sync|transcript)\s*:\s*(.+)$/i);
  if (prefix) title = prefix[2];
  // A first line like "Maya: Hey Sam..." is dialogue, not a title.
  const isSpeech = !prefix && /^[A-Z][\w .'-]{0,30}(\([^)]*\))?:\s/.test(title) && title.split(' ').length > 5;
  if (isSpeech || /^attendees\s*:/i.test(title) || title.length > 90) title = 'Meeting recap';
  const att = String(notes).match(/^\s*attendees\s*:\s*(.+)$/im);
  const attendees = att ? att[1].split(',').map((a) => a.trim()).filter(Boolean) : [];
  return { title, attendees };
}

const firstName = (person = '') => person.split(/[\s(]/)[0];
const due = (d) => (d ? ` (by ${d})` : '');
const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

// Group reviewed items into the sections a recap needs.
export function buildRecap({ items, review, gaps, gapReview }) {
  const r = (it) => review[it.id] || {};
  const is = (kind, status) => items.filter((it) => it.kind === kind && r(it).status === status);

  const decisions = is('conflict', 'resolved').map((it) => ({ text: r(it).note || it.text, item: it }));
  const stories = is('story', 'approved');
  const answered = is('question', 'answered').map((it) => ({ q: it.text, a: r(it).note || '', item: it }));
  const confirmed = is('assumption', 'confirmed');

  const actions = [
    ...is('question', 'followup').map((it) => ({ owner: r(it).owner, action: it.text, due: r(it).due, item: it })),
    ...is('conflict', 'open').map((it) => ({ owner: r(it).owner, action: `Resolve: ${it.text}`, due: r(it).due, item: it })),
    ...is('assumption', 'check').map((it) => ({ owner: r(it).owner, action: `Confirm: ${it.text}`, due: r(it).due, item: it })),
    ...gaps
      .filter((g) => gapReview[g.area]?.status === 'attention')
      .map((g) => ({ owner: gapReview[g.area].owner, action: `Define ${g.area.toLowerCase()} requirements`, due: gapReview[g.area].due }))
  ].map((a) => ({ ...a, owner: a.owner || 'Unassigned' }));

  const openConflicts = is('conflict', 'open');
  const nfr = {
    attention: gaps.filter((g) => gapReview[g.area]?.status === 'attention').map((g) => g.area),
    notRelevant: gaps.filter((g) => gapReview[g.area]?.status === 'na').map((g) => g.area),
    covered: gaps.filter((g) => g.status === 'covered').map((g) => g.area),
    unreviewed: gaps.filter((g) => g.status !== 'covered' && !gapReview[g.area]?.status).map((g) => g.area)
  };

  return { decisions, stories, answered, confirmed, actions, openConflicts, nfr };
}

export function toMarkdown({ title, attendees, items, review, gaps, gapReview }) {
  const rc = buildRecap({ items, review, gaps, gapReview });
  const date = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const out = [`# ${title}`, ''];
  out.push(`**Meeting recap** | ${date}${attendees.length ? ` | Attendees: ${attendees.join(', ')}` : ''}`, '');
  out.push('Prepared with TraceReq. Every item was checked against the meeting notes and reviewed by a person. Source quotes are in the Traceability section at the end.', '');

  // Number every item that has a source, for the appendix.
  const refs = [];
  const ref = (it) => {
    if (!it || !it.quotes.some((q) => q.quote)) return '';
    refs.push(it);
    return ` [S${refs.length}]`;
  };

  if (rc.decisions.length) {
    out.push('## Decisions', '');
    rc.decisions.forEach((d) => out.push(`- ${d.text}${ref(d.item)}`));
    out.push('');
  }

  if (rc.actions.length) {
    out.push('## Action items', '', '| Owner | Action | Due |', '| --- | --- | --- |');
    rc.actions.forEach((a) => out.push(`| ${cell(a.owner)} | ${cell(a.action)}${a.item ? ref(a.item) : ''} | ${cell(a.due || 'TBD')} |`));
    out.push('');
  }

  if (rc.stories.length) {
    out.push('## Requirements', '');
    rc.stories.forEach((s, i) => {
      out.push(`### ${i + 1}. ${s.text}${ref(s)}`, '');
      if (s.criteria.length) {
        out.push('Acceptance criteria:', '');
        s.criteria.forEach((c) => out.push(`- ${c}`));
        out.push('');
      }
    });
  }

  if (rc.answered.length) {
    out.push('## Questions answered', '');
    rc.answered.forEach((a) => out.push(`- **${a.q}**${ref(a.item)}`, `  ${a.a || 'Answered in review.'}`));
    out.push('');
  }

  if (rc.confirmed.length) {
    out.push('## Confirmed assumptions', '');
    rc.confirmed.forEach((c) => out.push(`- ${c.text}${ref(c)}`));
    out.push('');
  }

  out.push('## Non-functional review', '');
  if (rc.nfr.attention.length) out.push(`- **Needs attention:** ${rc.nfr.attention.join(', ')}`);
  if (rc.nfr.covered.length) out.push(`- **Covered by requirements:** ${rc.nfr.covered.join(', ')}`);
  if (rc.nfr.notRelevant.length) out.push(`- **Not relevant to this change:** ${rc.nfr.notRelevant.join(', ')}`);
  if (rc.nfr.unreviewed.length) out.push(`- **Not yet reviewed:** ${rc.nfr.unreviewed.join(', ')}`);
  out.push('');

  if (refs.length) {
    out.push('## Traceability', '', '| Ref | Source quote from the notes | Check |', '| --- | --- | --- |');
    refs.forEach((it, i) => {
      const qs = it.quotes.filter((q) => q.quote);
      const quote = qs.map((q) => `${q.speaker ? `${q.speaker}: ` : ''}"${q.quote}"`).join(' / ');
      const check = it.reviewStatus === 'edited' ? `${STATUS_LABEL[it.status]}, then reviewer edited` : STATUS_LABEL[it.status];
      out.push(`| S${i + 1} | ${cell(quote)} | ${cell(check)} |`);
    });
    out.push('');
  }

  return out.join('\n');
}

export function toEmail({ title, attendees, items, review, gaps, gapReview }) {
  const rc = buildRecap({ items, review, gaps, gapReview });
  const names = attendees.map(firstName).filter(Boolean);
  const lines = [];
  lines.push(names.length ? `Hi ${names.join(', ')},` : 'Hi all,', '');
  lines.push(`Thanks for the time today. Here is a quick recap of ${title}.`, '');

  if (rc.decisions.length) {
    lines.push('Decisions');
    rc.decisions.forEach((d) => lines.push(`- ${d.text}`));
    lines.push('');
  }
  if (rc.actions.length) {
    lines.push('Action items');
    rc.actions.forEach((a) => lines.push(`- ${firstName(a.owner)}: ${a.action}${due(a.due)}`));
    lines.push('');
  }
  if (rc.answered.length) {
    lines.push('Questions we answered');
    rc.answered.forEach((a) => lines.push(`- ${a.q}`, `  Answer: ${a.a || 'answered in review'}`));
    lines.push('');
  }
  if (rc.stories.length) {
    lines.push(`Requirements going into the backlog (${rc.stories.length})`);
    rc.stories.forEach((s) => lines.push(`- ${s.text}`));
    lines.push('');
  }
  if (rc.nfr.attention.length) {
    lines.push(`We also still need to define ${rc.nfr.attention.join(', ').toLowerCase()} requirements.`, '');
  }
  lines.push('Let me know if I missed or misread anything.', '', 'Thanks,');
  return { subject: `Recap and next steps: ${title}`, body: lines.join('\n') };
}

export function toJiraCsv(items, review) {
  const rows = [['Summary', 'Description', 'Issue Type', 'Labels']];
  items
    .filter((it) => it.kind === 'story' && review[it.id]?.status === 'approved')
    .forEach((it) => {
      const desc = [
        it.criteria.length ? 'Acceptance criteria:\n' + it.criteria.map((c) => `* ${c}`).join('\n') : '',
        it.quotes[0]?.quote ? `\n\nSource from meeting notes: "${it.quotes[0].quote}"` : '',
        `\nTrace check: ${STATUS_LABEL[it.status]}${it.reviewStatus === 'edited' ? ', then reviewer edited' : ''}`
      ].join('');
      rows.push([it.text, desc.trim(), 'Story', 'tracereq']);
    });
  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}

export function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}