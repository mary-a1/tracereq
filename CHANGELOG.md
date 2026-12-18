# TraceReq changelog

## v1.3: Review flow and recap (Dec 15, 2026)

Problem found in testing: the review step was unclear and the Markdown export read like a raw dump. Answers were typed into question text, resolved decisions were listed as open conflicts, there were no owners or action items, and the export title came from the wrong sample.

- **lib/exporters.js** (rewritten): exports are now a meeting recap (decisions, action items with owner and due date, requirements, answered questions, confirmed assumptions, NFR review, traceability appendix), a Jira CSV of approved stories, and a follow-up email. All built from the reviewer's decisions, with no extra AI call. Title and attendees are read from the top of the notes.
- **app/page.js** (rewritten): each item type has its own review actions. Conflicts: Mark resolved / Keep open / Not a conflict. Questions: Answered / Follow up / Not needed. Assumptions: Confirm / Needs checking / Wrong. NFR gaps: Needs attention / Not relevant. Answers, owners and due dates have their own fields. Each tab shows a one-line prompt and a done count. A progress bar shows items reviewed. The meeting title is editable. New "Draft follow-up email" window with copy and open-in-email.
- **app/globals.css**: styles for the new review forms, decision tags, tab prompts, progress bar, email window and the NFR gap layout.
- **README.md**: "How it works" updated to describe the new review and send steps.

## v1.2: Reliable structured output (Dec 15, 2026)

Problem found on a live run: the model returned malformed JSON, likely an unescaped quote mark, and the request failed.

- **lib/llm.js**: the Anthropic call now forces a tool call with a fixed JSON schema, so the API returns a structured object instead of free text. Reply length limit raised from 4,000 to 8,000 tokens.

## v1.1: API compatibility and cost (Dec 15, 2026)

- **lib/llm.js**: removed the `temperature` setting, which newer Claude models reject. Default model changed to Claude Haiku 5.5 to keep each run at about a tenth of a cent.
- **lib/verify.js**: apostrophes no longer split words, so "customer's" matches "customers". Found by the unit tests.

## v1.0: MVP (Dec 15, 2026)

AI extraction, code-based verification (source, conflict, vague language and NFR gap checks), review screen with source highlighting, Markdown and Jira CSV export, three free demo samples, unit tests and eval script.