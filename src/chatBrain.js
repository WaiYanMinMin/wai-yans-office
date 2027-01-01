/**
 * Local Conversational Brain for Wai Yan's Office.
 *
 * Lets every AI agent have fun, natural small talk, answer questions about the
 * office/team/projects, and distinguish casual conversation from real tasks
 * (and multi-agent PM projects for Barnaby) even without a Gemini API key!
 */

const WORK_VERBS =
  /\b(make|build|create|design|develop|code|write|fix|debug|refactor|research|investigate|audit|analyze|analyse|test|launch|deploy|prototype|mockup|wireframe|redesign|generate|plan|ship|setup|set up|implement|draft|craft)\b/i;

const WORK_OBJECTS =
  /\b(website|web\s*app|app|site|page|landing|portfolio|store|shop|dashboard|ui|ux|mockup|logo|palette|design|feature|bug|api|endpoint|backend|frontend|component|button|card|form|report|brief|research|audit|plan|project|script|game|blog|menu|cafe|coffee|bakery|fitness|product)\b/i;

const SMALL_TALK_GUARDS =
  /^(hi|hey|hello|yo|sup|howdy|good\s*(morning|afternoon|evening|night)|what'?s\s*up|how\s+are\s+you|how'?s\s+it\s+going|how\s+is\s+your\s+day|how\s+you\s+doing|thanks|thank\s+you|thx|bye|goodbye|see\s+ya|nice\s+job|good\s+job|awesome|cool|lol|haha|nice|ok|okay|sure|yep|yeah|nope|really\??|seriously\??)\b/i;

function pick(list, seedOffset = 0) {
  const idx = Math.floor(Math.random() * list.length + seedOffset) % list.length;
  return list[idx];
}

export function classifyIntent(agentId, rawText) {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();

  // Explicit greetings or very short conversational replies stay as chat
  if (!text) return { action: 'chat' };
  if (SMALL_TALK_GUARDS.test(lower) && !WORK_VERBS.test(lower)) {
    return { action: 'chat' };
  }

  // Questions about opinions, jokes, coworkers, weather, food, status → chat!
  if (
    /\b(tell me a joke|funny|roast|how is|how are|how's|what do you think|do you like|favorite|favourite|coffee|boba|tea|lunch|dinner|eat|hungry|sleep|tired|weekend|weather|music|song|cat|movie|who are you|what is your role|what do you do|status|update|working on)\b/i.test(
      lower
    ) &&
    !/\b(make me|build me|create a|design a|research the|research how|develop a|fix the|audit our)\b/i.test(lower)
  ) {
    return { action: 'chat' };
  }

  // Check if the user is clearly asking for work / a project
  const hasWorkVerb = WORK_VERBS.test(lower);
  const hasWorkObj = WORK_OBJECTS.test(lower);
  const looksLikeRequest =
    (hasWorkVerb && hasWorkObj) ||
    /\b(make me|build me|create me|design me|can you (make|build|create|design|research|fix|develop|write))\b/i.test(lower) ||
    (hasWorkVerb && text.split(/\s+/).length >= 4 && !lower.endsWith('?'));

  if (looksLikeRequest) {
    if (agentId === 'barnaby') {
      return { action: 'start_project', task: text };
    }
    return { action: 'start_task', task: text };
  }

  return { action: 'chat' };
}

