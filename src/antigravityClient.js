import { getAgentById } from './agents.js';
import { classifyIntent, generateLocalSmallTalk } from './chatBrain.js';
import {
  buildInteractiveWebsite,
  buildResearchBrief,
  buildVisualDesignMockups,
  inferProjectBlueprint,
} from './visualStudio.js';

/**
 * Antigravity Client:
 * - Connects to local `server/antigravity_bridge.py` (REST + WebSocket) when running
 * - Supports natural small-talk conversation memory, autonomous Barnaby PM pipeline,
 *   Mochi's visual UI mockup pictures, and Byte's live localhost / interactive previews!
 */
export class AntigravityClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.bridgeUrl = localStorage.getItem('agy_office_bridge_url') || 'http://127.0.0.1:8765';
    this.forceDemo = localStorage.getItem('agy_office_force_demo') === 'true';
    this.connected = false;
    this.bridgeMode = 'demo'; // 'sdk' | 'cli' | 'gemini' | 'demo'
    this.workspace = '';
    this.ws = null;
    this.emails = [];
    this.projects = new Map();
    this.activeProjectId = null;
    this.histories = new Map(); // agentId -> [{ role: 'user'|'model', text }]
    this.activeDemoTimers = new Map();
  }

  getHistory(agentId) {
    if (!this.histories.has(agentId)) this.histories.set(agentId, []);
    return this.histories.get(agentId);
  }

  _pushHistory(agentId, role, text) {
    const list = this.getHistory(agentId);
    list.push({ role, text, time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) });
    if (list.length > 24) list.splice(0, list.length - 24);
  }

  getActiveProject() {
    if (!this.activeProjectId) return null;
    return this.projects.get(this.activeProjectId) || null;
  }

  async connect(probeBridge = false) {
    this._disconnectWs();
    if (this.forceDemo || !probeBridge) {
      this._setStatus(
        false,
        'demo',
        'Demo Mode — chat freely, run the full PM pipeline, or click Connect for Live Gemini + Localhost.'
      );
      return false;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2200);
      const res = await fetch(`${this.bridgeUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) throw new Error('Bridge unhealthy');

      const info = await res.json();
      this.connected = true;
      this.bridgeMode = info.mode || 'gemini';
      this.workspace = info.workspace || '';
      this._setStatus(true, this.bridgeMode, this.workspace);
      this._connectWs();
      await this._syncBridgeData();
      return true;
    } catch {
      this.connected = false;
      this.bridgeMode = 'demo';
      this._setStatus(false, 'demo', 'Could not reach local bridge — staying in Demo Mode.');
      return false;
    }
  }

  _setStatus(connected, mode, detail) {
    this.connected = connected;
    this.handlers.onConnectionChange?.({
      connected,
      mode,
      detail,
      bridgeUrl: this.bridgeUrl,
      forceDemo: this.forceDemo,
    });
  }

  _disconnectWs() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  _connectWs() {
    const wsUrl = this.bridgeUrl.replace(/^http/i, 'ws') + '/ws';
    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          this._handleWsEvent(msg.type, msg.payload);
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
          if (this.connected) {
            this._setStatus(false, 'demo', 'Bridge disconnected — switched to Demo Mode.');
          }
        }
      };
    } catch {
      // ignore
    }
  }

  _handleWsEvent(type, payload) {
    if (type === 'connected') {
      if (Array.isArray(payload.emails)) {
        this.emails = payload.emails;
        this.handlers.onEmailsUpdated?.(this.emails);
      }
      if (Array.isArray(payload.projects) && payload.projects.length > 0) {
        payload.projects.forEach((p) => this.projects.set(p.id, p));
        this.activeProjectId = payload.projects[payload.projects.length - 1].id;
        this.handlers.onProjectUpdated?.(this.getActiveProject());
      }
    } else if (type === 'agent_state') {
      this.handlers.onAgentState?.(
        payload.agentId,
        payload.state,
        payload.statusText || (payload.state === 'working' ? 'Working...' : null)
      );
    } else if (type === 'agent_thought') {
      this.handlers.onAgentState?.(payload.agentId, 'working', payload.text, payload.progress);
    } else if (type === 'project_updated' && payload.project) {
      this.projects.set(payload.project.id, payload.project);
      this.activeProjectId = payload.project.id;
      this.handlers.onProjectUpdated?.(payload.project);
    } else if (type === 'pm_announcement') {
      this.handlers.onPmAnnouncement?.(payload.agentId || 'barnaby', payload.text);
    } else if (type === 'email_received' && payload.email) {
      this.emails.unshift(payload.email);
      this.handlers.onEmailReceived?.(payload.email);
      this.handlers.onEmailsUpdated?.(this.emails);
    }
  }

  async _syncBridgeData() {
    try {
      const [mailRes, projRes] = await Promise.all([
        fetch(`${this.bridgeUrl}/api/emails`),
        fetch(`${this.bridgeUrl}/api/projects`),
      ]);
      if (mailRes.ok) {
        const data = await mailRes.json();
        if (Array.isArray(data.emails)) {
          this.emails = data.emails;
          this.handlers.onEmailsUpdated?.(this.emails);
        }
      }
      if (projRes.ok) {
        const pdata = await projRes.json();
        if (Array.isArray(pdata.projects) && pdata.projects.length > 0) {
          pdata.projects.forEach((p) => this.projects.set(p.id, p));
          this.activeProjectId = pdata.projects[pdata.projects.length - 1].id;
          this.handlers.onProjectUpdated?.(this.getActiveProject());
        }
      }
    } catch {
      // ignore
    }
  }

  setConfig({ bridgeUrl, forceDemo }) {
    if (bridgeUrl) {
      this.bridgeUrl = bridgeUrl.replace(/\/+$/, '');
      localStorage.setItem('agy_office_bridge_url', this.bridgeUrl);
    }
    if (typeof forceDemo === 'boolean') {
      this.forceDemo = forceDemo;
      localStorage.setItem('agy_office_force_demo', String(forceDemo));
    }
    return this.connect(!this.forceDemo);
  }

  /**
   * Natural conversational entry point: supports small talk, questions,
   * direct tasks, and Barnaby's autonomous multi-agent PM pipeline.
   */
  async talk(agentId, rawMessage) {
    const agent = getAgentById(agentId);
    const message = String(rawMessage || '').trim();
    if (!agent || !message) return null;

    const historyBefore = this.getHistory(agentId).map((h) => ({ role: h.role, text: h.text }));
    this._pushHistory(agentId, 'user', message);

    if (this.connected && !this.forceDemo) {
      try {
        const res = await fetch(`${this.bridgeUrl}/api/agents/${agentId}/talk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, history: historyBefore }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.voiceReply) this._pushHistory(agentId, 'model', data.voiceReply);
          if (data.project) {
            this.projects.set(data.project.id, data.project);
            this.activeProjectId = data.project.id;
            this.handlers.onProjectUpdated?.(data.project);
          }
          return data;
        }
      } catch {
        // Fall back smoothly to local brain
      }
    }

    // Built-in Smart Demo Mode
    const intent = classifyIntent(agentId, message);

    if (intent.action === 'chat') {
      const reply = generateLocalSmallTalk(agentId, message, {
        history: historyBefore,
        activeProject: this.getActiveProject(),
      });
      this._pushHistory(agentId, 'model', reply);
      return {
        agentId,
        action: 'chat',
        voiceReply: reply,
        mode: 'demo',
      };
    }

    if (intent.action === 'start_project' || agent.isPM) {
      const bp = inferProjectBlueprint(intent.task || message);
      const reply = `Love this idea, Boss! I'm spinning up "${bp.brand}" right now—sending Professor Pip to research first, then Mochi will email you visual mockup pictures to approve before Byte builds and launches it live!`;
      this._pushHistory(agentId, 'model', reply);
      const project = this._startDemoPmPipeline(intent.task || message);
      return {
        agentId,
        action: 'start_project',
        voiceReply: reply,
        project,
        mode: 'demo',
      };
    }

    // Direct work task to Byte, Mochi, or Pip
    const ack = agent.ackLines[Math.floor(Math.random() * agent.ackLines.length)];
    this._pushHistory(agentId, 'model', ack);
    this._scheduleDemoSingleTask(agent, intent.task || message);
    return {
      agentId,
      action: 'start_task',
      voiceReply: ack,
      mode: 'demo',
    };
  }

  // Backward-compatible alias used by quick demo triggers
  sendCommand(agentId, prompt) {
    return this.talk(agentId, prompt);
  }

  _clearAgentTimers(agentId) {
    const prev = this.activeDemoTimers.get(agentId) || [];
    prev.forEach((id) => clearTimeout(id));
    this.activeDemoTimers.set(agentId, []);
  }

  _addTimer(agentId, fn, ms) {
    const list = this.activeDemoTimers.get(agentId) || [];
    const id = setTimeout(fn, ms);
    list.push(id);
    this.activeDemoTimers.set(agentId, list);
    return id;
  }

  _startDemoPmPipeline(prompt) {
    const bp = inferProjectBlueprint(prompt);
    const pid = `proj-${Date.now().toString(36)}`;
    const project = {
      id: pid,
      title: bp.brand,
      prompt,
      stage: 'research',
      research: null,
      design: null,
      dev: null,
      createdAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };
    this.projects.set(pid, project);
    this.activeProjectId = pid;
    this.handlers.onProjectUpdated?.(project);

    // Barnaby coordinates!
    this.handlers.onAgentState?.('barnaby', 'coordinating', `PM: ${bp.brand}`, 25);

    // Stage 1: Professor Pip researches
    this._clearAgentTimers('pip');
    const pipStarted = performance.now();
    this.handlers.onAgentState?.('pip', 'working', '🔎 Researching audience & UX...', 18);
    this._addTimer('pip', () => {
      this.handlers.onAgentState?.('pip', 'working', '📚 Analyzing top competitor patterns...', 54);
    }, 1100);
    this._addTimer('pip', () => {
      this.handlers.onAgentState?.('pip', 'working', '📋 Structuring sitemap for Mochi...', 85);
    }, 2200);
    this._addTimer('pip', () => {
      const research = buildResearchBrief(prompt);
      project.research = research;
      project.title = research.title;
      this.handlers.onAgentState?.('pip', 'idle', 'Brief sent to Mochi!', 100);

      const researchEmail = this._makeEmail('pip', {
        subject: `Research Brief: ${project.title}`,
        prompt,
        summary: research.summary,
        highlights: research.highlights,
        deliverable: research.deliverable,
        files: research.files,
        toolLog: ['🔎 Analyzed audience & UX patterns', '📚 Compiled sitemap & CTA priorities', '📨 Handed brief to Mochi (UI/UX)'],
        durationSec: Number(((performance.now() - pipStarted) / 1000).toFixed(1)),
        stage: 'research',
        projectId: pid,
        projectTitle: project.title,
        requiresApproval: false,
      });
      this._pushEmail(researchEmail);

      // Barnaby announces handoff to Mochi!
      this.handlers.onPmAnnouncement?.(
        'barnaby',
        `Professor Pip wrapped up research for ${project.title}! Passing his findings over to Mochi to paint visual mockup pictures!`
      );

      // Stage 2: Mochi automatically starts designing!
      this._runDemoMochiDesignStage(pid);
    }, 3300);

    return project;
  }

  _runDemoMochiDesignStage(projectId, feedback = '') {
    const project = this.projects.get(projectId);
    if (!project) return;

    project.stage = 'design';
    this.handlers.onProjectUpdated?.(project);
    this.handlers.onAgentState?.('barnaby', 'coordinating', `PM: Mochi designing...`, 55);

    this._clearAgentTimers('mochi');
    const started = performance.now();
    this.handlers.onAgentState?.('mochi', 'working', '🎨 Crafting custom color palette...', 20);
    this._addTimer('mochi', () => {
      this.handlers.onAgentState?.('mochi', 'working', '🖼️ Painting desktop UI mockup...', 52);
    }, 1100);
    this._addTimer('mochi', () => {
      this.handlers.onAgentState?.('mochi', 'working', '📱 Rendering mobile & style guide...', 84);
    }, 2200);
    this._addTimer('mochi', () => {
      const design = buildVisualDesignMockups(project.prompt, project.research, feedback);
      project.design = design;
      project.stage = 'awaiting_design_approval';
      this.handlers.onAgentState?.('mochi', 'idle', 'Mockups in Boss Mail!', 100);
      this.handlers.onAgentState?.('barnaby', 'coordinating', 'Waiting for Boss approval', 68);
      this.handlers.onProjectUpdated?.(project);

      const designEmail = this._makeEmail('mochi', {
        subject: feedback ? `Revised Design Mockups: ${project.title}` : `Design Mockups Ready: ${project.title}`,
        prompt: project.prompt,
        summary: design.summary,
        highlights: design.highlights,
        images: design.images,
        palette: design.palette,
        deliverable: design.deliverable,
        files: design.files,
        toolLog: [
          '🎨 Generated Desktop Landing Page mockup picture',
          '📱 Generated Mobile Responsive mockup picture',
          '💖 Generated Brand Style Guide & Color Swatches',
        ],
        durationSec: Number(((performance.now() - started) / 1000).toFixed(1)),
        stage: 'design_approval',
        projectId,
        projectTitle: project.title,
        requiresApproval: true,
      });
      this._pushEmail(designEmail);

      this.handlers.onPmAnnouncement?.(
        'barnaby',
        `Mochi just sent visual UI mockup pictures for ${project.title} to your Boss Mail! Go check them out—once you approve, Byte starts coding!`
      );
    }, 3400);
  }

  _runDemoByteDevStage(projectId, feedback = '') {
    const project = this.projects.get(projectId);
    if (!project) return;

    project.stage = 'development';
    this.handlers.onProjectUpdated?.(project);
    this.handlers.onAgentState?.('barnaby', 'coordinating', 'PM: Byte building site...', 84);
    this.handlers.onPmAnnouncement?.(
      'barnaby',
      feedback
        ? `Got it Boss! Passing your website tweaks for ${project.title} straight to Byte!`
        : `Design approved! Automatically handing Mochi's mockups over to Byte to build ${project.title} and launch a live preview!`
    );

    this._clearAgentTimers('byte');
    const started = performance.now();
    this.handlers.onAgentState?.('byte', 'working', '💭 Loading approved design tokens...', 20);
    this._addTimer('byte', () => {
      this.handlers.onAgentState?.('byte', 'working', '⌨️ Coding responsive HTML/CSS/JS...', 55);
    }, 1100);
    this._addTimer('byte', () => {
      this.handlers.onAgentState?.('byte', 'working', '🚀 Starting live website preview...', 88);
    }, 2200);
    this._addTimer('byte', () => {
      const built = buildInteractiveWebsite(project.prompt, project.design, feedback);
      const blob = new Blob([built.previewHtml], { type: 'text/html' });
      const blobUrl = URL.createObjectURL(blob);
      project.dev = { ...built, previewUrl: blobUrl };
      project.stage = 'live_preview';
      this.handlers.onAgentState?.('byte', 'idle', 'Live website in Boss Mail!', 100);
      this.handlers.onAgentState?.('barnaby', 'coordinating', 'Site live! Ready to ship', 95);
      this.handlers.onProjectUpdated?.(project);

      const devEmail = this._makeEmail('byte', {
        subject: feedback ? `Updated Live Site: ${project.title}` : `Live Website Ready: ${project.title}`,
        prompt: project.prompt,
        summary: built.summary,
        highlights: built.highlights,
        previewUrl: blobUrl,
        previewLabel: 'Interactive Live Preview (Connect Bridge for http://localhost:4101)',
        previewHtml: built.previewHtml,
        deliverable: built.deliverable,
        files: built.files,
        toolLog: [
          '🎨 Applied Mochi’s approved color tokens & typography',
          '⌨️ Built interactive responsive HTML/CSS/JS site',
          '🌐 Launched live interactive preview',
        ],
        durationSec: Number(((performance.now() - started) / 1000).toFixed(1)),
        stage: 'dev_delivery',
        projectId,
        projectTitle: project.title,
        requiresApproval: true,
      });
      this._pushEmail(devEmail);
    }, 3400);
  }

  _scheduleDemoSingleTask(agent, prompt, feedback = '') {
    this._clearAgentTimers(agent.id);
    const startedAt = performance.now();
    this.handlers.onAgentState?.(agent.id, 'working', 'Starting task...', 14);

    agent.demoSteps.forEach((step, idx) => {
      this._addTimer(agent.id, () => {
        this.handlers.onAgentState?.(agent.id, 'working', step.label, step.pct);
      }, 900 + idx * 950);
    });

    const totalMs = 900 + agent.demoSteps.length * 950 + 500;
    this._addTimer(agent.id, () => {
      const durationSec = Number(((performance.now() - startedAt) / 1000).toFixed(1));
      let email;
      if (agent.id === 'mochi') {
        const design = buildVisualDesignMockups(prompt, null, feedback);
        email = this._makeEmail('mochi', {
          subject: `UI Mockups: ${design.blueprint.brand}`,
          prompt,
          summary: design.summary,
          highlights: design.highlights,
          images: design.images,
          palette: design.palette,
          deliverable: design.deliverable,
          files: design.files,
          toolLog: agent.demoSteps.map((s) => s.label),
          durationSec,
          stage: 'design_approval',
          requiresApproval: true,
        });
      } else if (agent.id === 'byte') {
        const built = buildInteractiveWebsite(prompt, null, feedback);
        const blobUrl = URL.createObjectURL(new Blob([built.previewHtml], { type: 'text/html' }));
        email = this._makeEmail('byte', {
          subject: `Live Website Ready: ${built.blueprint.brand}`,
          prompt,
          summary: built.summary,
          highlights: built.highlights,
          previewUrl: blobUrl,
          previewLabel: 'Interactive Live Preview (Connect Bridge for http://localhost:4101)',
          previewHtml: built.previewHtml,
          deliverable: built.deliverable,
          files: built.files,
          toolLog: agent.demoSteps.map((s) => s.label),
          durationSec,
          stage: 'dev_delivery',
          requiresApproval: true,
        });
      } else {
        const research = buildResearchBrief(prompt);
        email = this._makeEmail('pip', {
          subject: `Research Brief: ${research.title}`,
          prompt,
          summary: research.summary,
          highlights: research.highlights,
          deliverable: research.deliverable,
          files: research.files,
          toolLog: agent.demoSteps.map((s) => s.label),
          durationSec,
          stage: 'research',
          requiresApproval: false,
        });
      }
      this.handlers.onAgentState?.(agent.id, 'idle', 'Email sent to Boss!', 100);
      this._pushEmail(email);
    }, totalMs);
  }

  _makeEmail(agentId, fields) {
    const agent = getAgentById(agentId);
    const timeStr = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return {
      id: `mail-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      agentId,
      fromName: `${agent.name} (${agent.role})`,
      backend: 'Built-in Studio Mode',
      timestamp: timeStr,
      read: false,
      status: 'pending_review',
      highlights: [],
      images: [],
      palette: [],
      files: [],
      toolLog: [],
      ...fields,
    };
  }

  _pushEmail(email) {
    this.emails.unshift(email);
    this.handlers.onEmailReceived?.(email);
    this.handlers.onEmailsUpdated?.(this.emails);
  }

  async reviewEmail(emailId, action, feedback = '') {
    const email = this.emails.find((m) => m.id === emailId);
    if (!email) return;
    email.read = true;
    email.status = action === 'approve' ? 'approved' : 'revision_requested';

    if (this.connected && !this.forceDemo) {
      try {
        await fetch(`${this.bridgeUrl}/api/emails/${emailId}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, feedback }),
        });
      } catch {
        // fallback locally
      }
      this.handlers.onEmailsUpdated?.(this.emails);
      return;
    }

    // Demo Mode review & autonomous pipeline handoff!
    if (action === 'approve') {
      this.handlers.onAgentState?.(email.agentId, 'celebrating', 'Woohoo! Approved! ★', 100);

      // If Boss approved Mochi's UI design → automatically hand off to Byte!
      if (email.stage === 'design_approval') {
        if (email.projectId && this.projects.has(email.projectId)) {
          this._runDemoByteDevStage(email.projectId);
        } else {
          // Even standalone Mochi design approval can smoothly spin up Byte!
          const pid = `proj-${Date.now().toString(36)}`;
          const bp = inferProjectBlueprint(email.prompt);
          const proj = {
            id: pid,
            title: bp.brand,
            prompt: email.prompt,
            stage: 'development',
            design: { blueprint: bp, images: email.images, palette: email.palette, deliverable: email.deliverable },
          };
          this.projects.set(pid, proj);
          this.activeProjectId = pid;
          this._runDemoByteDevStage(pid);
        }
      } else if (email.stage === 'dev_delivery' && email.projectId && this.projects.has(email.projectId)) {
        const proj = this.projects.get(email.projectId);
        proj.stage = 'completed';
        this.handlers.onProjectUpdated?.(proj);
        this.handlers.onAgentState?.('barnaby', 'celebrating', 'Project Shipped! 🚀', 100);
      }
    } else {
      // Revision requested
      if (email.stage === 'design_approval' && email.projectId && this.projects.has(email.projectId)) {
        this._runDemoMochiDesignStage(email.projectId, feedback || 'Make it even fresher');
      } else if (email.stage === 'dev_delivery' && email.projectId && this.projects.has(email.projectId)) {
        this._runDemoByteDevStage(email.projectId, feedback || 'Polish the layout');
      } else {
        const agent = getAgentById(email.agentId);
        if (agent) {
          this._scheduleDemoSingleTask(agent, email.prompt, feedback || 'Refine and polish');
        }
      }
    }

    this.handlers.onEmailsUpdated?.(this.emails);
  }

  markRead(emailId) {
    const email = this.emails.find((m) => m.id === emailId);
    if (email && !email.read) {
      email.read = true;
      this.handlers.onEmailsUpdated?.(this.emails);
    }
  }

  getUnreadCount() {
    return this.emails.filter((m) => !m.read).length;
  }
}
