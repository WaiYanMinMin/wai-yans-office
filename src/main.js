import './styles.css';
import { AGENTS, getAgentById } from './agents.js';
import { AntigravityClient } from './antigravityClient.js';
import { OfficeScene } from './officeScene.js';
import { soundEngine } from './soundEngine.js';
import { voiceEngine } from './voiceEngine.js';

// Modern Web Guidance: feature-detect popover support and conditionally polyfill only if missing
if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
  import('https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js').catch(() => {});
}

// Modern Web Guidance: fallback light-dismiss for <dialog closedby="any"> when browser lacks closedBy
function installDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) dialog.close();
    });
  }
}

installDialogLightDismissFallback();

// Accessible notification announcement via ariaNotify() with ARIA live region fallback
const srLive = document.getElementById('sr-live');
function announce(text) {
  if (typeof document.ariaNotify === 'function') {
    try {
      document.ariaNotify(text);
      return;
    } catch {
      // Fallback to live region
    }
  }
  if (srLive) {
    srLive.textContent = '';
    requestAnimationFrame(() => {
      srLive.textContent = text;
    });
  }
}

// DOM References
const viewport = document.getElementById('viewport');
const btnConnection = document.getElementById('btn-connection');
const connectionLabel = document.getElementById('connection-label');
const btnInbox = document.getElementById('btn-inbox');
const mailBadge = document.getElementById('mail-badge');
const btnAudio = document.getElementById('btn-audio');
const btnCinema = document.getElementById('btn-cinema');
const btnExitCinema = document.getElementById('btn-exit-cinema');
const rosterList = document.getElementById('roster-list');
const btnWalkBoss = document.getElementById('btn-walk-boss');

const projectTracker = document.getElementById('project-tracker');
const trackerTitle = document.getElementById('tracker-title');
const trackerSteps = document.getElementById('tracker-steps');

const subtitleBar = document.getElementById('subtitle-bar');
const subtitleSpeaker = document.getElementById('subtitle-speaker');
const subtitleText = document.getElementById('subtitle-text');

const proximityPill = document.getElementById('proximity-pill');
const proximityText = document.getElementById('proximity-text');
const proximityBtnLabel = document.getElementById('proximity-btn-label');
const btnProximityAction = document.getElementById('btn-proximity-action');

const agentDock = document.getElementById('agent-dock');
const dockDot = document.getElementById('dock-dot');
const dockName = document.getElementById('dock-name');
const dockRole = document.getElementById('dock-role');
const dockStatus = document.getElementById('dock-status');
const dockAiPill = document.getElementById('dock-ai-pill');
const dockChatLog = document.getElementById('dock-chat-log');
const quickPromptsEl = document.getElementById('quick-prompts');
const commandForm = document.getElementById('command-form');
const commandInput = document.getElementById('command-input');
const btnMic = document.getElementById('btn-mic');
const micLabel = document.getElementById('mic-label');
const voiceFeedback = document.getElementById('voice-feedback');
const btnCloseDock = document.getElementById('btn-close-dock');

const emailToast = document.getElementById('email-toast');
const toastTitle = document.getElementById('toast-title');
const toastSub = document.getElementById('toast-sub');
const toastOpenBtn = document.getElementById('toast-open-btn');

const inboxDialog = document.getElementById('inbox-dialog');
const inboxCountPill = document.getElementById('inbox-count-pill');
const inboxList = document.getElementById('inbox-list');
const inboxDetail = document.getElementById('inbox-detail');

const imageLightbox = document.getElementById('image-lightbox');
const lightboxTitle = document.getElementById('lightbox-title');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaption = document.getElementById('lightbox-caption');

const settingsDialog = document.getElementById('settings-dialog');
const settingsStatusBanner = document.getElementById('settings-status-banner');
const settingsModeTitle = document.getElementById('settings-mode-title');
const settingsModeDesc = document.getElementById('settings-mode-desc');
const geminiKeyForm = document.getElementById('gemini-key-form');
const inputGeminiKey = document.getElementById('input-gemini-key');
const selectGeminiModel = document.getElementById('select-gemini-model');
const btnFetchModels = document.getElementById('btn-fetch-models');
const inputCustomModel = document.getElementById('input-custom-model');
const selectVoiceMode = document.getElementById('select-voice-mode');
const btnTestVoice = document.getElementById('btn-test-voice');
const btnSaveGemini = document.getElementById('btn-save-gemini');
const geminiKeyFeedback = document.getElementById('gemini-key-feedback');
const settingsForm = document.getElementById('settings-form');
const inputBridgeUrl = document.getElementById('input-bridge-url');
const chkForceDemo = document.getElementById('chk-force-demo');
const btnCopySetup = document.getElementById('btn-copy-setup');
const setupCmd = document.getElementById('setup-cmd');

// App State
let activeAgentId = null;
let pendingHiddenReplyAgentId = null;
let selectedEmailId = null;
let nearbyTarget = null;
let audioEnabled = true;
let subtitleTimer = null;
let toastTimer = null;
let pendingToastEmail = null;
let latestToastEmailId = null;
let previewViewportMode = 'desktop'; // 'desktop' | 'mobile'

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showSubtitle(speaker, text, accentColor = '#FFD166', durationMs = 5400) {
  clearTimeout(subtitleTimer);
  subtitleSpeaker.textContent = speaker;
  subtitleSpeaker.style.background = accentColor;
  subtitleSpeaker.style.color = '#231914';
  subtitleText.textContent = text;
  subtitleBar.hidden = false;
  subtitleTimer = setTimeout(() => {
    subtitleBar.hidden = true;
  }, durationMs);
}

