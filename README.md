# TraceReq: requirements with receipts

**Paste a meeting transcript. Leave with verified requirements, action items and a follow-up email.**

AI drafts the requirements. Code checks every item against what people actually said. A person reviews it and sends the recap.

**[Try the live demo](https://tracereq-three.vercel.app)** (no sign-up, the samples are free)

Built by [Maryan Ali](https://www.linkedin.com/in/maryanali-) | [Portfolio](https://maryan-portfolio.vercel.app)

![TraceReq review screen](docs/review-screen.png)

## The problem

After a meeting, someone has to turn the conversation into a backlog. It takes hours, and details get lost. AI can do it in seconds, but it can also invent a requirement nobody asked for and present it with total confidence. If you weren't in the meeting, you can't tell the difference.

TraceReq makes the AI cite the exact words behind every item, then uses plain code (not another AI) to confirm those words really appear in the notes.

## How to use it

1. **Paste your notes.** Meeting notes or a transcript. Put the meeting name on the first line and an `Attendees:` line under it. Or click a sample and choose **View prepared demo** to try it free.
2. **Click Analyze with AI.** In about 10 seconds you get user stories, conflicts, open questions and assumptions. Each one shows a badge:
   - **Supported:** the exact quote was found in the notes
   - **Close match:** reworded, closest sentence highlighted
   - **Assumption:** the AI says it inferred this
   - **Unverified:** the quote doesn't exist in the notes, so the AI may have invented it
3. **Review each tab.** Each tab asks one question. Click any item to see its source highlighted in the notes.

   | Tab | The question | Your options |
   |---|---|---|
   | User stories | Will the team build this, and can QA test it? | Approve, Edit, Reject |
   | Conflicts | Is this disagreement still open? | Mark resolved (record the decision), Keep open (assign an owner), Not a conflict |
   | Open questions | Does someone need to answer this? | Answered (record the answer), Follow up (assign an owner), Not needed |
   | Assumptions | Is this actually true? | Confirm, Needs checking (assign an owner), Wrong |
   | NFR gaps | Does this missing area matter? | Needs attention, Not relevant |

   Unverified items can't be accepted until you edit them.
4. **Send it.** When you're done, export:
   - **Recap (Markdown):** decisions, action items with owners and dates, requirements, and a traceability table linking every item to its source
   - **Jira CSV:** approved stories, ready to import
   - **Follow-up email:** a recap message built from your review, ready to copy

![Follow-up email](docs/follow-up-email.png)

## How the verification works

The AI and the checks are deliberately separate. The model never grades its own work.

| Check | What it does |
|---|---|
| Source check | Matches each cited quote against the notes, ignoring case, punctuation and spacing. Exact match = Supported. 85% word overlap with one sentence = Close match. Anything else = Unverified. |
| Conflict check | Both sides of a disagreement must be real quotes. |
| Vague language | Flags untestable words like "fast", "seamless" or "easy". |
| NFR gaps | Flags areas no story covers: security, access roles, performance, error handling, audit, accessibility, privacy. |

**What it can't do:** the checks prove a quote exists, not that the AI understood it correctly. That's why a person reviews every item.

## Results

Run on the three sample scenarios, each with planted conflicts, vague terms, gaps and one invented requirement:

- All 3 invented requirements were caught as Unverified before review
- 100% of planted conflicts, open questions and NFR gaps were flagged

Run `npm run eval` to score live model output. Results are written to `eval/results/`.

## Built with

Next.js and React, the Claude API (Haiku 5.5, about a tenth of a cent per run), plain JavaScript for verification, deployed on Vercel. See [CHANGELOG.md](CHANGELOG.md) for how the project evolved, including the bugs found in testing.

## Run your own copy

```bash
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY
npm run dev                  # open http://localhost:3000
npm test                     # unit tests for the verification engine
```

To deploy, import the repo into Vercel and add `ANTHROPIC_API_KEY` under Environment Variables. API credits are prepaid, so a small top-up is a hard spending cap. The app also limits each visitor to 5 live runs per hour.

<details>
<summary>Project structure</summary>

```
app/page.js              review interface
app/api/analyze/route.js server route that calls the model (the key never reaches the browser)
lib/llm.js               prompt and model call, with a schema-enforced response
lib/verify.js            verification engine, no AI involved
lib/exporters.js         recap, Jira CSV and follow-up email
lib/samples.js           fictional sample scenarios and answer keys
eval/verify.test.mjs     unit tests
eval/run-eval.mjs        evaluation script
```
</details>

## Privacy

Use fictional or public text only. Notes are sent to the AI provider for one request and are not stored by this app. All samples are fictional.