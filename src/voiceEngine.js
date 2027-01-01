import { soundEngine } from './soundEngine.js';

class VoiceEngine {
  constructor() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supportedSTT = Boolean(SR);
    this.supportedTTS = 'speechSynthesis' in window;
    this.RecognitionCtor = SR || null;
    this.recognition = null;
    this.isListening = false;
    this.ttsEnabled = true;
    this.voices = [];

    if (this.supportedTTS) {
      const loadVoices = () => {
        this.voices = window.speechSynthesis.getVoices() || [];
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  setTtsEnabled(enabled) {
    this.ttsEnabled = enabled;
    if (!enabled && this.supportedTTS) {
      window.speechSynthesis.cancel();
    }
  }

  startListening({ onInterim, onFinal, onEnd, onError }) {
    if (!this.supportedSTT) {
      onError?.('Voice mic requires Chrome/Edge/Safari with microphone permission. You can type below!');
      return false;
    }

    if (this.isListening) {
      this.stopListening();
      return false;
    }

    // Stop any current AI voice while Boss speaks
    if (this.supportedTTS) {
      window.speechSynthesis.cancel();
    }

    this.isListening = true;
    this._userStopped = false;
    this._cancelled = false;
    this._accumulatedFinal = '';
    this._latestInterim = '';
    this._callbacks = { onInterim, onFinal, onEnd, onError };

    soundEngine.playMicStart();
    return this._spawnSession(true);
  }

  _spawnSession(isInitial = false) {
    if (!this.isListening || this._userStopped || this._cancelled) return false;

    const rec = new this.RecognitionCtor();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = true;

    let sessionFinal = '';

    rec.onresult = (event) => {
      let interim = '';
      let rebuiltFinal = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript || '';
        if (res.isFinal) {
          rebuiltFinal += `${text} `;
        } else {
          interim += text;
        }
      }
      sessionFinal = rebuiltFinal;
      this._latestInterim = interim;
      const combined = `${this._accumulatedFinal} ${sessionFinal} ${interim}`.replace(/\s+/g, ' ').trim();
      if (combined) this._callbacks?.onInterim?.(combined);
    };

    rec.onerror = (event) => {
      // Ignore harmless pauses/aborts while user hasn't tapped Stop yet
      if ((event.error === 'no-speech' || event.error === 'aborted') && !this._userStopped && !this._cancelled) {
        return;
      }
      this._userStopped = true;
      this.isListening = false;
      this.recognition = null;
      const reason =
        event.error === 'not-allowed'
          ? 'Microphone permission blocked. Allow mic access or type your message below!'
          : `Voice capture error (${event.error}). You can type below anytime!`;
      this._callbacks?.onError?.(reason);
      this._callbacks?.onEnd?.();
    };

    rec.onend = () => {
      // Save any finalized text from this session
      if (sessionFinal.trim()) {
        this._accumulatedFinal = `${this._accumulatedFinal} ${sessionFinal}`.replace(/\s+/g, ' ').trim();
      }
      this.recognition = null;

      // If user did NOT tap Stop yet, Chrome/Edge timed out silently — seamlessly keep listening!
      if (this.isListening && !this._userStopped && !this._cancelled) {
        // Commit any trailing interim text before restarting session so nothing is lost
        if (this._latestInterim.trim()) {
          this._accumulatedFinal = `${this._accumulatedFinal} ${this._latestInterim}`.replace(/\s+/g, ' ').trim();
          this._latestInterim = '';
        }
        setTimeout(() => {
          if (this.isListening && !this._userStopped && !this._cancelled) {
            this._spawnSession(false);
          }
        }, 120);
        return;
      }

      // User tapped Stop (or cancelled)
      const fullText = `${this._accumulatedFinal} ${this._latestInterim}`.replace(/\s+/g, ' ').trim();
      const wasCancelled = this._cancelled;
      this.isListening = false;
      this._accumulatedFinal = '';
      this._latestInterim = '';
      soundEngine.playMicStop();

      if (!wasCancelled && fullText) {
        this._callbacks?.onFinal?.(fullText);
      }
      this._callbacks?.onEnd?.();
    };

    this.recognition = rec;
    try {
      rec.start();
      return true;
    } catch {
      if (isInitial) {
        this.isListening = false;
        this.recognition = null;
        this._callbacks?.onError?.('Could not start microphone. Type your message below!');
      }
      return false;
    }
  }

  stopListening() {
    if (!this.isListening) return;
    this._userStopped = true;
    this._cancelled = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // If already stopped between restarts, flush immediately
        const fullText = `${this._accumulatedFinal} ${this._latestInterim}`.replace(/\s+/g, ' ').trim();
        this.isListening = false;
        this.recognition = null;
        soundEngine.playMicStop();
        if (fullText) this._callbacks?.onFinal?.(fullText);
        this._callbacks?.onEnd?.();
      }
    } else {
      const fullText = `${this._accumulatedFinal} ${this._latestInterim}`.replace(/\s+/g, ' ').trim();
      this.isListening = false;
      soundEngine.playMicStop();
      if (fullText) this._callbacks?.onFinal?.(fullText);
      this._callbacks?.onEnd?.();
    }
  }

  cancelListening() {
    if (!this.isListening) return;
    this._cancelled = true;
    this._userStopped = true;
    this.isListening = false;
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this._callbacks?.onEnd?.();
  }

  _pickVoice(preferNames = []) {
    const english = this.voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
    const pool = english.length > 0 ? english : this.voices;
    for (const pref of preferNames) {
      const match = pool.find((v) => v.name.toLowerCase().includes(pref.toLowerCase()));
      if (match) return match;
    }
    return pool[0] || null;
  }

  speak(text, voiceCfg = {}, { onStart, onEnd } = {}) {
    if (!text) return;
    if (!this.ttsEnabled || !this.supportedTTS) {
      onStart?.();
      setTimeout(() => onEnd?.(), Math.min(4500, Math.max(1600, text.length * 42)));
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.pitch = voiceCfg.pitch ?? 1.05;
      utter.rate = voiceCfg.rate ?? 1.02;
      const chosen = this._pickVoice(voiceCfg.preferNames || []);
      if (chosen) utter.voice = chosen;

      let finished = false;
      const finishOnce = () => {
        if (finished) return;
        finished = true;
        onEnd?.();
      };

      utter.onstart = () => onStart?.();
      utter.onend = finishOnce;
      utter.onerror = finishOnce;

      // Safety timer in case headless/sandbox browsers don't fire onend
      setTimeout(finishOnce, Math.min(12000, Math.max(2500, text.length * 75)));
      window.speechSynthesis.speak(utter);
    } catch {
      onStart?.();
      setTimeout(() => onEnd?.(), 2400);
    }
  }
}

export const voiceEngine = new VoiceEngine();