function showEmailToast(email) {
  if (document.querySelector('dialog[open]')) {
    pendingToastEmail = email;
    return;
  }
  latestToastEmailId = email.id;
  const sender = email.fromName.split(' (')[0];
  toastTitle.textContent =
    email.stage === 'design_approval'
      ? `🎨 Design Pictures from ${sender}`
      : email.stage === 'dev_delivery'
        ? `🚀 Live Website Ready from ${sender}`
        : `✉️ New Email from ${sender}`;
  toastSub.textContent = `"${email.subject}" — Open Boss Mail to review!`;
  try {
    emailToast.showPopover();
  } catch {
    emailToast.classList.add(':popover-open');
  }
  announce(`${toastTitle.textContent}. ${toastSub.textContent}.`);

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (!emailToast.contains(document.activeElement)) {
      hideEmailToast();
    }
  }, 7500);
}

function hideEmailToast() {
  clearTimeout(toastTimer);
  try {
    if (emailToast.matches(':popover-open')) emailToast.hidePopover();
  } catch {
    emailToast.classList.remove(':popover-open');
  }
}

function renderProjectTracker(project) {
  if (!project) {
    projectTracker.hidden = true;
    return;
  }
  projectTracker.hidden = false;
  trackerTitle.textContent = project.title || 'Active Project';

  const order = ['research', 'design', 'awaiting_design_approval', 'development', 'live_preview', 'completed'];
  const currentIdx = Math.max(0, order.indexOf(project.stage));

  const stages = [
    { label: '1. Research (Pip)', doneAt: 1, activeAt: 0 },
    { label: '2. UI Pictures (Mochi)', doneAt: 2, activeAt: 1 },
    { label: '3. Boss Approval', doneAt: 3, activeAt: 2 },
    { label: '4. Dev & Localhost (Byte)', doneAt: 5, activeAt: 3 },
  ];

  trackerSteps.innerHTML = stages
    .map((s) => {
      const isDone = currentIdx >= s.doneAt;
      const isActive = !isDone && (currentIdx === s.activeAt || (s.activeAt === 3 && currentIdx === 4));
      const icon = isDone ? '✓' : isActive ? '●' : '○';
      const cls = isDone ? 'is-done' : isActive ? 'is-active' : '';
      return `<div class="tracker-step ${cls}"><span>${icon}</span><span>${escapeHtml(s.label)}</span></div>`;
    })
    .join('');
}

// Initialize 3D Scene
const office = new OfficeScene(viewport, {
  onNearbyChange(target) {
    nearbyTarget = target;
    if (!target) {
      proximityPill.hidden = true;
      return;
    }
    if (activeAgentId && target.agentId === activeAgentId) {
      proximityPill.hidden = true;
      return;
    }
    if (target.type === 'boss_desk') {
      proximityText.textContent = 'At Your Executive Desk';
      proximityBtnLabel.textContent = office.isBossSitting ? 'Open Mail' : 'Sit & Check Mail';
    } else {
      proximityText.textContent = `Standing by ${target.name}`;
      proximityBtnLabel.textContent = `Chat with ${target.name}`;
    }
    proximityPill.hidden = false;
  },
  onInteractAgent(agentId) {
    openAgentDock(agentId);
  },
  onConversationEnd() {
    closeAgentDock(false);
  },
  onOpenBossInbox() {
    openInboxDialog();
  },
  onBossSitChange(sitting) {
    if (sitting) {
      showSubtitle('Boss', 'Sitting at my executive desk—checking Boss Mail...', '#93C5FD', 3200);
    }
  },
  onCameraModeChange(mode) {
    document.querySelectorAll('.cam-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === mode);
    });
  },
});

