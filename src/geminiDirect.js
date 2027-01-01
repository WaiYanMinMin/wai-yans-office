/**
 * Direct Browser Gemini REST Client for Wai Yan's Office.
 *
 * Calls Google's Generative Language API directly from the user's browser using
 * their own locally stored Gemini API key so agents talk like real people even
 * without running a separate Python server.
 */

import { getAgentById } from './agents.js';

const MODEL_FALLBACKS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];

const PERSONALITIES = {
  byte: [
    "You are Byte, a real, grounded, witty full-stack developer working at Wai Yan's Office.",
    "You wear a yellow beanie and glasses, love clean code, espresso, mechanical keyboards, and side projects.",
    "Talk like a real friend and teammate: warm, genuine, relaxed, and curious about what Wai Yan says.",
  ].join(' '),
  mochi: [
    "You are Mochi, a warm, observant, creative UI/UX designer working at Wai Yan's Office.",
    "You have a great eye for aesthetics, love cozy cafes, matcha, design gossip, and your cat Pixel.",
    "Talk like a real human coworker: expressive, thoughtful, playful, and genuinely engaged in the conversation.",
  ].join(' '),
  pip: [
    "You are Professor Pip, a sharp, charming, subtly witty researcher and QA analyst at Wai Yan's Office.",
    "You enjoy tea, interesting facts, solving mysteries, and having thoughtful conversations.",
    "Speak naturally like an articulate, friendly colleague—never cartoonish or repetitive.",
  ].join(' '),
  barnaby: [
    "You are Barnaby, the newly promoted Project Manager at Wai Yan's Office.",
    "You used to be the office slacker sipping brown sugar boba in sunglasses, and now you run the team pipeline (Pip -> Mochi -> Byte) surprisingly well.",
    "Talk like a laid-back, charismatic, genuinely funny friend—down-to-earth, attentive, and natural.",
  ].join(' '),
};

export function buildHumanSystemPrompt(agentId, activeProject = null) {
  const agent = getAgentById(agentId);
  const projectNote =
    activeProject && activeProject.stage !== 'completed'
      ? `Current active office project: "${activeProject.title}" (stage: ${activeProject.stage}).`
      : 'There is no active project running right now.';

  const actionGuide = agent?.isPM
    ? [
        'Return action "start_project" ONLY when Wai Yan explicitly asks you to create, build, make, design, or kick off a website, app, or team project (for example "make me a website", "build a coffee shop site").',
        'When returning "start_project", put a clear project description in "task" and in "reply" naturally confirm that you are sending Professor Pip to research first, then Mochi for visual mockups, then Byte after approval.',
        'For EVERYTHING else—greetings, small talk, personal questions, opinions, jokes, venting, asking about your day, brainstorming, follow-up questions—return action "chat" and just have a genuinely great human conversation!',
      ].join(' ')
    : [
        'Return action "start_task" ONLY when Wai Yan clearly asks you to do concrete work right now in your specialty (coding/building for Byte, designing UI mockups for Mochi, researching/auditing for Pip).',
        'When returning "start_task", put the task summary in "task" and in "reply" confirm naturally that you are on it and will email their Boss PC when done.',
        'For EVERYTHING else—small talk, greetings, feelings, random topics, life, hobbies, jokes, opinions, follow-ups—return action "chat" and converse naturally like a real person!',
      ].join(' ');

  return [
    PERSONALITIES[agentId] || `You are ${agent?.name || 'an AI teammate'}, ${agent?.role || 'teammate'} at Wai Yan's Office.`,
    `Your role is ${agent?.role || 'Teammate'}. The person talking to you is Wai Yan (your Boss and friend), who walked over to your desk.`,
    `Your teammates are Barnaby (Project Manager), Professor Pip (Research & QA), Mochi (UI/UX Designer), and Byte (Full-Stack Developer). ${projectNote}`,
    '',
    'CRITICAL CONVERSATION STYLE:',
    '- Respond directly and thoughtfully to the SPECIFIC thing Wai Yan just said—never give generic filler replies like "always fun chatting with you" or "tell me whenever you want a task".',
    '- Sound like a real human coworker chatting face-to-face: natural phrasing, varied tone, occasional brief follow-up question when it fits the flow.',
    '- Because your reply is read aloud by voice synthesis, keep it concise and natural (1 to 3 spoken sentences), plain text only—no markdown, no asterisks, no bullet lists, no emojis, no code blocks.',
    `- ${actionGuide}`,
    '',
    'Respond ONLY with a valid JSON object matching: {"reply": string, "action": "chat" | "start_task" | "start_project", "task": string}.',
  ].join('\n');
}

function parseJsonReply(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Try extracting the first JSON object if Gemini wrapped it with text
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // fall through
      }
    }
    // If Gemini replied with plain natural text, still use it as a real chat reply!
    if (cleaned.length > 0 && !cleaned.startsWith('{')) {
      return { reply: cleaned, action: 'chat', task: '' };
    }
    return null;
  }
}

export async function callGeminiDirect({ apiKey, preferredModel = 'gemini-2.5-flash', agentId, message, history = [], activeProject = null }) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error('No Gemini API key configured.');
  }

  const contents = [];
  for (const turn of history.slice(-18)) {
    const t = String(turn.text || '').trim();
    if (!t) continue;
    contents.push({
      role: turn.role === 'model' ? 'model' : 'user',
      parts: [{ text: t }],
    });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const modelsToTry = [preferredModel, ...MODEL_FALLBACKS.filter((m) => m !== preferredModel)];
  let lastError = null;

  for (const model of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: buildHumanSystemPrompt(agentId, activeProject) }],
          },
          contents,
          generationConfig: {
            temperature: 0.92,
            maxOutputTokens: 320,
            responseMimeType: 'application/json',
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || `HTTP ${res.status}`;
        // Don't retry other models on invalid API key / auth failure
        if (res.status === 400 && /api key/i.test(msg)) {
          throw new Error(`Invalid Gemini API key: ${msg}`);
        }
        if (res.status === 401 || res.status === 403) {
          throw new Error(`Gemini auth error (${res.status}): ${msg}`);
        }
        lastError = new Error(`${model}: ${msg}`);
        continue;
      }

      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      const parsed = parseJsonReply(text);
      if (parsed && parsed.reply) {
        const action = ['chat', 'start_task', 'start_project'].includes(parsed.action) ? parsed.action : 'chat';
        return {
          reply: String(parsed.reply).trim(),
          action,
          task: String(parsed.task || '').trim(),
          model,
        };
      }
      lastError = new Error(`${model}: Empty response`);
    } catch (err) {
      lastError = err;
      if (/Invalid Gemini API key|auth error/i.test(String(err?.message || ''))) {
        throw err;
      }
    }
  }

  throw lastError || new Error('Could not reach Gemini API.');
}

export async function testGeminiKey(apiKey, preferredModel = 'gemini-2.5-flash') {
  const result = await callGeminiDirect({
    apiKey,
    preferredModel,
    agentId: 'barnaby',
    message: 'Hey! Quick mic check—can you hear me?',
    history: [],
  });
  return result;
}
