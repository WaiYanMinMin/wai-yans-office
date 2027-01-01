/**
 * Direct Browser Gemini REST Client & Real Multi-Agent Execution Engine for Wai Yan's Office.
 *
 * Powers:
 *  1. Real human-like multi-turn conversation (Barnaby, Pip, Mochi, Byte)
 *  2. Professor Pip — Real Gemini UX & Product Research Briefs
 *  3. Mochi — Real Gemini Visual UI/UX Mockup Pictures (bespoke SVG artboards + optional Gemini image gen)
 *  4. Byte — Real Gemini Full-Stack Interactive Website Builder (complete HTML/CSS/JS)
 */

import { getAgentById } from './agents.js';

export const CURATED_MODELS = [
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Strongest Reasoning)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Frontier + Fast)' },
  { id: 'gemini-helium', label: 'Gemini Helium (Recommended Default)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Fast)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Ultra Fast)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
];

const MODEL_FALLBACKS = ['gemini-helium', 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];

const OFFICE_LORE = [
  "Company / Office Name: Wai Yan's Office (a creative AI product studio & walkable 3D workspace).",
  'Team Members:',
  '- Wai Yan (Founder & Boss): charismatic leader with stylish curly fringe hair and dark blazer.',
  '- Barnaby (Project Manager): laid-back duck in cool dark indoor sunglasses, orange headphones, and brown sugar boba tea who orchestrates the whole team.',
  '- Professor Pip (Research & QA): sharp owl detective with round spectacles, bowtie, and Earl Grey tea.',
  '- Mochi (UI/UX Designer): bubbly creative designer with cat ears, beret, warm pastel style, and cat named Pixel.',
  '- Byte (Full-Stack Developer): energetic engineer with a yellow beanie, glasses, mint hoodie, and iced espresso.',
].join('\n');

const PERSONALITIES = {
  byte: [
    "You are Byte, a real, grounded, witty full-stack developer working at Wai Yan's Office.",
    'You wear a yellow beanie and glasses, love clean code, espresso, mechanical keyboards, and side projects.',
    'Talk like a real friend and teammate: warm, genuine, relaxed, and curious about what Wai Yan says.',
  ].join(' '),
  mochi: [
    "You are Mochi, a warm, observant, creative UI/UX designer working at Wai Yan's Office.",
    'You have a great eye for aesthetics, love cozy cafes, matcha, design gossip, and your cat Pixel.',
    'Talk like a real human coworker: expressive, thoughtful, playful, and genuinely engaged in the conversation.',
  ].join(' '),
  pip: [
    "You are Professor Pip, a sharp, charming, subtly witty researcher and QA analyst at Wai Yan's Office.",
    'You enjoy tea, interesting facts, solving mysteries, and having thoughtful conversations.',
    'Speak naturally like an articulate, friendly colleague—never cartoonish or repetitive.',
  ].join(' '),
  barnaby: [
    "You are Barnaby, the newly promoted Project Manager at Wai Yan's Office.",
    'You used to be the office slacker sipping brown sugar boba in sunglasses, and now you run the team pipeline (Pip -> Mochi -> Byte) surprisingly well.',
    'Talk like a laid-back, charismatic, genuinely funny friend—down-to-earth, attentive, and natural.',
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
        'Return action "start_project" ONLY when Wai Yan asks you to create, build, make, design, or kick off a website, landing page, app, or team project.',
        'When returning "start_project", write a DETAILED, faithful project brief in "task" capturing EVERY specific requirement Wai Yan mentioned (brand/company, sections, selfies, style, features—do not drop details!). In "reply", naturally confirm you are sending Professor Pip to research first, then Mochi for visual mockups, then Byte after Boss approval.',
        'For EVERYTHING else—greetings, small talk, personal questions, opinions, jokes, venting, asking about your day, brainstorming, follow-up questions—return action "chat" and just have a genuinely great human conversation!',
      ].join(' ')
    : [
        'Return action "start_task" ONLY when Wai Yan clearly asks you to do concrete work right now in your specialty (coding/building for Byte, designing UI mockups for Mochi, researching/auditing for Pip).',
        'When returning "start_task", put the exact detailed task summary in "task" and in "reply" confirm naturally that you are on it and will email their Boss PC when done.',
        'For EVERYTHING else—small talk, greetings, feelings, random topics, life, hobbies, jokes, opinions, follow-ups—return action "chat" and converse naturally like a real person!',
      ].join(' ');

  return [
    PERSONALITIES[agentId] || `You are ${agent?.name || 'an AI teammate'}, ${agent?.role || 'teammate'} at Wai Yan's Office.`,
    `Your role is ${agent?.role || 'Teammate'}. The person talking to you is Wai Yan (your Boss and friend), who walked over to your desk.`,
    OFFICE_LORE,
    projectNote,
    '',
    'CRITICAL CONVERSATION STYLE:',
    '- Respond directly and thoughtfully to the SPECIFIC thing Wai Yan just said—never give generic filler replies.',
    '- Sound like a real human coworker chatting face-to-face: natural phrasing, varied tone, occasional brief follow-up question when it fits.',
    '- Because your reply is read aloud by voice synthesis, keep it concise and natural (1 to 3 spoken sentences), plain text only—no markdown, no asterisks, no bullet lists, no emojis, no code blocks.',
    `- ${actionGuide}`,
    '',
    'Respond ONLY with a valid JSON object matching: {"reply": string, "action": "chat" | "start_task" | "start_project", "task": string}.',
  ].join('\n');
}