// Initialize Antigravity & PM Pipeline Client
const agyClient = new AntigravityClient({
  onConnectionChange({ connected, hasLiveGemini, bridgeHasGemini, mode, detail, bridgeUrl, geminiApiKey, geminiModel, forceDemo }) {
    inputBridgeUrl.value = bridgeUrl;
    if (inputGeminiKey && document.activeElement !== inputGeminiKey) {
      inputGeminiKey.value = geminiApiKey || '';
    }
    if (selectVoiceMode) {
      selectVoiceMode.value = voiceEngine.getVoiceMode();
    }
    voiceEngine.configure({
      geminiApiKey: forceDemo ? '' : geminiApiKey || '',
      bridgeUrl: connected && !forceDemo ? bridgeUrl : '',
      bridgeHasGemini: Boolean(connected && !forceDemo && bridgeHasGemini),
    });
    if (selectGeminiModel && geminiModel) {
      const hasOption = Array.from(selectGeminiModel.options).some((opt) => opt.value === geminiModel);
      if (hasOption) {
        selectGeminiModel.value = geminiModel;
        if (inputCustomModel) inputCustomModel.hidden = true;
      } else {
        selectGeminiModel.value = '__custom__';
        if (inputCustomModel) {
          inputCustomModel.hidden = false;
          inputCustomModel.value = geminiModel;
        }
      }
    }
    chkForceDemo.checked = forceDemo;

    if (hasLiveGemini || connected) {
      btnConnection.classList.remove('status-demo');
      btnConnection.classList.add('status-live');
      const label =
        connected && hasLiveGemini
          ? 'Live Gemini + Localhost'
          : hasLiveGemini
            ? `Live Gemini (${geminiModel || '2.5 Flash'})`
            : mode === 'sdk'
              ? 'Antigravity SDK'
              : mode === 'cli'
                ? 'Antigravity CLI'
                : 'Bridge Connected (No Gemini Key)';
      connectionLabel.textContent = label;
      settingsStatusBanner.classList.add('is-live');
      settingsModeTitle.textContent = `Connected: ${label}`;
      settingsModeDesc.textContent = detail;
    } else {
      btnConnection.classList.add('status-demo');
      btnConnection.classList.remove('status-live');
      connectionLabel.textContent = 'Connect Gemini';
      settingsStatusBanner.classList.remove('is-live');
      settingsModeTitle.textContent = 'Offline Studio Mode (Scripted Replies)';
      settingsModeDesc.textContent = detail;
    }

    if (dockAiPill) {
      if (hasLiveGemini) {
        dockAiPill.classList.remove('is-offline');
        dockAiPill.classList.add('is-live');
        dockAiPill.textContent = `✨ Live Gemini`;
        dockAiPill.title = `Powered by real ${geminiModel || 'gemini-2.5-flash'} — click for settings`;
      } else {
        dockAiPill.classList.remove('is-live');
        dockAiPill.classList.add('is-offline');
        dockAiPill.textContent = '⚠️ Offline • Connect Gemini';
        dockAiPill.title = 'Click to paste your Gemini API key for real human-like conversation';
      }
    }
  },
  onAgentState(agentId, state, statusText, progress) {
    office.setAgentState(agentId, state, statusText, progress);
    updateRosterUI(agentId, state, statusText);
    if (activeAgentId === agentId && statusText) {
      dockStatus.textContent = statusText;
    }
  },
  onProjectUpdated(project) {
    renderProjectTracker(project);
    if (inboxDialog.open) renderInbox();
  },
  onPmAnnouncement(agentId, text) {
    const agent = getAgentById(agentId) || getAgentById('barnaby');
    if (!agent || !text) return;
    voiceEngine.speak(text, agent.voice, {
      onStart: ({ durationMs } = {}) => {
        const displayMs = durationMs ? Math.max(4500, durationMs + 1400) : Math.max(6200, text.length * 68);
        showSubtitle(`${agent.name} (PM)`, text, agent.color, displayMs);
        office.showAgentSpeech(agent.id, text.slice(0, 74), displayMs);
        office.setAgentSpeaking(agent.id, true);
      },
      onEnd: () => {
        office.setAgentSpeaking(agent.id, false);
        clearTimeout(subtitleTimer);
        subtitleTimer = setTimeout(() => {
          subtitleBar.hidden = true;
        }, 1200);
      },
    });
  },
  onEmailReceived(email) {
    soundEngine.playEmailDing();
    const agent = getAgentById(email.agentId);
    const senderShort = agent ? agent.name : 'AI Agent';
    const bubbleMsg =
      email.stage === 'design_approval'
        ? 'Mockup pictures in Boss Mail! 🎨'
        : email.stage === 'dev_delivery'
          ? 'Live site ready in Boss Mail! 🚀'
          : 'Sent brief to Boss Mail! ✉️';
    office.showAgentSpeech(email.agentId, bubbleMsg, 4800);
    showEmailToast(email);
    if (email.stage !== 'research') {
      const firstSentence = email.summary.split(/(?<=[.!?])\s+/)[0] || email.summary;
      showSubtitle(senderShort, firstSentence, agent?.color || '#FFD166', 5400);
    }
    if (office.isBossSitting && !inboxDialog.open) {
      openInboxDialog(email.id);
    }
  },
  onEmailsUpdated(emails) {
    const unread = agyClient.getUnreadCount();
    office.setUnreadEmails(unread);
    mailBadge.textContent = String(unread);
    mailBadge.hidden = unread === 0;
    btnInbox.classList.toggle('has-unread', unread > 0);
    inboxCountPill.textContent = `${emails.length} ${emails.length === 1 ? 'message' : 'messages'}`;
    if (inboxDialog.open) {
      renderInbox();
    }
  },
});

// Build Right-Side Office Roster
const rosterItems = new Map();
AGENTS.forEach((agent) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'roster-item';
  btn.innerHTML = `
    <span class="roster-dot" style="background: ${agent.color}"></span>
    <span class="roster-meta">
      <strong>${escapeHtml(agent.name)}</strong>
      <small>${escapeHtml(agent.role)}</small>
    </span>
  `;
  btn.addEventListener('click', () => {
    office.walkToAgent(agent.id);
  });
  rosterList.appendChild(btn);
  rosterItems.set(agent.id, btn);
});

function updateRosterUI(agentId, state, statusText) {
  const btn = rosterItems.get(agentId);
  if (!btn) return;
  btn.classList.toggle('is-working', state === 'working' || state === 'coordinating');
  const small = btn.querySelector('small');
  const agent = getAgentById(agentId);
  if (small) {
    if (state === 'working' || state === 'coordinating') {
      small.textContent = statusText || 'Working...';
    } else {
      small.textContent = agent?.role || 'Ready';
    }
  }
}

function renderDockChatLog(agentId, { pendingBossText = '', pendingVoice = false } = {}) {
  const agent = getAgentById(agentId);
  const rawHistory = agyClient.getHistory(agentId) || [];
  let visibleHistory = rawHistory;

  // Hide the latest agent reply until TTS audio actually begins playing so text & voice appear in sync
  const isWaitingForVoice = pendingVoice || pendingHiddenReplyAgentId === agentId;
  if (isWaitingForVoice && visibleHistory.length > 0 && visibleHistory[visibleHistory.length - 1].role === 'model') {
    visibleHistory = visibleHistory.slice(0, -1);
  }

  const turns = [...visibleHistory.slice(-8)];
  if (pendingBossText) {
    const last = turns[turns.length - 1];
    if (!last || last.role !== 'user' || last.text !== pendingBossText) {
      turns.push({ role: 'user', text: pendingBossText });
    }
  }

  if (turns.length === 0 && !isWaitingForVoice) {
    dockChatLog.hidden = true;
    dockChatLog.innerHTML = '';
    return;
  }

  dockChatLog.hidden = false;
  const bubblesHtml = turns
    .map((turn) => {
      const isBoss = turn.role === 'user';
      return `
        <div class="chat-bubble ${isBoss ? 'from-boss' : 'from-agent'}">
          <strong>${escapeHtml(isBoss ? 'You (Boss)' : agent.name)}</strong>
          <span>${escapeHtml(turn.text)}</span>
        </div>
      `;
    })
    .join('');

  const waitingHtml = isWaitingForVoice
    ? `
      <div class="chat-bubble from-agent is-thinking">
        <strong>${escapeHtml(agent.name)}</strong>
        <span>${pendingBossText ? '💭 Thinking...' : '🎙️ Getting ready to speak...'}</span>
      </div>
    `
    : '';

  dockChatLog.innerHTML = bubblesHtml + waitingHtml;
  dockChatLog.scrollTop = dockChatLog.scrollHeight;
}

