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

const settingsDialog = document.getElementById('settings-dialog');
const settingsStatusBanner = document.getElementById('settings-status-banner');
const settingsModeTitle = document.getElementById('settings-mode-title');
const settingsModeDesc = document.getElementById('settings-mode-desc');
const settingsForm = document.getElementById('settings-form');
const inputBridgeUrl = document.getElementById('input-bridge-url');
const chkForceDemo = document.getElementById('chk-force-demo');
const btnCopySetup = document.getElementById('btn-copy-setup');
const setupCmd = document.getElementById('setup-cmd');

// App State
let activeAgentId = null;
let selectedEmailId = null;
let nearbyTarget = null;
let audioEnabled = true;
let subtitleTimer = null;
let toastTimer = null;
let pendingToastEmail = null;

function showSubtitle(speaker, text, accentColor = '#FFD166', durationMs = 5200) {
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
  // Modern Web Guidance: suppress toasts while a modal dialog is open; show when dismissed
  if (document.querySelector('dialog[open]')) {
    pendingToastEmail = email;
    return;
  }
  toastTitle.textContent = `New Email from ${email.fromName.split(' (')[0]}`;
  toastSub.textContent = `"${email.subject}" — Walk back to your office desk to review!`;
  try {
    emailToast.showPopover();
  } catch {
    emailToast.classList.add(':popover-open');
  }
  announce(`${toastTitle.textContent}. ${toastSub.textContent}. Actions available.`);

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (!emailToast.contains(document.activeElement)) {
      hideEmailToast();
    }
  }, 6500);
}

function hideEmailToast() {
  clearTimeout(toastTimer);
  try {
    if (emailToast.matches(':popover-open')) emailToast.hidePopover();
  } catch {
    emailToast.classList.remove(':popover-open');
  }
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
      proximityBtnLabel.textContent = `Talk to ${target.name}`;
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
      showSubtitle('Boss', 'Sitting at my executive desk—checking Antigravity Mail...', '#93C5FD', 3200);
    }
  },
  onCameraModeChange(mode) {
    document.querySelectorAll('.cam-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === mode);
    });
  },
});

// Initialize Antigravity Bridge Client
const agyClient = new AntigravityClient({
  onConnectionChange({ connected, mode, detail, bridgeUrl, forceDemo }) {
    inputBridgeUrl.value = bridgeUrl;
    chkForceDemo.checked = forceDemo;

    if (connected) {
      btnConnection.classList.remove('status-demo');
      btnConnection.classList.add('status-live');
      const label = mode === 'sdk' ? 'Antigravity Live SDK' : mode === 'cli' ? 'Antigravity CLI' : 'Bridge Connected';
      connectionLabel.textContent = label;
      settingsStatusBanner.classList.add('is-live');
      settingsModeTitle.textContent = `Connected: ${label}`;
      settingsModeDesc.textContent = `Live workspace: ${detail || 'Active repo'}. Voice orders run real Antigravity agents!`;
    } else {
      btnConnection.classList.add('status-demo');
      btnConnection.classList.remove('status-live');
      connectionLabel.textContent = 'Social Demo Mode';
      settingsStatusBanner.classList.remove('is-live');
      settingsModeTitle.textContent = 'Built-in Social Demo Mode';
      settingsModeDesc.textContent = detail;
    }
  },
  onAgentState(agentId, state, statusText, progress) {
    office.setAgentState(agentId, state, statusText, progress);
    updateRosterUI(agentId, state, statusText);
    if (activeAgentId === agentId && statusText) {
      dockStatus.textContent = statusText;
    }
  },
  onEmailReceived(email) {
    soundEngine.playEmailDing();
    const agent = getAgentById(email.agentId);
    const senderShort = agent ? agent.name : 'AI Agent';
    showSubtitle(senderShort, `Boss! I finished "${email.prompt.slice(0, 48)}" and emailed your office PC!`, agent?.color || '#FFD166', 5400);
    office.showAgentSpeech(email.agentId, 'Sent to your Boss PC! ✉️', 4500);
    showEmailToast(email);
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
      <strong>${agent.name}</strong>
      <small>${agent.slacker ? 'Doing nothing...' : agent.role}</small>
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
  btn.classList.toggle('is-working', state === 'working');
  const small = btn.querySelector('small');
  const agent = getAgentById(agentId);
  if (small) {
    if (state === 'working') {
      small.textContent = statusText || 'Working...';
    } else if (agent?.slacker) {
      small.textContent = 'Doing literally nothing';
    } else {
      small.textContent = agent?.role || 'Ready';
    }
  }
}

// Open / Close Agent Voice Interaction Dock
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
  dockStatus.textContent = agent.slacker
    ? 'Warning: Probably will refuse to work and sip boba instead.'
    : 'Press Speak (or Space) and give a command in English!';

  quickPromptsEl.innerHTML = '';
  agent.quickPrompts.forEach((prompt) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'prompt-chip';
    chip.textContent = prompt;
    chip.addEventListener('click', () => {
      submitCommandToAgent(agent.id, prompt);
    });
    quickPromptsEl.appendChild(chip);
  });

  office.focusConversation(agentId);
  soundEngine.playPop();
}

