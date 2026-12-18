# TraceReq: requirements with receipts

TraceReq turns messy stakeholder notes into user stories, acceptance criteria, open questions and conflicts. Then it checks every single item against the original notes before a person approves it.

**The model drafts. Code verifies. A person decides.**

Built by [Maryan Ali](https://www.linkedin.com/in/maryanali-) as a portfolio project on verifying AI-generated output.

## Why

AI can turn a meeting transcript into a backlog in seconds. It can also invent a requirement nobody asked for and present it with total confidence. TraceReq makes the model cite an exact quote for every item, then uses plain code (not another AI call) to confirm that quote really exists in the notes.

## How it works

1. **Draft (AI).** The model returns structured JSON: stories, acceptance criteria, assumptions, open questions and conflicts. Every item must include the exact source quote.
2. **Verify (code).** `lib/verify.js` runs deterministic checks:
   - **Source check:** the quote is matched against the notes, ignoring case, punctuation and spacing. Exact match = Supported. 85% word overlap with one sentence = Close match. Anything else = Unverified.
   - **Conflict check:** both sides of a disagreement must be real quotes.
   - **Vague language check:** flags untestable words like "fast", "seamless" or "easy".
   - **Gap check:** flags non-functional areas no story covers (security, access roles, performance, error handling, audit, accessibility, privacy).
3. **Review (human).** Each tab asks one question. Stories are approved or rejected. Conflicts are resolved (with the decision) or kept open (with an owner). Questions are answered or assigned for follow-up. Assumptions are confirmed or sent for checking. NFR gaps are marked as needing attention or not relevant. Unverified items can't be accepted until a reviewer edits them.
4. **Send.** One click builds a meeting recap (decisions, action items with owners, requirements, a traceability appendix), a Jira CSV of approved stories, and a follow-up email. These are built from the review, with no extra AI call.

## Run it locally

```bash
npm install
cp .env.example .env.local   # then add your API key
npm run dev                  # open http://localhost:3000
```

The three samples work with no API key ("View prepared demo"). The prepared demo drafts include planted mistakes so you can watch the checks catch them.

## Tests and evaluation

```bash
npm test                 # unit tests for the verification engine, no key needed
npm run eval -- --demo   # score the prepared demo drafts
npm run eval             # live run against the model, writes eval/results/latest.md
```

Add test cases as JSON files in `eval/cases/` using `_template.json`. Each case has notes plus an answer key: the conflicts, vague terms and gaps you planted.

## Deploy on Vercel

1. Push this folder to a GitHub repo.
2. In Vercel, choose **Add New Project** and import the repo.
3. Under **Environment Variables**, add `ANTHROPIC_API_KEY` (or `OPENAI_API_KEY`).
4. Deploy.

The app uses Claude Haiku 5.5 by default, which costs about a tenth of a cent per run. To use a different model, set `ANTHROPIC_MODEL` (for example `claude-sonnet-5-5`). API credits are prepaid, so a $5 top-up is a hard cap on spend. The public demo also caps input at 12,000 characters and 5 live runs per visitor per hour.

## Project structure

```
app/page.js              review interface
app/api/analyze/route.js server route that calls the model (key never reaches the browser)
lib/llm.js               prompt and model call (Anthropic or OpenAI)
lib/verify.js            verification engine, no AI involved
lib/samples.js           fictional sample scenarios, demo drafts and answer keys
lib/exporters.js         Markdown and Jira CSV export
eval/verify.test.mjs     unit tests
eval/run-eval.mjs        evaluation script
```

## Privacy

Use fictional or public text only. Notes are sent to the AI provider for one request and are not stored by this app. All samples are fictional.

## Known limits and next steps

- Close-match scoring uses word overlap, so a heavy paraphrase can show as Unverified even when it is fair. The reviewer can edit and approve it.
- Vague-word and gap checks are keyword based. Extend the lists in `lib/verify.js` after each eval run.
- Next: file upload, prioritization suggestions with reasons, and a security requirements checklist mode.