// Open / Close Agent Interactive Chat & Voice Dock
function openAgentDock(agentId) {
  const agent = getAgentById(agentId);
  if (!agent) return;
  activeAgentId = agentId;
  proximityPill.hidden = true;
  agentDock.hidden = false;
  voiceFeedback.hidden = true;

  dockDot.style.background = agent.color;
  dockName.textContent = agent.name;
  dockRole.textContent = agent.role;
  dockStatus.textContent = agent.isPM
    ? 'Chat casually OR say "Make me a website..." to kick off Pip → Mochi → Byte!'
    : 'Have small talk, ask questions, or assign a task in English!';

  renderDockChatLog(agentId);

  quickPromptsEl.innerHTML = '';
  agent.quickPrompts.forEach((prompt) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'prompt-chip';
    chip.textContent = prompt;
    chip.addEventListener('click', () => {
      submitMessageToAgent(agent.id, prompt);
    });
    quickPromptsEl.appendChild(chip);
  });

  office.focusConversation(agentId);
  soundEngine.playPop();
}

function closeAgentDock(clearCam = true) {
  if (voiceEngine.isListening) voiceEngine.cancelListening();
  activeAgentId = null;
  agentDock.hidden = true;
  if (clearCam) {
    office.focusConversation(null);
  }
}

async function submitMessageToAgent(agentId, rawText) {
  const cleaned = rawText.trim();
  if (!cleaned) return;
  const agent = getAgentById(agentId);
  if (!agent) return;

  commandInput.value = '';
  voiceFeedback.hidden = true;

  showSubtitle('Boss', cleaned, '#93C5FD', 3200);
  dockStatus.textContent = `${agent.name} is thinking...`;
  if (activeAgentId === agentId) {
    renderDockChatLog(agentId, { pendingBossText: cleaned, pendingVoice: true });
  }

  const response = await agyClient.talk(agentId, cleaned);
  if (!response) {
    if (activeAgentId === agentId) renderDockChatLog(agentId);
    return;
  }

  const reply = response.voiceReply || 'Got it, Boss!';
  const finalStatus =
    response.chatError && response.chatEngine !== 'gemini'
      ? `Gemini error: ${response.chatError}`
      : response.action === 'start_project'
        ? 'PM Pipeline launched! Pip → Mochi pictures → Boss Mail approval → Byte localhost!'
        : response.action === 'start_task'
          ? 'On it! Walk back to your office desk and listen for the Boss Mail ding!'
          : response.chatEngine === 'gemini'
            ? `Live reply via ${response.chatModel || 'Gemini'} — keep chatting!`
            : 'Offline demo reply — click "Connect Gemini" above for real human-like AI chat!';

  // Hold reply text until TTS voice playback actually begins so text, 3D bubble, and voice start in sync!
  pendingHiddenReplyAgentId = agentId;
  if (activeAgentId === agentId) {
    dockStatus.textContent = voiceEngine.hasStudioGeminiVoice()
      ? `${agent.name} is preparing natural voice...`
      : `${agent.name} is about to speak...`;
    renderDockChatLog(agentId, { pendingVoice: true });
  }

  const revealReplySynced = ({ durationMs } = {}) => {
    if (pendingHiddenReplyAgentId === agentId) {
      pendingHiddenReplyAgentId = null;
    }
    const displayMs = durationMs ? Math.max(4500, durationMs + 1400) : Math.max(6000, reply.length * 68);
    if (activeAgentId === agentId) {
      dockStatus.textContent = finalStatus;
      renderDockChatLog(agentId);
    }
    showSubtitle(agent.name, reply, agent.color, displayMs);
    office.showAgentSpeech(agentId, reply, displayMs);
    office.setAgentSpeaking(agentId, true);
  };

  voiceEngine.speak(reply, agent.voice, {
    onStart: revealReplySynced,
    onEnd: () => {
      office.setAgentSpeaking(agentId, false);
      clearTimeout(subtitleTimer);
      subtitleTimer = setTimeout(() => {
        subtitleBar.hidden = true;
      }, 1200);
    },
    onCancel: () => {
      if (pendingHiddenReplyAgentId === agentId) {
        pendingHiddenReplyAgentId = null;
      }
      if (activeAgentId === agentId) {
        dockStatus.textContent = finalStatus;
        renderDockChatLog(agentId);
      }
    },
  });
}

// Voice Mic Button (Tap to start speaking for as long as you want; tap again to stop & send!)
function toggleMicCapture() {
  if (!activeAgentId) return;
  const targetAgent = activeAgentId;

  if (voiceEngine.isListening) {
    voiceEngine.stopListening();
    btnMic.classList.remove('listening');
    micLabel.textContent = 'Speak';
    return;
  }

  voiceFeedback.hidden = true;
  const started = voiceEngine.startListening({
    onInterim(text) {
      commandInput.value = text;
      showSubtitle('Boss (Listening — tap Stop when done)', text, '#93C5FD', 15000);
    },
    onFinal(finalText) {
      commandInput.value = finalText;
      submitMessageToAgent(targetAgent, finalText);
    },
    onEnd() {
      btnMic.classList.remove('listening');
      micLabel.textContent = 'Speak';
    },
    onError(msg) {
      btnMic.classList.remove('listening');
      micLabel.textContent = 'Speak';
      voiceFeedback.textContent = msg;
      voiceFeedback.hidden = false;
    },
  });

  if (started) {
    btnMic.classList.add('listening');
    micLabel.textContent = 'Stop & Send';
    dockStatus.textContent = 'Mic is open — speak as long as you want, then tap Stop & Send (or Space)!';
  }
}

