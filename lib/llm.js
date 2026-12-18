// Calls the AI model and returns a raw extraction.
// Shared by the API route (app/api/analyze) and the eval script (eval/run-eval.mjs).

export const SYSTEM_PROMPT = `You are a senior business analyst. You turn stakeholder notes into a draft backlog.

Rules:
1. Every item must include "source_quote": a passage copied EXACTLY, word for word, from the notes. One continuous span, 5 to 30 words. Do not include the speaker name. Do not fix typos or change wording.
2. Only write stories that the notes actually support. Do not add features nobody asked for.
3. If something is your own inference, put it under "assumptions" and set "source_quote" to null.
4. Write acceptance criteria in Given / When / Then form where possible. Keep the stakeholders' own words when they are specific. Do not make vague words more precise on your own. Raise them as open questions instead.
5. A conflict is when two people want incompatible things. Quote both sides exactly.
6. Open questions are things a team must answer before building: undefined terms, missing numbers, unclear owners, deadlines without dates.

Submit your answer with the submit_requirements tool (or, if no tool is available, return ONLY valid JSON), matching this shape:
{
  "stories": [{ "title": "As a ..., I want ..., so that ...", "acceptance_criteria": ["Given ..., when ..., then ..."], "source_quote": "..." }],
  "assumptions": [{ "text": "...", "source_quote": null }],
  "open_questions": [{ "text": "...", "source_quote": "..." }],
  "conflicts": [{ "description": "...", "speaker_a": "Name (Role)", "quote_a": "...", "speaker_b": "Name (Role)", "quote_b": "..." }]
}`;

export function pickProvider(env = process.env) {
  const forced = (env.LLM_PROVIDER || '').toLowerCase();
  if (forced === 'openai' && env.OPENAI_API_KEY) return 'openai';
  if (forced === 'anthropic' && env.ANTHROPIC_API_KEY) return 'anthropic';
  if (env.ANTHROPIC_API_KEY) return 'anthropic';
  if (env.OPENAI_API_KEY) return 'openai';
  return null;
}

// Pull the JSON object out of a model reply, even if it added a code fence or a sentence.
export function parseJson(text = '') {
  const cleaned = String(text).replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('The model did not return JSON.');
  return JSON.parse(cleaned.slice(start, end + 1));
}

export function normalizeExtraction(raw = {}) {
  const arr = (v) => (Array.isArray(v) ? v : []);
  return {
    stories: arr(raw.stories),
    assumptions: arr(raw.assumptions),
    open_questions: arr(raw.open_questions),
    conflicts: arr(raw.conflicts)
  };
}

// JSON schema for the extraction. Used as a tool definition so the API
// returns a parsed object instead of free text that might not be valid JSON.
const quote = { type: ['string', 'null'], description: 'Exact words copied from the notes, or null for an inference' };
export const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    stories: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          acceptance_criteria: { type: 'array', items: { type: 'string' } },
          source_quote: quote
        },
        required: ['title', 'acceptance_criteria', 'source_quote']
      }
    },
    assumptions: {
      type: 'array',
      items: { type: 'object', properties: { text: { type: 'string' }, source_quote: quote }, required: ['text', 'source_quote'] }
    },
    open_questions: {
      type: 'array',
      items: { type: 'object', properties: { text: { type: 'string' }, source_quote: quote }, required: ['text', 'source_quote'] }
    },
    conflicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          speaker_a: { type: 'string' },
          quote_a: { type: 'string' },
          speaker_b: { type: 'string' },
          quote_b: { type: 'string' }
        },
        required: ['description', 'speaker_a', 'quote_a', 'speaker_b', 'quote_b']
      }
    }
  },
  required: ['stories', 'assumptions', 'open_questions', 'conflicts']
};

async function callAnthropic(notes, env) {
  const model = env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 8000,
      system: SYSTEM_PROMPT,
      // Forcing a tool call makes the API return structured, valid JSON.
      tools: [
        {
          name: 'submit_requirements',
          description: 'Submit the extracted requirements.',
          input_schema: EXTRACTION_SCHEMA
        }
      ],
      tool_choice: { type: 'tool', name: 'submit_requirements' },
      messages: [{ role: 'user', content: `Stakeholder notes:\n\n${notes}` }]
    })
  });
  if (!res.ok) throw new Error(`Anthropic API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const tool = (data.content || []).find((b) => b.type === 'tool_use');
  if (tool?.input) return { json: tool.input, model };
  // Fallback: the model answered in text instead.
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { json: parseJson(text), model };
}

async function callOpenAI(notes, env) {
  const model = env.OPENAI_MODEL || 'gpt-4.1-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Stakeholder notes:\n\n${notes}` }
      ]
    })
  });
  if (!res.ok) throw new Error(`OpenAI API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return { json: parseJson(data.choices?.[0]?.message?.content || ''), model };
}

export async function extractRequirements(notes, env = process.env) {
  const provider = pickProvider(env);
  if (!provider) throw new Error('No AI key configured. Add ANTHROPIC_API_KEY or OPENAI_API_KEY.');
  const started = Date.now();
  const { json, model } = provider === 'anthropic' ? await callAnthropic(notes, env) : await callOpenAI(notes, env);
  const extraction = normalizeExtraction(json);
  return { extraction, provider, model, ms: Date.now() - started };
}