function closeAgentDock(clearCam = true) {
  if (voiceEngine.isListening) voiceEngine.stopListening();
  activeAgentId = null;
  agentDock.hidden = true;
  if (clearCam) {
    office.focusConversation(null);
  }
}

async function submitCommandToAgent(agentId, promptText) {
  const cleaned = promptText.trim();
  if (!cleaned) return;
  const agent = getAgentById(agentId);
  if (!agent) return;

  commandInput.value = '';
  voiceFeedback.hidden = true;

  // Show Boss's spoken command in the cinematic subtitle bar
  showSubtitle('Boss', cleaned, '#93C5FD', 3200);
  dockStatus.textContent = `${agent.name} is answering...`;

  const response = await agyClient.sendCommand(agentId, cleaned);
  if (!response) return;

  const reply = response.voiceReply || 'On it, boss!';

  if (response.slacker) {
    soundEngine.playSlackerBoing();
    dockStatus.textContent = 'Barnaby declined to work (0% productivity maintained).';
  } else {
    dockStatus.textContent = 'Started working! Walk back to your office & wait for the email ding!';
  }

  // Speak back in English with character-tuned voice + mouth/speech-bubble sync!
  setTimeout(() => {
    showSubtitle(agent.name, reply, agent.color, 6500);
    office.showAgentSpeech(agentId, reply, 6000);
    voiceEngine.speak(reply, agent.voice, {
      onStart: () => office.setAgentSpeaking(agentId, true),
      onEnd: () => office.setAgentSpeaking(agentId, false),
    });
  }, 450);
}

// Voice Mic Button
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
      showSubtitle('Boss (Speaking...)', text, '#93C5FD', 4000);
    },
    onFinal(finalText) {
      commandInput.value = finalText;
      submitCommandToAgent(targetAgent, finalText);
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
    micLabel.textContent = 'Listening...';
  }
}

