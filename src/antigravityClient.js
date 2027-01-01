import { getAgentById } from './agents.js';
import { classifyIntent, generateLocalSmallTalk } from './chatBrain.js';
import {
  callGeminiDirect,
  listAvailableGeminiModels,
  runGeminiBuildWebsite,
  runGeminiDesignMockups,
  runGeminiResearch,
  testGeminiKey,
} from './geminiDirect.js';
import {
  buildInteractiveWebsite,
  buildResearchBrief,
  buildVisualDesignMockups,
  inferProjectBlueprint,
} from './visualStudio.js';

/**
 * Antigravity & Gemini Client:
 * - Supports LIVE human-like Gemini chat either via:
 *     (A) Direct Gemini API Key saved locally in the browser (works instantly, zero Python setup!)
 *     (B) Local Python Bridge (`server/antigravity_bridge.py`) with Gemini + Antigravity SDK + real http://localhost:4101+ servers
 * - Falls back cleanly to Offline Studio Mode only when no Gemini key/bridge is configured,
 *   and always tells the UI exactly which AI engine answered (never hides Gemini errors!).
 */
export class AntigravityClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.bridgeUrl = localStorage.getItem('agy_office_bridge_url') || 'http://127.0.0.1:8765';
    this.forceDemo = localStorage.getItem('agy_office_force_demo') === 'true';
    this.bridgeAutoconnect = localStorage.getItem('agy_office_bridge_autoconnect') === 'true';
    this.geminiApiKey = localStorage.getItem('agy_office_gemini_key') || '';
    this.geminiModel = localStorage.getItem('agy_office_gemini_model') || 'gemini-helium';

    this.connected = false;
    this.bridgeHasGemini = false;
    this.bridgeMode = 'demo'; // 'sdk' | 'cli' | 'gemini' | 'demo'
    this.workspace = '';
    this.ws = null;
    this.emails = [];
    this.projects = new Map();
    this.activeProjectId = null;
    this.histories = new Map(); // agentId -> [{ role: 'user'|'model', text }]
    this.activeDemoTimers = new Map();
  }

  hasLiveGemini() {
    return Boolean(!this.forceDemo && ((this.connected && this.bridgeHasGemini) || this.geminiApiKey.trim()));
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
    const shouldProbe = !this.forceDemo && (probeBridge || this.bridgeAutoconnect);

    if (!shouldProbe) {
      this._emitStatus();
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
      this.bridgeHasGemini = Boolean(info.hasGemini);
      this.workspace = info.workspace || '';
      localStorage.setItem('agy_office_bridge_autoconnect', 'true');
      this.bridgeAutoconnect = true;

      if (this.geminiApiKey.trim()) {
        await this._syncKeyToBridge();
      }

      this._emitStatus();
      this._connectWs();
      await this._syncBridgeData();
      return true;
    } catch {
      this.connected = false;
      this.bridgeHasGemini = false;
      this.bridgeMode = 'demo';
      if (probeBridge) {
        localStorage.removeItem('agy_office_bridge_autoconnect');
        this.bridgeAutoconnect = false;
      }
      this._emitStatus(probeBridge ? 'Could not reach local Python bridge — check that it is running.' : null);
      return false;
    }
  }

  async _syncKeyToBridge() {
    if (!this.connected) return;
    try {
      const res = await fetch(`${this.bridgeUrl}/api/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gemini_api_key: this.geminiApiKey.trim() || undefined,
          chat_model: this.geminiModel,
        }),
      });
      if (res.ok) {
        const info = await res.json();
        this.bridgeHasGemini = Boolean(info.hasGemini);
        this.bridgeMode = info.mode || this.bridgeMode;
      }
    } catch {
      // ignore — browser direct Gemini still works
    }
  }

  _emitStatus(overrideDetail = null) {
    const hasGemini = this.hasLiveGemini();
    let mode = 'demo';
    let detail =
      overrideDetail ||
      'Offline Studio Mode — add your Gemini API key below (or connect the local bridge) so agents chat like real people!';

    if (this.connected && !this.forceDemo) {
      mode = this.bridgeMode;
      detail = this.bridgeHasGemini
        ? `Live Bridge + Gemini (${this.geminiModel}) on ${this.workspace || 'local workspace'}. Real AI chat & http://localhost:4101+ previews active!`
        : hasGemini
          ? `Live Bridge (${this.workspace || 'local workspace'}) + Direct Browser Gemini (${this.geminiModel}) active!`
          : `Connected to local bridge (${this.workspace || 'local workspace'}), but GEMINI_API_KEY is not set on the bridge yet. Paste your Gemini key below for real AI chat!`;
    } else if (hasGemini) {
      mode = 'gemini_direct';
      detail = `Live Gemini (${this.geminiModel}) active directly in your browser! Agents chat like real people & run the full PM pipeline.`;
    }

    this.handlers.onConnectionChange?.({
      connected: this.connected,
      hasLiveGemini: hasGemini,
      bridgeHasGemini: this.bridgeHasGemini,
      mode,
      detail,
      bridgeUrl: this.bridgeUrl,
      geminiApiKey: this.geminiApiKey,
      geminiModel: this.geminiModel,
      forceDemo: this.forceDemo,
    });
  }

  async fetchAvailableModels(apiKeyOverride = '') {
    const key = (apiKeyOverride || this.geminiApiKey).trim();
    if (!key) throw new Error('Enter your Gemini API key first to load your available models.');
    return listAvailableGeminiModels(key);
  }

  async saveGeminiKey(apiKey, model = 'gemini-helium') {
    const cleaned = String(apiKey || '').trim();
    const chosenModel = String(model || 'gemini-helium').trim() || 'gemini-helium';
    this.geminiModel = chosenModel;
    localStorage.setItem('agy_office_gemini_model', this.geminiModel);

    if (!cleaned) {
      this.geminiApiKey = '';
      localStorage.removeItem('agy_office_gemini_key');
      this._emitStatus();
      return { ok: true, cleared: true };
    }

    const testResult = await testGeminiKey(cleaned, chosenModel);
    this.geminiApiKey = cleaned;
    this.geminiModel = testResult.model || chosenModel;
    this.forceDemo = false;
    localStorage.setItem('agy_office_gemini_key', this.geminiApiKey);
    localStorage.setItem('agy_office_gemini_model', this.geminiModel);
    localStorage.setItem('agy_office_force_demo', 'false');

    if (this.connected) {
      await this._syncKeyToBridge();
    }
    this._emitStatus();
    return {
      ok: true,
      model: this.geminiModel,
      sampleReply: testResult.reply,
      fallbackReason: testResult.fallbackReason || '',
    };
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
            this.connected = false;
            this.bridgeHasGemini = false;
            this._emitStatus('Local bridge disconnected.');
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

  async _dispatchTaskToBridge(agentId, action, taskText) {
    if (!this.connected || this.forceDemo) return null;
    try {
      const res = await fetch(`${this.bridgeUrl}/api/agents/${agentId}/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, task: taskText }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.project) {
          this.projects.set(data.project.id, data.project);
          this.activeProjectId = data.project.id;
          this.handlers.onProjectUpdated?.(data.project);
        }
        return data;
      }
    } catch {
      // fall through
    }
    return null;
  }

  /**
   * Natural conversational entry point:
   * Uses real Gemini (via Python bridge or direct browser key) for human-like conversation,
   * and clearly reports which engine answered + any error instead of silently serving canned text.
   */
  async talk(agentId, rawMessage) {
    const agent = getAgentById(agentId);
    const message = String(rawMessage || '').trim();
    if (!agent || !message) return null;

    const historyBefore = this.getHistory(agentId).map((h) => ({ role: h.role, text: h.text }));
    this._pushHistory(agentId, 'user', message);

    // 1. If connected to Python bridge AND bridge has Gemini enabled, use bridge /talk directly!
    if (this.connected && !this.forceDemo && this.bridgeHasGemini) {
      try {
        const res = await fetch(`${this.bridgeUrl}/api/agents/${agentId}/talk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, history: historyBefore }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.chatEngine === 'gemini' || !this.geminiApiKey.trim()) {
            if (data.voiceReply) this._pushHistory(agentId, 'model', data.voiceReply);
            if (data.project) {
              this.projects.set(data.project.id, data.project);
              this.activeProjectId = data.project.id;
              this.handlers.onProjectUpdated?.(data.project);
            }
            return data;
          }
        }
      } catch {
        // Fall through to Direct Browser Gemini if configured
      }
    }

    // 2. Direct Browser Gemini API (works standalone OR paired with local bridge for localhost builds!)
    if (!this.forceDemo && this.geminiApiKey.trim()) {
      try {
        const ai = await callGeminiDirect({
          apiKey: this.geminiApiKey,
          preferredModel: this.geminiModel,
          agentId,
          message,
          history: historyBefore,
          activeProject: this.getActiveProject(),
        });
        this._pushHistory(agentId, 'model', ai.reply);

        let project = null;
        const action = ai.action;
        const taskText = ai.task || message;

        const canBridgeExecuteAi = this.connected && (this.bridgeHasGemini || this.bridgeMode === 'antigravity_sdk');

        if (action === 'start_project' || (agent.isPM && action === 'start_task')) {
          const dispatched = canBridgeExecuteAi ? await this._dispatchTaskToBridge(agentId, 'start_project', taskText) : null;
          project = dispatched?.project || this._startLiveGeminiPmPipeline(taskText);
        } else if (action === 'start_task') {
          const dispatched = canBridgeExecuteAi ? await this._dispatchTaskToBridge(agentId, 'start_task', taskText) : null;
          if (!dispatched) {
            this._runLiveGeminiSingleTask(agent, taskText);
          }
        }

        return {
          agentId,
          action: action === 'start_task' && agent.isPM ? 'start_project' : action,
          voiceReply: ai.reply,
          project,
          chatEngine: 'gemini',
          chatModel: ai.model,
          mode: this.connected ? this.bridgeMode : 'gemini_direct',
        };
      } catch (err) {
        const errMsg = String(err?.message || 'Gemini request failed');
        const fallbackNote = `Oops Boss, my Gemini connection hiccupped (${errMsg}). Check your API key in the top-left Connect Gemini menu!`;
        this._pushHistory(agentId, 'model', fallbackNote);
        return {
          agentId,
          action: 'chat',
          voiceReply: fallbackNote,
          chatEngine: 'error',
          chatError: errMsg,
          mode: 'error',
        };
      }
    }

    // 3. Connected to local bridge WITHOUT a Gemini key: let bridge handle tasks, or show bridge error if any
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
        // fall through
      }
    }

    // 4. Offline Studio Mode (no Gemini API key & no live bridge connected yet)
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
        chatEngine: 'offline',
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
        chatEngine: 'offline',
        mode: 'demo',
      };
    }

    const ack = agent.ackLines[Math.floor(Math.random() * agent.ackLines.length)];
    this._pushHistory(agentId, 'model', ack);
    this._scheduleDemoSingleTask(agent, intent.task || message);
    return {
      agentId,
      action: 'start_task',
      voiceReply: ack,
      chatEngine: 'offline',
      mode: 'demo',
    };
  }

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

    this.handlers.onAgentState?.('barnaby', 'coordinating', `PM: ${bp.brand}`, 25);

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

      this.handlers.onPmAnnouncement?.(
        'barnaby',
        `Professor Pip wrapped up research for ${project.title}! Passing his findings over to Mochi to paint visual mockup pictures!`
      );

      this._runDemoMochiDesignStage(pid);
    }, 3300);

    return project;
  }

  _runDemoMochiDesignStage(projectId, feedback = '') {
    const project = this.projects.get(projectId);
    if (!project) return;

    project.stage = 'design';
    this.handlers.onProjectUpdated?.(project);
    this.handlers.onAgentState?.('barnaby', 'coordinating', 'PM: Mochi designing...', 55);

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

  // =========================================================================
  // 100% REAL GEMINI EXECUTION PIPELINE (Zero hardcoded cafe/preset templates!)
  // =========================================================================

  _startLiveGeminiPmPipeline(prompt) {
    const pid = `proj-${Date.now().toString(36)}`;
    const initialTitle = prompt.length > 44 ? `${prompt.slice(0, 41)}...` : prompt;
    const project = {
      id: pid,
      title: initialTitle,
      prompt,
      stage: 'research',
      isLiveGemini: true,
      research: null,
      design: null,
      dev: null,
      createdAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };
    this.projects.set(pid, project);
    this.activeProjectId = pid;
    this.handlers.onProjectUpdated?.(project);
    this.handlers.onAgentState?.('barnaby', 'coordinating', 'PM: Pip researching...', 20);

    (async () => {
      const pipStarted = performance.now();
      this.handlers.onAgentState?.('pip', 'working', `🔎 Researching via ${this.geminiModel}...`, 32);
      try {
        const research = await runGeminiResearch({
          apiKey: this.geminiApiKey,
          preferredModel: this.geminiModel,
          prompt,
        });
        project.research = research;
        project.title = research.title || project.title;
        this.handlers.onAgentState?.('pip', 'idle', 'Research sent to Mochi!', 100);
        this.handlers.onProjectUpdated?.(project);

        const researchEmail = this._makeEmail('pip', {
          subject: `Research Brief: ${project.title}`,
          prompt,
          summary: research.summary,
          highlights: research.highlights,
          deliverable: research.deliverable,
          files: research.files,
          backend: `Live Gemini (${research.model})`,
          toolLog: [
            `🔎 Analyzed Boss request with ${research.model}`,
            '📚 Synthesized custom UX structure & audience brief',
            '📨 Passed real research brief to Mochi (UI/UX)',
          ],
          durationSec: Number(((performance.now() - pipStarted) / 1000).toFixed(1)),
          stage: 'research',
          projectId: pid,
          projectTitle: project.title,
          requiresApproval: false,
        });
        this._pushEmail(researchEmail);

        this.handlers.onPmAnnouncement?.(
          'barnaby',
          `Professor Pip finished real research for ${project.title}! Passing his findings over to Mochi to design bespoke visual mockups!`
        );

        await this._runLiveGeminiMochiDesignStage(pid);
      } catch (err) {
        this.handlers.onAgentState?.('pip', 'idle', 'Research error', 0);
        this.handlers.onAgentState?.('barnaby', 'idle', 'Pipeline paused', 0);
        this._pushEmail(
          this._makeEmail('pip', {
            subject: `Research Error: ${project.title}`,
            prompt,
            summary: `Could not complete Gemini research (${err?.message || err}). Check your API key or model in Connect Gemini.`,
            deliverable: String(err?.stack || err),
            backend: `Gemini Error`,
            stage: 'research',
            projectId: pid,
            projectTitle: project.title,
          })
        );
      }
    })();

    return project;
  }

  async _runLiveGeminiMochiDesignStage(projectId, feedback = '') {
    const project = this.projects.get(projectId);
    if (!project) return;

    project.stage = 'design';
    this.handlers.onProjectUpdated?.(project);
    this.handlers.onAgentState?.('barnaby', 'coordinating', 'PM: Mochi designing...', 52);

    const started = performance.now();
    this.handlers.onAgentState?.(
      'mochi',
      'working',
      feedback ? `🎨 Revising mockups via ${this.geminiModel}...` : `🎨 Designing visual mockups via ${this.geminiModel}...`,
      45
    );

    try {
      const design = await runGeminiDesignMockups({
        apiKey: this.geminiApiKey,
        preferredModel: this.geminiModel,
        prompt: project.prompt,
        researchBrief: project.research,
        feedback,
      });
      project.design = design;
      project.title = design.title || project.title;
      project.stage = 'awaiting_design_approval';
      this.handlers.onAgentState?.('mochi', 'idle', 'Mockups in Boss Mail!', 100);
      this.handlers.onAgentState?.('barnaby', 'coordinating', 'Waiting for Boss approval', 68);
      this.handlers.onProjectUpdated?.(project);

      const designEmail = this._makeEmail('mochi', {
        subject: feedback ? `Revised Mockups: ${project.title}` : `Design Mockups Ready: ${project.title}`,
        prompt: project.prompt,
        summary: design.summary,
        highlights: design.highlights,
        images: design.images,
        palette: design.palette,
        deliverable: design.deliverable,
        files: design.files,
        backend: `Live Gemini (${design.model})`,
        toolLog: [
          `🎨 Generated custom UI/UX visual artboards with ${design.model}`,
          `🖼️ Created ${design.images.length} visual mockup picture(s) specifically for "${project.title}"`,
          '📨 Sent to Boss Mail for visual approval',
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
        `Mochi just sent bespoke visual UI mockups for ${project.title} to your Boss Mail! Take a look—once you approve, Byte will build the real site!`
      );
    } catch (err) {
      this.handlers.onAgentState?.('mochi', 'idle', 'Design error', 0);
      this._pushEmail(
        this._makeEmail('mochi', {
          subject: `Design Error: ${project.title}`,
          prompt: project.prompt,
          summary: `Gemini hit a snag while generating mockups (${err?.message || err}). You can click Revise Pictures to retry!`,
          deliverable: String(err?.stack || err),
          backend: 'Gemini Error',
          stage: 'design_approval',
          projectId,
          projectTitle: project.title,
          requiresApproval: true,
        })
      );
    }
  }

  async _runLiveGeminiByteDevStage(projectId, feedback = '') {
    const project = this.projects.get(projectId);
    if (!project) return;

    project.stage = 'development';
    this.handlers.onProjectUpdated?.(project);
    this.handlers.onAgentState?.('barnaby', 'coordinating', 'PM: Byte coding site...', 84);
    this.handlers.onPmAnnouncement?.(
      'barnaby',
      feedback
        ? `Got it Boss! Passing your tweaks for ${project.title} straight to Byte!`
        : `Design approved! Handing Mochi's mockups to Byte to code the real ${project.title} website right now!`
    );

    const started = performance.now();
    this.handlers.onAgentState?.('byte', 'working', `⌨️ Coding real site with ${this.geminiModel}...`, 48);

    try {
      const built = await runGeminiBuildWebsite({
        apiKey: this.geminiApiKey,
        preferredModel: this.geminiModel,
        prompt: project.prompt,
        researchBrief: project.research,
        designData: project.design,
        feedback,
      });

      const blobUrl = URL.createObjectURL(new Blob([built.previewHtml], { type: 'text/html' }));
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
        previewHtml: built.previewHtml,
        deliverable: built.deliverable,
        files: built.files,
        backend: `Live Gemini (${built.model})`,
        toolLog: [
          `⌨️ Built bespoke HTML5/CSS3/JS website with ${built.model}`,
          "🎨 Applied Mochi's approved design tokens & visual direction",
          '🌐 Launched live interactive preview in Boss Mail',
        ],
        durationSec: Number(((performance.now() - started) / 1000).toFixed(1)),
        stage: 'dev_delivery',
        projectId,
        projectTitle: project.title,
        requiresApproval: true,
      });
      this._pushEmail(devEmail);
    } catch (err) {
      this.handlers.onAgentState?.('byte', 'idle', 'Build error', 0);
      this._pushEmail(
        this._makeEmail('byte', {
          subject: `Build Error: ${project.title}`,
          prompt: project.prompt,
          summary: `Byte hit a Gemini error while building (${err?.message || err}). Hit Update Site to retry!`,
          deliverable: String(err?.stack || err),
          backend: 'Gemini Error',
          stage: 'dev_delivery',
          projectId,
          projectTitle: project.title,
          requiresApproval: true,
        })
      );
    }
  }

  async _runLiveGeminiSingleTask(agent, prompt, feedback = '') {
    const started = performance.now();
    this.handlers.onAgentState?.(agent.id, 'working', `✨ Working via ${this.geminiModel}...`, 40);
    try {
      let email;
      if (agent.id === 'mochi') {
        const design = await runGeminiDesignMockups({
          apiKey: this.geminiApiKey,
          preferredModel: this.geminiModel,
          prompt,
          feedback,
        });
        email = this._makeEmail('mochi', {
          subject: `UI Mockups: ${design.title}`,
          prompt,
          summary: design.summary,
          highlights: design.highlights,
          images: design.images,
          palette: design.palette,
          desktopSvg: design.desktopSvg,
          mobileSvg: design.mobileSvg,
          deliverable: design.deliverable,
          files: design.files,
          backend: `Live Gemini (${design.model})`,
          toolLog: [`🎨 Created ${design.images.length} custom visual mockup(s) with ${design.model}`],
          durationSec: Number(((performance.now() - started) / 1000).toFixed(1)),
          stage: 'design_approval',
          requiresApproval: true,
        });
      } else if (agent.id === 'byte') {
        const built = await runGeminiBuildWebsite({
          apiKey: this.geminiApiKey,
          preferredModel: this.geminiModel,
          prompt,
          feedback,
        });
        const blobUrl = URL.createObjectURL(new Blob([built.previewHtml], { type: 'text/html' }));
        email = this._makeEmail('byte', {
          subject: `Live Website Ready: ${built.title}`,
          prompt,
          summary: built.summary,
          highlights: built.highlights,
          previewUrl: blobUrl,
          previewHtml: built.previewHtml,
          deliverable: built.deliverable,
          files: built.files,
          backend: `Live Gemini (${built.model})`,
          toolLog: [`⌨️ Built real interactive website with ${built.model}`],
          durationSec: Number(((performance.now() - started) / 1000).toFixed(1)),
          stage: 'dev_delivery',
          requiresApproval: true,
        });
      } else {
        const research = await runGeminiResearch({
          apiKey: this.geminiApiKey,
          preferredModel: this.geminiModel,
          prompt,
        });
        email = this._makeEmail('pip', {
          subject: `Research Brief: ${research.title}`,
          prompt,
          summary: research.summary,
          highlights: research.highlights,
          deliverable: research.deliverable,
          files: research.files,
          backend: `Live Gemini (${research.model})`,
          toolLog: [`🔎 Generated real research brief with ${research.model}`],
          durationSec: Number(((performance.now() - started) / 1000).toFixed(1)),
          stage: 'research',
          requiresApproval: false,
        });
      }
      this.handlers.onAgentState?.(agent.id, 'idle', 'Email sent to Boss!', 100);
      this._pushEmail(email);
    } catch (err) {
      this.handlers.onAgentState?.(agent.id, 'idle', 'Error', 0);
      this._pushEmail(
        this._makeEmail(agent.id, {
          subject: `Task Error: ${prompt.slice(0, 40)}`,
          prompt,
          summary: `Gemini encountered an error (${err?.message || err}).`,
          deliverable: String(err?.stack || err),
          backend: 'Gemini Error',
          durationSec: Number(((performance.now() - started) / 1000).toFixed(1)),
        })
      );
    }
  }

  _makeEmail(agentId, fields) {
    const agent = getAgentById(agentId);
    const timeStr = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return {
      id: `mail-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      _local: true,
      agentId,
      fromName: `${agent.name} (${agent.role})`,
      backend: this.hasLiveGemini() ? `Live Gemini (${this.geminiModel})` : 'Offline Studio Mode',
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

    if (this.connected && !this.forceDemo && !email._local) {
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

    const useLiveGemini = Boolean(!this.forceDemo && this.geminiApiKey.trim());

    if (action === 'approve') {
      this.handlers.onAgentState?.(email.agentId, 'celebrating', 'Woohoo! Approved! ★', 100);

      if (email.stage === 'design_approval') {
        if (email.projectId && this.projects.has(email.projectId)) {
          const proj = this.projects.get(email.projectId);
          if (useLiveGemini || proj.isLiveGemini) {
            this._runLiveGeminiByteDevStage(email.projectId);
          } else {
            this._runDemoByteDevStage(email.projectId);
          }
        } else {
          const pid = `proj-${Date.now().toString(36)}`;
          const proj = {
            id: pid,
            title: email.projectTitle || email.subject.replace(/^UI Mockups:\s*/i, ''),
            prompt: email.prompt,
            stage: 'development',
            isLiveGemini: useLiveGemini,
            design: {
              title: email.projectTitle,
              images: email.images,
              palette: email.palette,
              desktopSvg: email.desktopSvg || '',
              mobileSvg: email.mobileSvg || '',
              deliverable: email.deliverable,
            },
          };
          this.projects.set(pid, proj);
          this.activeProjectId = pid;
          if (useLiveGemini) {
            this._runLiveGeminiByteDevStage(pid);
          } else {
            this._runDemoByteDevStage(pid);
          }
        }
      } else if (email.stage === 'dev_delivery' && email.projectId && this.projects.has(email.projectId)) {
        const proj = this.projects.get(email.projectId);
        proj.stage = 'completed';
        this.handlers.onProjectUpdated?.(proj);
        this.handlers.onAgentState?.('barnaby', 'celebrating', 'Project Shipped! 🚀', 100);
      }
    } else {
      if (email.stage === 'design_approval' && email.projectId && this.projects.has(email.projectId)) {
        if (useLiveGemini) {
          this._runLiveGeminiMochiDesignStage(email.projectId, feedback || 'Make it even fresher');
        } else {
          this._runDemoMochiDesignStage(email.projectId, feedback || 'Make it even fresher');
        }
      } else if (email.stage === 'dev_delivery' && email.projectId && this.projects.has(email.projectId)) {
        if (useLiveGemini) {
          this._runLiveGeminiByteDevStage(email.projectId, feedback || 'Polish the layout');
        } else {
          this._runDemoByteDevStage(email.projectId, feedback || 'Polish the layout');
        }
      } else {
        const agent = getAgentById(email.agentId);
        if (agent) {
          if (useLiveGemini) {
            this._runLiveGeminiSingleTask(agent, email.prompt, feedback || 'Refine and polish');
          } else {
            this._scheduleDemoSingleTask(agent, email.prompt, feedback || 'Refine and polish');
          }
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