// Image Lightbox Helper (native <dialog>)
function openImageLightbox(url, title, caption) {
  lightboxTitle.textContent = title || 'Design Mockup Preview';
  lightboxImg.src = url;
  lightboxImg.alt = title || 'UI Design Mockup';
  lightboxCaption.textContent = caption || '';
  if (!imageLightbox.open) {
    imageLightbox.showModal();
  }
}

// UX-Friendly Boss Mail Rendering
function openInboxDialog(focusEmailId = null) {
  hideEmailToast();
  if (focusEmailId) {
    selectedEmailId = focusEmailId;
  } else if (!selectedEmailId && agyClient.emails.length > 0) {
    selectedEmailId = agyClient.emails[0].id;
  }
  renderInbox();
  if (!inboxDialog.open) {
    inboxDialog.showModal();
  }
}

function getStageBadge(email) {
  if (email.stage === 'design_approval') {
    return { cls: 'stage-design', label: '🎨 Design Pictures' };
  }
  if (email.stage === 'dev_delivery') {
    return { cls: 'stage-live', label: '🚀 Live Website' };
  }
  if (email.stage === 'research') {
    return { cls: 'stage-research', label: '🔎 Research Brief' };
  }
  return { cls: '', label: '✉️ Delivery' };
}

function renderPipelineStepper(email) {
  if (!email.projectId) return '';
  const project = agyClient.projects.get(email.projectId);
  const stage = project?.stage || email.stage;
  const order = ['research', 'design', 'awaiting_design_approval', 'development', 'live_preview', 'completed'];
  const idx = Math.max(0, order.indexOf(stage));
  const steps = [
    { label: '1. Pip Research', done: idx >= 1, cur: idx === 0 },
    { label: '2. Mochi Pictures', done: idx >= 2, cur: idx === 1 },
    { label: '3. Boss Approval', done: idx >= 3, cur: idx === 2 },
    { label: '4. Byte Localhost', done: idx >= 5, cur: idx === 3 || idx === 4 },
  ];
  return `
    <div class="pipeline-bar" aria-label="Project Pipeline Progress">
      ${steps
        .map(
          (s) =>
            `<div class="pipe-node ${s.done ? 'is-done' : s.cur ? 'is-current' : ''}"><span>${s.done ? '✓' : s.cur ? '●' : '○'}</span><span>${s.label}</span></div>`
        )
        .join('')}
    </div>
  `;
}