function parseJsonStrict(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // fall through
      }
    }
    return null;
  }
}

function toSvgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function sanitizeSvg(rawSvg) {
  if (!rawSvg) return null;
  let s = String(rawSvg)
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = s.indexOf('<svg');
  const end = s.lastIndexOf('</svg>');
  if (start === -1 || end === -1) return null;
  s = s.slice(start, end + 6);
  if (!/xmlns=/.test(s)) {
    s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  // Remove any script tags inside SVG for safety
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '');
  return s;
}

/**
 * Low-level Gemini generateContent caller with thinking-part filtering and model fallback.
 */
async function generateGeminiRaw({
  apiKey,
  preferredModel = 'gemini-helium',
  systemInstruction,
  contents,
  jsonMode = false,
  temperature = 0.85,
  maxOutputTokens = 4096,
  allowFallback = true,
}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('No Gemini API key configured.');

  const modelsToTry = allowFallback
    ? [preferredModel, ...MODEL_FALLBACKS.filter((m) => m !== preferredModel)]
    : [preferredModel];
  let lastError = null;

  for (const model of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    try {
      const generationConfig = { temperature, maxOutputTokens };
      if (jsonMode) generationConfig.responseMimeType = 'application/json';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || `HTTP ${res.status}`;
        if (res.status === 400 && /api key/i.test(msg)) {
          throw new Error(`Invalid Gemini API key: ${msg}`);
        }
        if (res.status === 401 || res.status === 403) {
          throw new Error(`Gemini auth error (${res.status}): ${msg}`);
        }
        lastError = new Error(`${model}: ${msg}`);
        continue;
      }

      const parts = data?.candidates?.[0]?.content?.parts || [];
      const nonThought = parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
      const text = (nonThought || parts.map((p) => p.text || '').join('')).trim();
      if (text) {
        return { text, model };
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

/**
 * Fetches all Gemini models available on the user's API key that support generateContent.
 */
export async function listAvailableGeminiModels(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) return [];
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(key)}`
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `HTTP ${res.status}`);
  }
  return (data.models || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => {
      const id = String(m.name || '').replace(/^models\//, '');
      return { id, label: m.displayName ? `${m.displayName} (${id})` : id };
    })
    .filter((m) => /^gemini/i.test(m.id) && !/embedding|tts|transcribe|imagen|veo|live/i.test(m.id));
}

/**
 * 1. Human-like Voice & Text Conversation
 */
export async function callGeminiDirect({
  apiKey,
  preferredModel = 'gemini-helium',
  agentId,
  message,
  history = [],
  activeProject = null,
  allowFallback = true,
}) {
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

  const { text, model } = await generateGeminiRaw({
    apiKey,
    preferredModel,
    systemInstruction: buildHumanSystemPrompt(agentId, activeProject),
    contents,
    jsonMode: true,
    temperature: 0.9,
    maxOutputTokens: 4096,
    allowFallback,
  });

  const parsed = parseJsonStrict(text);
  if (parsed && parsed.reply) {
    const action = ['chat', 'start_task', 'start_project'].includes(parsed.action) ? parsed.action : 'chat';
    return {
      reply: String(parsed.reply).trim(),
      action,
      task: String(parsed.task || '').trim(),
      model,
    };
  }
  return {
    reply: text.replace(/^["']|["']$/g, '').trim(),
    action: 'chat',
    task: '',
    model,
  };
}

export async function testGeminiKey(apiKey, preferredModel = 'gemini-helium') {
  try {
    return await callGeminiDirect({
      apiKey,
      preferredModel,
      agentId: 'barnaby',
      message: 'Hey! Quick mic check—can you hear me?',
      history: [],
      allowFallback: false,
    });
  } catch (err) {
    const fallback = await callGeminiDirect({
      apiKey,
      preferredModel,
      agentId: 'barnaby',
      message: 'Hey! Quick mic check—can you hear me?',
      history: [],
      allowFallback: true,
    });
    return { ...fallback, fallbackReason: err?.message || '' };
  }
}

/**
 * 2. Professor Pip — REAL Gemini UX & Product Research
 */
export async function runGeminiResearch({ apiKey, preferredModel = 'gemini-helium', prompt }) {
  const systemInstruction = [
    "You are Professor Pip, Lead Researcher & QA Analyst at Wai Yan's Office.",
    OFFICE_LORE,
    'Produce a thorough, specific, practical UX & product research brief tailored 100% to the Boss’s exact request.',
    'Never invent an unrelated business (do NOT turn an office website into a cafe or generic SaaS!). Stay strictly faithful to every detail the Boss asked for.',
    'Return ONLY valid JSON with keys:',
    '{',
    '  "title": string (short crisp project title matching the request),',
    '  "summary": string (2 clear sentences summarizing your research findings and handoff to Mochi),',
    '  "highlights": string[] (exactly 4 concise, actionable bullet findings specific to this project),',
    '  "deliverable": string (well-structured markdown research brief with Target Audience, Recommended Sections, Content/Visual Direction, and Handoff Notes for Mochi)',
    '}',
  ].join('\n');

  const { text, model } = await generateGeminiRaw({
    apiKey,
    preferredModel,
    systemInstruction,
    contents: [{ role: 'user', parts: [{ text: `Boss Request: ${prompt}` }] }],
    jsonMode: true,
    temperature: 0.7,
    maxOutputTokens: 4096,
  });

  const data = parseJsonStrict(text) || {};
  return {
    title: String(data.title || prompt.slice(0, 48)).trim(),
    summary: String(data.summary || `Completed research for "${prompt}". Passing insights to Mochi for UI/UX mockups.`).trim(),
    highlights: Array.isArray(data.highlights) && data.highlights.length > 0 ? data.highlights.map(String) : [
      `Scoped full UX research specifically for: ${prompt}`,
      'Defined target audience, information hierarchy, and key sections.',
      'Prepared creative & visual direction handoff for Mochi (UI/UX Designer).',
    ],
    deliverable: String(data.deliverable || text).trim(),
    files: ['docs/research-brief.md'],
    model,
  };
}

/**
 * Optional bonus: tries Gemini image generation model for a real AI concept picture.
 * Silently returns null if the key/tier doesn't have image gen enabled.
 */
async function tryGenerateGeminiConceptImage(apiKey, prompt, title) {
  const imageModels = ['gemini-2.5-flash-image', 'gemini-nano-banana-3'];
  for (const imgModel of imageModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imgModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Create a crisp, bright, high-craft UI/UX website design presentation mockup image for "${title}". Boss request: ${prompt}. Clean editorial Dribbble UI showcase style, legible layout, charming visual details.`,
                },
              ],
            },
          ],
          generationConfig: { responseModalities: ['IMAGE'] },
        }),
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => ({}));
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p.inlineData?.data);
      if (imgPart) {
        const mime = imgPart.inlineData.mimeType || 'image/png';
        return {
          title: 'AI Visual Concept Mockup',
          caption: `Generated with ${imgModel} for ${title}`,
          url: `data:${mime};base64,${imgPart.inlineData.data}`,
        };
      }
    } catch {
      // Optional enhancement; fall through gracefully
    }
  }
  return null;
}

