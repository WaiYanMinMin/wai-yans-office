import { getAgentById } from './agents.js';

/**
 * Unified client for Google Antigravity 3D Office:
 * - Connects to local `server/antigravity_bridge.py` (REST + WebSocket) when running
 * - Seamlessly falls back to built-in Social Demo Mode when offline/in sandbox
 */
export class AntigravityClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.bridgeUrl = localStorage.getItem('agy_office_bridge_url') || 'http://127.0.0.1:8765';
    this.forceDemo = localStorage.getItem('agy_office_force_demo') !== 'false';
    this.connected = false;
    this.bridgeMode = 'demo'; // 'sdk' | 'cli' | 'demo'
    this.workspace = '';
    this.ws = null;
    this.emails = [];
    this.activeDemoTimers = new Map();
  }

  async connect(explicitUserRequest = false) {
    if (this.forceDemo && !explicitUserRequest) {
      this._setStatus(false, 'demo', 'Social Demo Mode — click Connect below once your local Python bridge is running.');
      return false;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1600);
      const res = await fetch(`${this.bridgeUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const info = await res.json();
      this.connected = true;
      this.forceDemo = false;
      localStorage.setItem('agy_office_force_demo', 'false');
      this.bridgeMode = info.mode || 'sdk';
      this.workspace = info.workspace || '';
      this._setStatus(true, this.bridgeMode, this.workspace);
      this._openWebSocket();
      await this.syncEmails();
      return true;
    } catch {
      this.connected = false;
      this.bridgeMode = 'demo';
      this._setStatus(false, 'demo', 'Could not reach local bridge — staying in Built-in Social Demo Mode.');
      return false;
    }
  }

  _setStatus(connected, mode, detail) {
    this.handlers.onConnectionChange?.({
      connected,
      mode,
      detail,
      bridgeUrl: this.bridgeUrl,
      forceDemo: this.forceDemo,
    });
  }

  _openWebSocket() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
    }
    const wsUrl = this.bridgeUrl.replace(/^http/i, 'ws') + '/ws';
    try {
      const ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          this._handleSocketMessage(msg);
        } catch {
          // Ignore malformed frame
        }
      };
      ws.onclose = () => {
        if (this.connected) {
          this.connected = false;
          this._setStatus(false, 'demo', 'Bridge disconnected — using Demo Mode');
        }
      };
      this.ws = ws;
    } catch {
      // Fall back quietly
    }
  }

  _handleSocketMessage(msg) {
    const { type, payload } = msg;
    if (type === 'connected' && Array.isArray(payload.emails)) {
      this.emails = payload.emails;
      this.handlers.onEmailsUpdated?.(this.emails);
    } else if (type === 'agent_state') {
      this.handlers.onAgentState?.(payload.agentId, payload.state, payload.task || null, 0);
    } else if (type === 'agent_thought') {
      this.handlers.onAgentState?.(payload.agentId, 'working', payload.text, payload.progress || 50);
    } else if (type === 'email_received' && payload.email) {
      this.emails.unshift(payload.email);
      this.handlers.onEmailReceived?.(payload.email);
      this.handlers.onEmailsUpdated?.(this.emails);
    }
  }

  async syncEmails() {
    if (!this.connected) return;
    try {
      const res = await fetch(`${this.bridgeUrl}/api/emails`);
      if (res.ok) {
        const data = await res.json();
        this.emails = data.emails || [];
        this.handlers.onEmailsUpdated?.(this.emails);
      }
    } catch {
      // Ignore sync error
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

  async sendCommand(agentId, prompt) {
    const agent = getAgentById(agentId);
    if (!agent) return null;

    if (this.connected && !this.forceDemo) {
      try {
        const res = await fetch(`${this.bridgeUrl}/api/agents/${agentId}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt }),
        });
        if (res.ok) {
          return await res.json();
        }
      } catch {
        // Fall through to built-in demo mode
      }
    }

    // Built-in Social Demo Mode
    if (agent.slacker) {
      const excuse = agent.excuses[Math.floor(Math.random() * agent.excuses.length)];
      return {
        accepted: false,
        slacker: true,
        agentId,
        voiceReply: excuse,
      };
    }

    const ack = agent.ackLines[Math.floor(Math.random() * agent.ackLines.length)];
    this._scheduleDemoWork(agent, prompt);
    return {
      accepted: true,
      slacker: false,
      agentId,
      voiceReply: ack,
      mode: 'demo',
    };
  }

  _scheduleDemoWork(agent, prompt) {
    // Clear any existing demo task on this agent
    const prevTimers = this.activeDemoTimers.get(agent.id) || [];
    prevTimers.forEach((id) => clearTimeout(id));

    const timers = [];
    const startedAt = performance.now();

    this.handlers.onAgentState?.(agent.id, 'working', 'Starting Antigravity task...', 10);

    agent.demoSteps.forEach((step, idx) => {
      const tId = setTimeout(() => {
        this.handlers.onAgentState?.(agent.id, 'working', step.label, step.pct);
      }, 1500 + idx * 1700);
      timers.push(tId);
    });

    const totalMs = 1500 + agent.demoSteps.length * 1700 + 900;
    const doneId = setTimeout(() => {
      const built = agent.buildDemoDeliverable(prompt);
      const shortSubject = prompt.length > 52 ? `${prompt.slice(0, 49)}...` : prompt;
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const email = {
        id: `mail-${Date.now().toString(36)}`,
        agentId: agent.id,
        fromName: `${agent.name} (${agent.role})`,
        subject: `Done: ${shortSubject}`,
        prompt,
        summary: built.summary,
        deliverable: built.code,
        files: built.files,
        toolLog: agent.demoSteps.map((s) => s.label),
        durationSec: Number(((performance.now() - startedAt) / 1000).toFixed(1)),
        backend: 'Built-in Demo Mode',
        timestamp: timeStr,
        read: false,
        status: 'pending_review',
      };
      this.emails.unshift(email);
      this.handlers.onAgentState?.(agent.id, 'idle', 'Email sent to Boss! ✉️', 100);
      this.handlers.onEmailReceived?.(email);
      this.handlers.onEmailsUpdated?.(this.emails);
    }, totalMs);

    timers.push(doneId);
    this.activeDemoTimers.set(agent.id, timers);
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
        // Fallback locally
      }
    } else if (action === 'approve') {
      this.handlers.onAgentState?.(email.agentId, 'celebrating', 'Woohoo! Approved! ★', 100);
    } else {
      const agent = getAgentById(email.agentId);
      if (agent && !agent.slacker) {
        this._scheduleDemoWork(agent, `Revision: ${feedback || 'Polish previous work'}`);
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