export function generateLocalSmallTalk(agentId, rawText, { history = [], activeProject = null, agentState = 'idle' } = {}) {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();
  const turnCount = history.length;

  // Project / status check
  if (/\b(status|progress|update|how is the project|where are we|what are you working on|working on)\b/i.test(lower)) {
    if (activeProject && activeProject.stage !== 'completed') {
      const stageDesc = {
        research: `Professor Pip is currently doing UX research for "${activeProject.title}" before handing it to Mochi.`,
        design: `Mochi is painting visual mockup pictures for "${activeProject.title}" based on Pip's research!`,
        awaiting_design_approval: `Mochi just sent visual mockup pictures for "${activeProject.title}" to your Boss Mail! Head to your desk to approve them so Byte can start coding.`,
        development: `Byte is actively coding "${activeProject.title}" and building the live interactive preview right now!`,
      }[activeProject.stage];
      if (agentId === 'barnaby') {
        return `Glad you asked, Boss! ${stageDesc} Everything is moving like clockwork.`;
      }
      return `Right now the squad is on "${activeProject.title}"—${stageDesc}`;
    }
    const idleMap = {
      byte: "All clear on my end, Boss! Just tuning my mechanical keyboard and waiting for a fun website or feature to build.",
      mochi: "I am mood-boarding warm pastel palettes right now! Tell me or Barnaby whenever you want new UI mockups.",
      pip: "Rather calm at the moment, chief! Sipping Earl Grey and keeping my magnifying glass polished for our next research brief.",
      barnaby: "Zero blockers on the sprint board, Boss! Say the word—like 'Make me a website'—and I will launch Pip, Mochi, and Byte into action!",
    };
    return idleMap[agentId] || "Ready whenever you are, Boss!";
  }

  // Greetings
  if (/^(hi|hey|hello|yo|sup|howdy|good\s*(morning|afternoon|evening))/i.test(lower)) {
    const greets = {
      byte: [
        "Hey Boss! Great to see you! Just finished my iced coffee—want to chat, or should we build something awesome?",
        "Yo Wai Yan! Welcome to my corner of the office. Everything's compiling smoothly today—how are you doing?",
      ],
      mochi: [
        "Hiii Boss! Your curly fringe is looking super sharp today! Just chatting, or dreaming up a new design?",
        "Hey Wai Yan! I was just sketching color palettes. Pull up a chair—what's on your mind?",
      ],
      pip: [
        "Good day, Boss! Always a pleasure when you stroll by. Care for a spot of tea and a quick chat?",
        "Ah, Wai Yan! Splendid timing. How is your day treating you so far?",
      ],
      barnaby: [
        "Heyyy Boss! Welcome to PM Headquarters! Boba is cold, sprint board is hot—how's the chief doing today?",
        "What's up Wai Yan! Being promoted to Project Manager feels awesome. Want to hang out, or kick off a new project for the team?",
      ],
    };
    return pick(greets[agentId] || greets.byte, turnCount);
  }

  // How are you / mood
  if (/\b(how are you|how's it going|how is your day|how you doing|doing today|feeling)\b/i.test(lower)) {
    const moods = {
      byte: [
        "Feeling super energized, Boss! Zero merge conflicts all morning, which is basically a miracle.",
        "Living the dream! My tests passed on the first try today, so I am officially unstoppable. How about you?",
      ],
      mochi: [
        "So good! The sunlight coming through the office windows is giving me major color-palette inspiration. How are you?",
        "Vibing at 100%! My cat Pixel slept on my sketchbook this morning, which is obviously good luck.",
      ],
      pip: [
        "Quite splendid indeed! My spectacles are freshly polished and my tea is at the ideal steeping temperature. And yourself, Boss?",
        "Doing wonderfully! Nothing perks up a detective like a tidy desk and a curious Boss dropping by.",
      ],
      barnaby: [
        "Honestly? Best day ever! Delegating work to Pip, Mochi, and Byte while sipping brown sugar boba is my true calling. How's the Boss?",
        "Cruising at peak PM energy! Everyone's happy, deadlines are chill, and I haven't even needed a nap yet.",
      ],
    };
    return pick(moods[agentId] || moods.byte, turnCount);
  }

  // Jokes / fun
  if (/\b(joke|funny|laugh|humor|humour|pun)\b/i.test(lower)) {
    const jokes = {
      byte: [
        "Why do programmers prefer dark mode? Because light attracts bugs! Heh, classic.",
        "A QA engineer walks into a bar, orders 0 beers, 999999 beers, and a lizard. Professor Pip does that to my code every Tuesday.",
      ],
      mochi: [
        "Why did the UI designer break up with the developer? Because there was no chemistry... and zero padding!",
        "My favorite horror story in two words: Comic Sans. Just kidding—unless you actually want a retro site!",
      ],
      pip: [
        "Why did the detective refuse to use global variables? Because he couldn't bear to see anyone leak the clues! Ho ho!",
        "Elementary humor, Boss: what do you call eight hobbits? A hobbyte! Byte groans every time I tell that one.",
      ],
      barnaby: [
        "What's a Project Manager's favorite exercise? Running out of scope! Don't worry Boss, I keep this team way tighter than that.",
        "You know why they promoted me from doing nothing to Project Manager? Because I already mastered the art of watching everyone else work!",
      ],
    };
    return pick(jokes[agentId] || jokes.byte, turnCount);
  }

  // Food, coffee, boba, tea, lunch
  if (/\b(coffee|boba|tea|lunch|food|pizza|donut|eat|hungry|drink|snack|matcha)\b/i.test(lower)) {
    const food = {
      byte: "Ooh, don't tempt me—I'm already on my second espresso from the office nook. Grab me a donut if you head over there!",
      mochi: "I am literally dreaming about an iced matcha latte right now! Maybe after our next design review we do a team coffee run?",
      pip: "A steaming pot of Earl Grey and a warm scone is the ultimate fuel for investigative brilliance, Boss.",
      barnaby: "Now you're speaking my language! Brown sugar boba with half ice is basically my secret Project Management fuel.",
    };
    return food[agentId] || "Coffee sounds amazing right about now, Boss!";
  }

  // Talking about coworkers or Barnaby's promotion
  if (/\b(barnaby|byte|mochi|pip|team|coworker|everyone|squad)\b/i.test(lower)) {
    const teamTalk = {
      byte: "Honestly, Barnaby becoming Project Manager actually works weirdly well! Pip researches, Mochi sends crisp pictures, and I just build and launch the live preview.",
      mochi: "I love this squad! Professor Pip always gives me the clearest UX research, Byte makes my mockups pixel-perfect, and Barnaby keeps the vibes super high.",
      pip: "A magnificent ensemble! Barnaby delegates with surprising flair, Mochi brings my research to life visually, and Byte turns it into running code.",
      barnaby: "Best dream team in town, Boss! Pip digs up the smart insights, Mochi designs gorgeous pictures for your approval, and Byte ships the live website!",
    };
    return teamTalk[agentId];
  }

  // Role / who are you
  if (/\b(who are you|what do you do|your role|your job|about yourself|help me)\b/i.test(lower)) {
    const bios = {
      byte: "I'm Byte, your Full-Stack Developer! Once you approve a design—or ask me directly—I write the code and launch a live interactive website preview so you can test it right away.",
      mochi: "I'm Mochi, your UI/UX Designer! I turn ideas and research into actual visual mockup pictures—desktop, mobile, and color boards—and email them to your desk for approval.",
      pip: "I'm Professor Pip, Researcher and QA Detective! I study user needs, competitors, and UX structure so Mochi and Byte always build the smartest version.",
      barnaby: "I'm Barnaby, your Project Manager! Just tell me something like 'Make me a website for a coffee shop'—I'll send Pip to research, Mochi to design pictures for your approval, and then automatically hand it to Byte to build and launch a live preview!",
    };
    return bios[agentId];
  }

  // Thanks / compliments / bye
  if (/\b(thank|thanks|awesome|great|amazing|cool|love it|nice|good job|bye|goodbye|see you|see ya|later)\b/i.test(lower)) {
    const warm = {
      byte: "Anytime, Boss! Holler whenever you want to chat or ship something live!",
      mochi: "Aww, thank you Boss! You always make this office the best place to create!",
      pip: "Much obliged, Wai Yan! I shall be right here if any mysteries—or projects—arise.",
      barnaby: "Appreciate you, Boss! Catch you in a bit—I'll keep the team board humming!",
    };
    return warm[agentId];
  }

  // Honest offline fallback when no Gemini API key is connected yet
  const openReplies = {
    byte: [
      `Right now I'm running on scripted offline replies, Boss! Click "Connect Gemini" above and paste your Gemini API key so we can actually talk like real people!`,
      `I'd love to have a real back-and-forth about that, Boss—connect your Gemini API key in the top-left pill and I'll switch to live Gemini!`,
    ],
    mochi: [
      `Ooh, I want to give you a real answer on that, Wai Yan! Connect your Gemini API key in the top-left button so I'm powered by live Gemini instead of offline scripts!`,
      `Right now I'm only in offline demo mode—paste your Gemini API key in "Connect Gemini" above and we can chat about anything like real coworkers!`,
    ],
    pip: [
      `A fascinating topic, Boss, though I am currently running in offline demo mode! Connect your Gemini API key in the top-left menu for genuine live conversation.`,
      `I'd love to discuss that properly with live Gemini, Wai Yan—click "Connect Gemini" above to wake up my full brain!`,
    ],
    barnaby: [
      `Hey Boss, I'm still in offline demo mode right now—click "Connect Gemini" in the top-left and paste your Gemini API key so we can actually talk like real people!`,
      `Want real human-like conversation instead of demo scripts? Paste your Gemini API key in "Connect Gemini" above and the whole squad goes live!`,
    ],
  };
  return pick(openReplies[agentId] || openReplies.byte, turnCount);
}