// Inbox Rendering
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

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderInbox() {
  const emails = agyClient.emails;
  inboxCountPill.textContent = `${emails.length} ${emails.length === 1 ? 'message' : 'messages'}`;

  if (emails.length === 0) {
    inboxList.innerHTML = `<div style="padding:18px;font-size:0.82rem;color:#6e5e56;text-align:center;">Inbox is empty.<br/>Assign a task to an AI agent!</div>`;
    inboxDetail.innerHTML = `
      <div class="inbox-empty">
        <div class="empty-envelope" aria-hidden="true">📬</div>
        <h2>No Work Emails Yet</h2>
        <p>Walk up to <strong>Byte</strong>, <strong>Mochi</strong>, or <strong>Professor Pip</strong> and speak a command in English. Return to your Boss desk and their finished work will show up here!</p>
        <p class="empty-tip">(P.S. Barnaby has never sent an email in his entire career.)</p>
      </div>
    `;
    return;
  }

  if (!emails.some((m) => m.id === selectedEmailId)) {
    selectedEmailId = emails[0].id;
  }

  inboxList.innerHTML = '';
  emails.forEach((email) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `mail-row${email.id === selectedEmailId ? ' selected' : ''}${email.read ? '' : ' unread'}`;
    const statusLabel =
      email.status === 'approved'
        ? '✓ Approved'
        : email.status === 'revision_requested'
          ? '↻ Revision Sent'
          : '● Needs Review';
    row.innerHTML = `
      <div class="mail-row-top">
        <span class="mail-row-sender">${escapeHtml(email.fromName.split(' (')[0])}</span>
        <span>${escapeHtml(email.timestamp)}</span>
      </div>
      <div class="mail-row-subject">${escapeHtml(email.subject)}</div>
      <div class="mail-row-status">${statusLabel}</div>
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

  const filesHtml =
    Array.isArray(active.files) && active.files.length > 0
      ? `<span>📁 ${active.files.map(escapeHtml).join(', ')}</span>`
      : '';

  const toolItems = (active.toolLog || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('');

  inboxDetail.innerHTML = `
    <div class="email-header">
      <h2>${escapeHtml(active.subject)}</h2>
      <div class="email-meta">
        <span><strong>From:</strong> ${escapeHtml(active.fromName)}</span>
        <span><strong>Time:</strong> ${escapeHtml(active.timestamp)} (${active.durationSec}s)</span>
        <span><strong>Engine:</strong> ${escapeHtml(active.backend)}</span>
        ${filesHtml}
      </div>
    </div>

    <div class="email-summary">${escapeHtml(active.summary)}</div>

    <pre class="code-block">${escapeHtml(active.deliverable)}</pre>

    <details class="tool-log">
      <summary>Agent Activity & Antigravity Steps (${(active.toolLog || []).length})</summary>
      <ul>${toolItems}</ul>
    </details>

    <div class="email-actions">
      <button id="btn-approve-work" type="button" class="btn-chip btn-success" ${active.status === 'approved' ? 'disabled' : ''}>
        ${active.status === 'approved' ? '🎉 Kudos Sent!' : '✅ Approve & Send Kudos'}
      </button>
      <input id="revision-feedback" type="text" class="revision-input" placeholder="Or ask for a tweak..." />
      <button id="btn-revise-work" type="button" class="btn-chip">↻ Request Revision</button>
    </div>
  `;

  document.getElementById('btn-approve-work')?.addEventListener('click', () => {
    soundEngine.playKudosFanfare();
    agyClient.reviewEmail(active.id, 'approve');
    renderInbox();
    const agent = getAgentById(active.agentId);
    if (agent) {
      voiceEngine.speak('Woohoo! Thank you boss! Ready for the next mission!', agent.voice);
    }
  });

  document.getElementById('btn-revise-work')?.addEventListener('click', () => {
    const feedback = document.getElementById('revision-feedback')?.value || 'Please refine and polish.';
    agyClient.reviewEmail(active.id, 'revise', feedback);
    inboxDialog.close();
    showSubtitle('Boss', `Sent revision feedback back to ${active.fromName.split(' (')[0]}!`, '#93C5FD', 3500);
  });
}

// Event Listeners
btnMic.addEventListener('click', toggleMicCapture);

commandForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!activeAgentId) return;
  submitCommandToAgent(activeAgentId, commandInput.value);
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
  office.walkToBossDesk();
});

// Flush deferred toast after modal dialog closes
[inboxDialog, settingsDialog].forEach((dlg) => {
  dlg.addEventListener('close', () => {
    dlg.returnValue = '';
    if (pendingToastEmail) {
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

// Clean HUD Cinema Mode Toggle (for crisp social media screen recording!)
function toggleCinemaMode(force = null) {
  const next = force === null ? !document.body.classList.contains('cinema-mode') : force;
  document.body.classList.toggle('cinema-mode', next);
  btnExitCinema.hidden = !next;
}
btnCinema.addEventListener('click', () => toggleCinemaMode(true));
btnExitCinema.addEventListener('click', () => toggleCinemaMode(false));

// Settings Form & Creator Extras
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

document.getElementById('btn-trigger-snore')?.addEventListener('click', () => {
  settingsDialog.close();
  selectCamera('barnaby');
  soundEngine.playSnore();
  office.showAgentSpeech('barnaby', 'Zzz... syncing with my pillow...', 4500);
  showSubtitle('Barnaby', 'Zzz... sorry boss, dreaming about coffee...', '#FF7E47', 4500);
});

document.getElementById('btn-trigger-demo-mail')?.addEventListener('click', () => {
  settingsDialog.close();
  agyClient.sendCommand('byte', 'Build a quick hello-world status widget');
  showSubtitle('Byte', 'On it boss! Finishing a demo task to send to your office PC!', '#2EB89B', 4200);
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

// Startup connection probe + friendly welcome subtitle
agyClient.connect();
setTimeout(() => {
  showSubtitle(
    'Welcome Boss!',
    'Walk up to Byte, Mochi, Pip—or catch Barnaby doing nothing! Click any desk or use WASD.',
    '#FFD166',
    6200
  );
}, 600);