function renderInbox() {
  const emails = agyClient.emails;
  inboxCountPill.textContent = `${emails.length} ${emails.length === 1 ? 'message' : 'messages'}`;

  if (emails.length === 0) {
    inboxList.innerHTML = `<div style="padding:18px;font-size:0.82rem;color:#6e5e56;text-align:center;">Inbox is empty.<br/>Ask Barnaby (PM) to make a website!</div>`;
    inboxDetail.innerHTML = `
      <div class="inbox-empty">
        <div class="empty-envelope" aria-hidden="true">📬</div>
        <h2>No Work Emails Yet</h2>
        <p>Walk up to <strong>Barnaby (Project Manager)</strong> and say <em>"Make me a website for a coffee shop"</em>! He'll send <strong>Pip</strong> to research, pass it to <strong>Mochi</strong> for visual UI pictures, and once you approve, automatically hand it to <strong>Byte</strong> to build and launch live on localhost!</p>
      </div>
    `;
    return;
  }

  if (!emails.some((m) => m.id === selectedEmailId)) {
    selectedEmailId = emails[0].id;
  }

  inboxList.innerHTML = '';
  emails.forEach((email) => {
    const agent = getAgentById(email.agentId);
    const badge = getStageBadge(email);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `mail-row${email.id === selectedEmailId ? ' selected' : ''}${email.read ? '' : ' unread'}`;

    let statusLabel = '● Ready';
    let needsAction = false;
    if (email.status === 'approved') {
      statusLabel = email.stage === 'design_approval' ? '✓ Sent to Byte' : '✓ Approved';
    } else if (email.status === 'revision_requested') {
      statusLabel = '↻ Revising';
    } else if (email.stage === 'design_approval') {
      statusLabel = '● Approve Design';
      needsAction = true;
    } else if (email.stage === 'dev_delivery') {
      statusLabel = '● Check Live Site';
      needsAction = true;
    } else {
      statusLabel = '✓ Brief Sent';
    }

    row.innerHTML = `
      <div class="mail-row-top">
        <span class="mail-row-sender">
          <span class="sender-dot" style="background:${agent?.color || '#3B6EA5'}"></span>
          ${escapeHtml(email.fromName.split(' (')[0])}
        </span>
        <span>${escapeHtml(email.timestamp)}</span>
      </div>
      <div class="mail-row-subject">${escapeHtml(email.subject)}</div>
      <div class="mail-row-badges">
        <span class="stage-pill ${badge.cls}">${badge.label}</span>
        <span class="mail-row-status${needsAction ? ' needs-action' : ''}">${statusLabel}</span>
      </div>
    `;
    row.addEventListener('click', () => {
      selectedEmailId = email.id;
      agyClient.markRead(email.id);
      renderInbox();
    });
    inboxList.appendChild(row);
  });

  const active = emails.find((m) => m.id === selectedEmailId);
  if (!active) return;
  if (!active.read) agyClient.markRead(active.id);

  const agent = getAgentById(active.agentId);
  const badge = getStageBadge(active);

  // Highlights section (clean executive summary cards instead of walls of text!)
  const highlightsHtml =
    Array.isArray(active.highlights) && active.highlights.length > 0
      ? `<div class="highlights-grid">${active.highlights
          .map((h) => `<div class="highlight-item">✦ ${escapeHtml(h)}</div>`)
          .join('')}</div>`
      : '';

  // Mochi Visual Mockups Gallery + Palette
  let galleryHtml = '';
  if (Array.isArray(active.images) && active.images.length > 0) {
    const swatchesHtml =
      Array.isArray(active.palette) && active.palette.length > 0
        ? `<div class="palette-strip">${active.palette
            .map(
              (s) =>
                `<span class="swatch-chip"><span class="swatch-dot" style="background:${escapeHtml(s.hex)}"></span>${escapeHtml(s.name)} <code>${escapeHtml(s.hex)}</code></span>`
            )
            .join('')}</div>`
        : '';

    galleryHtml = `
      <section class="design-gallery-section" aria-label="Visual UI Mockup Pictures">
        <div class="section-label">
          <span>🖼️ Visual UI/UX Mockup Pictures</span>
          <span class="section-sub">Click any picture to inspect full-screen</span>
        </div>
        <div class="mockup-grid">
          ${active.images
            .map(
              (img, idx) => `
            <button type="button" class="mockup-card" data-img-index="${idx}">
              <img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.title)}" loading="lazy" />
              <div class="mockup-card-meta">
                <strong>${escapeHtml(img.title)}</strong>
                <small>${escapeHtml(img.caption || '')}</small>
              </div>
            </button>`
            )
            .join('')}
        </div>
        ${swatchesHtml}
      </section>
    `;
  }

  // Byte Live Localhost / Interactive Website Preview
  let livePreviewHtml = '';
  if (active.previewUrl || active.previewHtml) {
    const isRealLocalhost = active.previewUrl && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(active.previewUrl);
    const displayUrl = isRealLocalhost ? active.previewUrl : 'Live Interactive Website Preview';
    livePreviewHtml = `
      <section class="live-preview-card" aria-label="Live Website Preview">
        <div class="preview-toolbar">
          <a id="btn-open-live-site" class="preview-url-pill" href="${escapeHtml(active.previewUrl || '#')}" target="_blank" rel="noopener noreferrer">
            🌐 ${escapeHtml(displayUrl)} ↗
          </a>
          <div class="preview-controls">
            <button id="btn-vp-desktop" type="button" class="btn-chip ${previewViewportMode === 'desktop' ? 'btn-primary' : ''}">🖥️ Desktop</button>
            <button id="btn-vp-mobile" type="button" class="btn-chip ${previewViewportMode === 'mobile' ? 'btn-primary' : ''}">📱 Mobile</button>
            ${active.previewHtml ? `<button id="btn-download-site" type="button" class="btn-chip">⬇️ Download HTML</button>` : ''}
            <a class="btn-chip btn-success" href="${escapeHtml(active.previewUrl || '#')}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Open New Tab ↗</a>
          </div>
        </div>
        <div class="preview-stage">
          <iframe
            id="live-site-iframe"
            class="preview-iframe ${previewViewportMode === 'mobile' ? 'is-mobile' : ''}"
            title="Live Preview of ${escapeHtml(active.subject)}"
            sandbox="allow-scripts allow-forms allow-same-origin"
          ></iframe>
        </div>
      </section>
    `;
  }

  // File chips
  const filesHtml =
    Array.isArray(active.files) && active.files.length > 0
      ? `<div class="file-chips">${active.files.map((f) => `<span class="file-chip">📁 ${escapeHtml(f)}</span>`).join('')}</div>`
      : '';

  const toolItems = (active.toolLog || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('');

  // Tailored Action Bar
  const isDesign = active.stage === 'design_approval';
  const isDev = active.stage === 'dev_delivery';
  const approveText =
    active.status === 'approved'
      ? isDesign
        ? '✅ Approved & Handed Off to Byte!'
        : '🚀 Project Shipped!'
      : isDesign
        ? '✅ Approve Design & Hand Off to Byte (Dev) →'
        : isDev
          ? '🚀 Approve & Ship Live Website'
          : '✅ Approve & Send Kudos';

  const revPlaceholder = isDesign
    ? 'Ask Mochi to tweak colors, dark mode, vibe...'
    : isDev
      ? 'Ask Byte for a tweak on the live site...'
      : 'Ask for a follow-up or tweak...';

  const revBtnText = isDesign ? '↻ Revise Pictures' : isDev ? '↻ Update Site' : '↻ Request Revision';

  inboxDetail.innerHTML = `
    <div class="email-header-card">
      <div class="email-sender-wrap">
        <div class="email-avatar" style="background:${agent?.color || '#3B6EA5'}">${escapeHtml((agent?.name || 'A')[0])}</div>
        <div>
          <h2>${escapeHtml(active.subject)}</h2>
          <div class="email-meta">
            <span><strong>${escapeHtml(active.fromName)}</strong></span>
            <span>🕒 ${escapeHtml(active.timestamp)} (${active.durationSec}s)</span>
            <span>⚡ ${escapeHtml(active.backend)}</span>
          </div>
        </div>
      </div>
      <span class="stage-pill ${badge.cls}">${badge.label}</span>
    </div>

    ${renderPipelineStepper(active)}

    <div class="email-summary-card" style="border-left-color:${agent?.color || '#2EB89B'}">
      ${escapeHtml(active.summary)}
    </div>

    ${highlightsHtml}
    ${galleryHtml}
    ${livePreviewHtml}
    ${filesHtml}

    <details class="email-disclosure">
      <summary>Technical Details, Code &amp; Agent Steps (${(active.toolLog || []).length})</summary>
      <div class="disclosure-body">
        ${toolItems ? `<ul style="margin-bottom:10px">${toolItems}</ul>` : ''}
        <pre class="code-block">${escapeHtml(active.deliverable)}</pre>
      </div>
    </details>

    <div class="email-actions">
      <button id="btn-approve-work" type="button" class="btn-chip btn-success" ${active.status === 'approved' ? 'disabled' : ''}>
        ${approveText}
      </button>
      <input id="revision-feedback" type="text" class="revision-input" placeholder="${escapeHtml(revPlaceholder)}" />
      <button id="btn-revise-work" type="button" class="btn-chip">${revBtnText}</button>
    </div>
  `;

  // Wire iframe src / srcdoc safely
  const iframe = document.getElementById('live-site-iframe');
  if (iframe) {
    if (active.previewUrl && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(active.previewUrl)) {
      iframe.src = active.previewUrl;
    } else if (active.previewHtml) {
      iframe.srcdoc = active.previewHtml;
    } else if (active.previewUrl) {
      iframe.src = active.previewUrl;
    }
  }

  // Wire Desktop / Mobile viewport toggles
  document.getElementById('btn-vp-desktop')?.addEventListener('click', () => {
    previewViewportMode = 'desktop';
    renderInbox();
  });
  document.getElementById('btn-vp-mobile')?.addEventListener('click', () => {
    previewViewportMode = 'mobile';
    renderInbox();
  });
  document.getElementById('btn-download-site')?.addEventListener('click', () => {
    if (!active.previewHtml) return;
    const slug = (active.projectTitle || active.subject || 'website')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'website';
    const blob = new Blob([active.previewHtml], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${slug}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });

  // Wire Lightbox click on Mochi's mockup pictures
  inboxDetail.querySelectorAll('.mockup-card').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = Number(card.dataset.imgIndex);
      const img = active.images?.[idx];
      if (img) openImageLightbox(img.url, img.title, img.caption);
    });
  });

  // Wire Approve & Revise buttons
  document.getElementById('btn-approve-work')?.addEventListener('click', () => {
    soundEngine.playKudosFanfare();
    agyClient.reviewEmail(active.id, 'approve');
    renderInbox();
    if (isDesign) {
      inboxDialog.close();
      showSubtitle('Boss', 'Design approved! Watch Byte build & launch it live!', '#93C5FD', 4500);
    } else if (agent) {
      voiceEngine.speak('Woohoo! Thank you Boss! Ready for the next mission!', agent.voice);
    }
  });

  document.getElementById('btn-revise-work')?.addEventListener('click', () => {
    const feedback = document.getElementById('revision-feedback')?.value?.trim() || 'Please refine and polish.';
    agyClient.reviewEmail(active.id, 'revise', feedback);
    inboxDialog.close();
    showSubtitle('Boss', `Sent revision feedback to ${active.fromName.split(' (')[0]}: "${feedback}"`, '#93C5FD', 4000);
  });
}