/**
 * 3. Mochi — REAL Gemini Visual UI/UX Mockup Pictures (Bespoke SVG Artboards + Palette + Optional AI Image)
 */
export async function runGeminiDesignMockups({
  apiKey,
  preferredModel = 'gemini-helium',
  prompt,
  researchBrief = null,
  feedback = '',
}) {
  const systemInstruction = [
    "You are Mochi, Lead UI/UX Designer at Wai Yan's Office.",
    OFFICE_LORE,
    'Design BESPOKE, visually stunning, 100% faithful UI mockup pictures for the Boss’s exact project request.',
    'CRITICAL RULES:',
    '- Stay 100% faithful to what the Boss asked for! If they asked for our office landing page with team selfies, actually draw cute stylized vector selfie cards of Wai Yan (curly fringe), Barnaby (duck with sunglasses & boba), Mochi (cat ears & beret), Pip (owl with spectacles & bowtie), and Byte (yellow beanie & glasses) right inside the UI mockup SVG!',
    '- Generate TWO complete, valid, high-craft standalone SVG artboards:',
    '  1. "desktopSvg": <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 740" width="1200" height="740"> showing a realistic browser window with navbar, tailored hero section, real visual illustrations/cards/selfies matching the request, and clean typography (use system-ui, sans-serif; keep all text safely inside boxes with generous padding).',
    '  2. "mobileSvg": <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 820" width="640" height="820"> showing a sleek phone frame with the responsive mobile layout matching the same brand & palette.',
    '- NEVER use external <image href="..."> URLs inside the SVGs (only pure inline SVG shapes, gradients, paths, text, and emojis so they always render crisply!).',
    '- Return ONLY valid JSON with keys:',
    '{',
    '  "title": string,',
    '  "summary": string (friendly 2-sentence note to Boss presenting the pictures),',
    '  "highlights": string[] (4 short UX/visual design highlights),',
    '  "palette": [{"name": string, "hex": "#RRGGBB"}] (5 brand colors),',
    '  "desktopCaption": string,',
    '  "mobileCaption": string,',
    '  "desktopSvg": string (complete <svg ...>...</svg>),',
    '  "mobileSvg": string (complete <svg ...>...</svg>),',
    '  "designSpec": string (CSS custom properties + layout & component spec for Byte to code)',
    '}',
  ].join('\n');

  const userPrompt = [
    `Boss Request: ${prompt}`,
    researchBrief ? `\nProfessor Pip's Research Brief:\n${researchBrief.deliverable || researchBrief.summary}` : '',
    feedback ? `\nBOSS REVISION FEEDBACK (apply this clearly!): ${feedback}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const { text, model } = await generateGeminiRaw({
    apiKey,
    preferredModel,
    systemInstruction,
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    jsonMode: true,
    temperature: 0.85,
    maxOutputTokens: 24576,
  });

  const data = parseJsonStrict(text) || {};
  const title = String(data.title || researchBrief?.title || prompt.slice(0, 48)).trim();
  const palette = Array.isArray(data.palette) && data.palette.length > 0
    ? data.palette.slice(0, 6).map((c) => ({ name: String(c.name || 'Color'), hex: String(c.hex || '#2EB89B') }))
    : [
        { name: 'Primary', hex: '#2EB89B' },
        { name: 'Accent', hex: '#FF7E47' },
        { name: 'Canvas', hex: '#FAF6F0' },
        { name: 'Surface', hex: '#FFFFFF' },
        { name: 'Ink', hex: '#231914' },
      ];

  const images = [];

  // Optional bonus real AI concept image (runs quickly if supported on key)
  const conceptImg = await tryGenerateGeminiConceptImage(apiKey, `${prompt}${feedback ? `. Revision: ${feedback}` : ''}`, title);
  if (conceptImg) images.push(conceptImg);

  let rawDesktopSvg = data.desktopSvg;
  let rawMobileSvg = data.mobileSvg;
  if (!rawDesktopSvg && !rawMobileSvg) {
    // Fallback if huge SVG JSON was truncated: rescue any complete <svg> blocks directly from text
    const unescaped = text.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\//g, '/');
    const foundSvgs = unescaped.match(/<svg[\s\S]*?<\/svg>/gi) || [];
    rawDesktopSvg = foundSvgs[0] || '';
    rawMobileSvg = foundSvgs[1] || '';
  }

  const cleanDesktop = sanitizeSvg(rawDesktopSvg);
  if (cleanDesktop) {
    images.push({
      title: `Desktop UI Mockup — ${title}`,
      caption: String(data.desktopCaption || `Custom desktop layout crafted by Mochi (${model})`),
      url: toSvgDataUrl(cleanDesktop),
    });
  }

  const cleanMobile = sanitizeSvg(rawMobileSvg);
  if (cleanMobile) {
    images.push({
      title: `Mobile UI Mockup — ${title}`,
      caption: String(data.mobileCaption || `Responsive mobile layout crafted by Mochi (${model})`),
      url: toSvgDataUrl(cleanMobile),
    });
  }

  return {
    title,
    summary: String(
      data.summary ||
        `Designed custom visual UI/UX mockups for "${title}"! Inspect the pictures below, then hit Approve to hand off to Byte.`
    ).trim(),
    highlights: Array.isArray(data.highlights) && data.highlights.length > 0 ? data.highlights.map(String) : [
      `Bespoke visual mockups created specifically for "${title}".`,
      `Custom color palette: ${palette.map((c) => c.hex).join(', ')}.`,
      'Ready for Boss approval → automatic handoff to Byte (Developer).',
    ],
    palette,
    images,
    deliverable: String(data.designSpec || JSON.stringify(palette, null, 2)).trim(),
    files: ['design/desktop-mockup.svg', 'design/mobile-mockup.svg', 'design/design-spec.css'],
    model,
  };
}

function unescapeJsonStringFragment(str) {
  return String(str || '')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/')
    .replace(/\\\\/g, '\\');
}

function finalizeHtmlDocument(rawHtml) {
  let html = String(rawHtml || '').trim();
  // Strip wrapping markdown code fences if present
  html = html.replace(/^```(?:html)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();

  // Always start strictly at <!doctype html> or <html so no leading prose/JSON ever renders
  const docStart = html.search(/<!doctype\s+html|<html[\s>]/i);
  if (docStart > 0) {
    html = html.slice(docStart);
  }

  // Trim anything after closing </html>
  const endIdx = html.search(/<\/html\s*>/i);
  if (endIdx !== -1) {
    html = html.slice(0, endIdx + '</html>'.length);
  } else if (/<html[\s>]/i.test(html)) {
    // Gracefully close truncated HTML so the page still renders cleanly
    const openScripts = (html.match(/<script[\s>]/gi) || []).length;
    const closeScripts = (html.match(/<\/script\s*>/gi) || []).length;
    if (openScripts > closeScripts) html += '\n</script>';
    if (!/<\/body\s*>/i.test(html)) html += '\n</body>';
    html += '\n</html>';
  }

  return html.trim();
}

export function extractBuiltWebsite(rawText, fallbackTitle = 'Live Website') {
  const text = String(rawText || '').trim();
  let title = fallbackTitle;
  let summary = '';
  let highlights = [];
  let html = '';

  // 1. Primary format: ===META=== ... ===HTML=== ... (escape-free, never breaks on quotes/scripts!)
  const htmlMarkerMatch = text.match(/===\s*HTML\s*===/i);
  if (htmlMarkerMatch) {
    const markerIdx = htmlMarkerMatch.index;
    const beforeHtml = text.slice(0, markerIdx).replace(/===\s*META\s*===/i, '').trim();
    const afterHtml = text.slice(markerIdx + htmlMarkerMatch[0].length).trim();

    const meta = parseJsonStrict(beforeHtml);
    if (meta) {
      if (meta.title) title = String(meta.title).trim();
      if (meta.summary) summary = String(meta.summary).trim();
      if (Array.isArray(meta.highlights)) highlights = meta.highlights.map(String);
    }
    html = finalizeHtmlDocument(afterHtml);
  }

  // 2. Clean JSON object fallback (in case model still returns JSON)
  if (!html) {
    const data = parseJsonStrict(text);
    if (data && data.html) {
      html = finalizeHtmlDocument(data.html);
      if (data.title) title = String(data.title).trim();
      if (data.summary) summary = String(data.summary).trim();
      if (Array.isArray(data.highlights)) highlights = data.highlights.map(String);
    }
  }

  // 3. Truncated/broken JSON rescue (extracts "html": "..." and unescapes it so raw JSON NEVER renders!)
  if (!html && /"html"\s*:\s*"/i.test(text)) {
    const titleM = text.match(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (titleM) title = unescapeJsonStringFragment(titleM[1]).trim() || title;
    const summaryM = text.match(/"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (summaryM) summary = unescapeJsonStringFragment(summaryM[1]).trim();
    const hlBlock = text.match(/"highlights"\s*:\s*\[([\s\S]*?)\]/);
    if (hlBlock) {
      const items = [...hlBlock[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => unescapeJsonStringFragment(m[1]));
      if (items.length) highlights = items;
    }

    const htmlKeyMatch = text.match(/"html"\s*:\s*"/i);
    if (htmlKeyMatch) {
      let encoded = text.slice(htmlKeyMatch.index + htmlKeyMatch[0].length);
      // Strip trailing JSON closing quote + brace if present
      encoded = encoded.replace(/"\s*\}\s*```?\s*$/s, '');
      const decoded = unescapeJsonStringFragment(encoded);
      html = finalizeHtmlDocument(decoded);
    }
  }

  // 4. Raw HTML anywhere in response (strictly slicing from <!doctype html> / <html>)
  if (!html && (/<!doctype\s+html/i.test(text) || /<html[\s>]/i.test(text))) {
    html = finalizeHtmlDocument(text);
  }

  return { title, summary, highlights, html };
}

/**
 * 4. Byte — REAL Gemini Full-Stack Interactive Website Builder
 */
export async function runGeminiBuildWebsite({
  apiKey,
  preferredModel = 'gemini-helium',
  prompt,
  researchBrief = null,
  designData = null,
  feedback = '',
}) {
  const systemInstruction = [
    "You are Byte, Lead Full-Stack Developer at Wai Yan's Office.",
    OFFICE_LORE,
    'Build a COMPLETE, STUNNING, genuinely interactive, responsive single-file HTML5 website (inline <style> and inline <script>) matching 100% of the Boss’s exact request, Professor Pip’s research, and Mochi’s approved design palette & spec.',
    'CRITICAL RULES:',
    '- NEVER use placeholder broken image URLs (no external unsplash/placeholder links that fail). Whenever the site needs portraits, team selfies, icons, product cards, or hero art, craft crisp, charming, expressive INLINE <svg> illustrations directly inside the HTML! (For example, if asked for team selfies of our office, draw adorable framed polaroid/selfie SVG portraits of Wai Yan with curly fringe, Barnaby the duck in sunglasses holding boba, Mochi with cat ears & beret, Professor Pip the owl in spectacles & bowtie, and Byte in a yellow beanie & glasses!)',
    '- Include real working client-side interactivity in <script> (interactive filters, modal/drawer/lightbox, hover animations, working contact/booking/like/kudos buttons with instant feedback toasts, etc.).',
    '- Make it visually polished, modern, responsive on both desktop and mobile, with clean typography and strong contrast.',
    '- Keep SVG paths clean and concise so the entire HTML finishes cleanly with closing </script>, </body>, and </html> tags.',
    '',
    'OUTPUT FORMAT (follow this EXACTLY — do NOT wrap HTML inside JSON!):',
    '===META===',
    '{"title": "Site Title", "summary": "Friendly 2-sentence launch summary from Byte to Boss", "highlights": ["Bullet 1", "Bullet 2", "Bullet 3"]}',
    '===HTML===',
    '<!DOCTYPE html>',
    '<html lang="en">',
    '...complete single-file HTML document...',
    '</html>',
  ].join('\n');

  const userPrompt = [
    `Boss Request: ${prompt}`,
    researchBrief ? `\nProfessor Pip's Research:\n${researchBrief.deliverable || researchBrief.summary}` : '',
    designData
      ? `\nMochi's Approved UI/UX Design Spec & Palette:\nPalette: ${JSON.stringify(designData.palette || [])}\nSpec:\n${designData.deliverable || designData.summary}`
      : '',
    feedback ? `\nBOSS DEV REVISION FEEDBACK (implement all of this!): ${feedback}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const { text, model } = await generateGeminiRaw({
    apiKey,
    preferredModel,
    systemInstruction,
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    jsonMode: false,
    temperature: 0.75,
    maxOutputTokens: 32768,
  });

  const fallbackTitle = designData?.title || researchBrief?.title || prompt.slice(0, 48);
  const extracted = extractBuiltWebsite(text, fallbackTitle);

  if (!extracted.html || !/<(html|body|div|section|main|header)[\s>]/i.test(extracted.html)) {
    throw new Error('Gemini did not return valid HTML for the website. Click Update Site to retry or switch to Gemini Helium / Gemini 4 Neon.');
  }

  return {
    title: extracted.title,
    summary:
      extracted.summary ||
      `Built "${extracted.title}" live with ${model} matching Mochi's approved design! Interact with the live preview below or open it in a new tab.`,
    highlights:
      extracted.highlights.length > 0
        ? extracted.highlights
        : [
            `Custom-built from scratch by Byte using ${model} for: "${prompt.slice(0, 70)}".`,
            "Implemented Mochi's approved visual palette & responsive layout.",
            'Interactive controls & bespoke inline visuals included — test right inside Boss Mail or pop open in a new tab!',
          ],
    previewHtml: extracted.html,
    deliverable: extracted.html,
    files: ['index.html'],
    model,
  };
}