// Event Listeners
btnMic.addEventListener('click', toggleMicCapture);

commandForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!activeAgentId) return;
  submitMessageToAgent(activeAgentId, commandInput.value);
});

btnCloseDock.addEventListener('click', () => closeAgentDock(true));

btnProximityAction.addEventListener('click', () => {
  if (!nearbyTarget) return;
  if (nearbyTarget.type === 'boss_desk') {
    office.sitAtBossDesk();
  } else if (nearbyTarget.type === 'agent') {
    openAgentDock(nearbyTarget.agentId);
  }
});

btnInbox.addEventListener('click', () => openInboxDialog());
btnWalkBoss.addEventListener('click', () => office.walkToBossDesk());
btnConnection.addEventListener('click', () => settingsDialog.showModal());

toastOpenBtn.addEventListener('click', () => {
  hideEmailToast();
  openInboxDialog(latestToastEmailId);
});

// Flush deferred toast & clear dialog returnValue (Modern Web Guidance)
[inboxDialog, settingsDialog, imageLightbox].forEach((dlg) => {
  dlg.addEventListener('close', () => {
    dlg.returnValue = '';
    if (pendingToastEmail && !document.querySelector('dialog[open]')) {
      const next = pendingToastEmail;
      pendingToastEmail = null;
      setTimeout(() => showEmailToast(next), 250);
    }
  });
});

// Camera Preset Buttons
const camButtons = Array.from(document.querySelectorAll('.cam-btn'));
function selectCamera(mode) {
  office.setCameraMode(mode);
  camButtons.forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));
}
camButtons.forEach((btn) => {
  btn.addEventListener('click', () => selectCamera(btn.dataset.cam));
});

// Audio & Voice Toggle
const iconAudioOn = document.getElementById('icon-audio-on');
const iconAudioOff = document.getElementById('icon-audio-off');
btnAudio.addEventListener('click', () => {
  audioEnabled = !audioEnabled;
  soundEngine.setMuted(!audioEnabled);
  voiceEngine.setTtsEnabled(audioEnabled);
  if (iconAudioOn) iconAudioOn.hidden = !audioEnabled;
  if (iconAudioOff) iconAudioOff.hidden = audioEnabled;
  btnAudio.setAttribute('aria-pressed', String(audioEnabled));
});

// Clean HUD Cinema Mode Toggle
function toggleCinemaMode(force = null) {
  const next = force === null ? !document.body.classList.contains('cinema-mode') : force;
  document.body.classList.toggle('cinema-mode', next);
  btnExitCinema.hidden = !next;
}
btnCinema.addEventListener('click', () => toggleCinemaMode(true));
btnExitCinema.addEventListener('click', () => toggleCinemaMode(false));

dockAiPill?.addEventListener('click', () => {
  settingsDialog.showModal();
  setTimeout(() => inputGeminiKey?.focus(), 60);
});

function getSelectedGeminiModel() {
  if (selectGeminiModel?.value === '__custom__') {
    return (inputCustomModel?.value || '').trim() || 'gemini-helium';
  }
  return selectGeminiModel?.value || 'gemini-helium';
}

selectGeminiModel?.addEventListener('change', () => {
  const isCustom = selectGeminiModel.value === '__custom__';
  if (inputCustomModel) {
    inputCustomModel.hidden = !isCustom;
    if (isCustom) inputCustomModel.focus();
  }
});

if (selectVoiceMode) {
  selectVoiceMode.value = voiceEngine.getVoiceMode();
  selectVoiceMode.addEventListener('change', () => {
    voiceEngine.configure({ voiceMode: selectVoiceMode.value });
  });
}

btnTestVoice?.addEventListener('click', () => {
  const keyDraft = inputGeminiKey?.value?.trim();
  if (keyDraft) {
    voiceEngine.configure({ geminiApiKey: keyDraft, voiceMode: selectVoiceMode?.value || 'gemini' });
  }
  const sampleAgent = getAgentById('barnaby');
  const prevLabel = btnTestVoice.textContent;
  btnTestVoice.textContent = '🔊 Speaking...';
  btnTestVoice.disabled = true;
  voiceEngine.speak(
    "Hey Boss! Sounds way more human now, right? Ready whenever you want to kick off our next big build!",
    sampleAgent.voice,
    {
      onEnd: () => {
        btnTestVoice.textContent = prevLabel;
        btnTestVoice.disabled = false;
      },
    }
  );
  setTimeout(() => {
    btnTestVoice.textContent = prevLabel;
    btnTestVoice.disabled = false;
  }, 9000);
});

btnFetchModels?.addEventListener('click', async () => {
  const key = inputGeminiKey.value.trim() || agyClient.geminiApiKey;
  geminiKeyFeedback.hidden = false;
  geminiKeyFeedback.className = 'key-feedback';
  geminiKeyFeedback.textContent = 'Fetching all Gemini models enabled on your API key...';
  btnFetchModels.disabled = true;

  try {
    const models = await agyClient.fetchAvailableModels(key);
    if (!models.length) {
      geminiKeyFeedback.className = 'key-feedback is-err';
      geminiKeyFeedback.textContent = 'No generative Gemini models were returned for this key.';
      return;
    }
    const prev = getSelectedGeminiModel();
    selectGeminiModel.innerHTML = '';
    models.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label;
      selectGeminiModel.appendChild(opt);
    });
    const customOpt = document.createElement('option');
    customOpt.value = '__custom__';
    customOpt.textContent = 'Custom model ID...';
    selectGeminiModel.appendChild(customOpt);

    if (models.some((m) => m.id === prev)) {
      selectGeminiModel.value = prev;
    }
    if (inputCustomModel) inputCustomModel.hidden = true;
    geminiKeyFeedback.className = 'key-feedback is-ok';
    geminiKeyFeedback.textContent = `✓ Loaded ${models.length} Gemini models from your account! Pick any model and click Test & Save.`;
  } catch (err) {
    geminiKeyFeedback.className = 'key-feedback is-err';
    geminiKeyFeedback.textContent = `✗ Could not load models: ${err?.message || err}`;
  } finally {
    btnFetchModels.disabled = false;
  }
});

// Direct Browser Gemini Key Test & Save
geminiKeyForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = inputGeminiKey.value.trim();
  const model = getSelectedGeminiModel();

  geminiKeyFeedback.hidden = false;
  geminiKeyFeedback.className = 'key-feedback';
  geminiKeyFeedback.textContent = key ? `Testing ${model}...` : 'Clearing saved Gemini key...';
  btnSaveGemini.disabled = true;

  try {
    const res = await agyClient.saveGeminiKey(key, model);
    if (res.cleared) {
      geminiKeyFeedback.className = 'key-feedback is-ok';
      geminiKeyFeedback.textContent = 'Cleared saved Gemini key. Switched to Offline Studio Mode.';
    } else {
      geminiKeyFeedback.className = 'key-feedback is-ok';
      const note = res.fallbackReason ? ` (Note: ${model} wasn't enabled on this key, so switched to ${res.model})` : '';
      geminiKeyFeedback.textContent = `✓ Connected using ${res.model}!${note} Barnaby says: "${res.sampleReply}"`;
    }
  } catch (err) {
    geminiKeyFeedback.className = 'key-feedback is-err';
    geminiKeyFeedback.textContent = `✗ Could not connect to Gemini: ${err?.message || err}`;
  } finally {
    btnSaveGemini.disabled = false;
  }
});

// Settings Form & Quick Helpers
settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  chkForceDemo.checked = false;
  await agyClient.setConfig({
    bridgeUrl: inputBridgeUrl.value.trim() || 'http://127.0.0.1:8765',
    forceDemo: false,
  });
});

chkForceDemo.addEventListener('change', async () => {
  await agyClient.setConfig({ forceDemo: chkForceDemo.checked });
});

btnCopySetup.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(setupCmd.textContent);
    btnCopySetup.textContent = 'Copied ✓';
    setTimeout(() => {
      btnCopySetup.textContent = 'Copy Command';
    }, 1800);
  } catch {
    btnCopySetup.textContent = 'Select & Copy';
  }
});

document.getElementById('btn-trigger-pm-demo')?.addEventListener('click', () => {
  settingsDialog.close();
  selectCamera('overview');
  submitMessageToAgent('barnaby', 'Make me a website for a specialty coffee shop');
});

document.getElementById('btn-trigger-demo-mail')?.addEventListener('click', () => {
  settingsDialog.close();
  submitMessageToAgent('mochi', 'Design visual UI mockups for a cozy bakery website');
});

document.getElementById('btn-jump-barnaby')?.addEventListener('click', () => {
  settingsDialog.close();
  selectCamera('barnaby');
});

// Keyboard Shortcuts (1-4 Cameras, H Clean HUD, M Inbox, Space Mic when talking)
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (document.querySelector('dialog[open]')) return;

  const k = e.key.toLowerCase();
  if (k === '1') selectCamera('follow');
  else if (k === '2') selectCamera('overview');
  else if (k === '3') selectCamera('barnaby');
  else if (k === '4') selectCamera('boss');
  else if (k === 'h') toggleCinemaMode();
  else if (k === 'm') openInboxDialog();
  else if (k === ' ' && activeAgentId) {
    e.preventDefault();
    toggleMicCapture();
  }
});

// Startup connection + welcome subtitle
agyClient.connect();
setTimeout(() => {
  showSubtitle(
    'Welcome Boss!',
    'Chat freely with anyone—or tell Barnaby (Project Manager) "Make me a website" to watch Pip, Mochi & Byte build it live!',
    '#FFD166',
    6800
  );
}, 600);
