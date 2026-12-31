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

    const rec = new this.RecognitionCtor();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    let finalTranscript = '';

    rec.onstart = () => {
      this.isListening = true;
      soundEngine.playMicStart();
    };

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript || '';
        if (res.isFinal) {
          finalTranscript += `${text} `;
        } else {
          interim += text;
        }
      }
      const combined = (finalTranscript + interim).trim();
      if (combined) onInterim?.(combined);
    };

    rec.onerror = (event) => {
      this.isListening = false;
      const reason =
        event.error === 'not-allowed'
          ? 'Microphone permission blocked. Allow mic access or type your command below!'
          : event.error === 'no-speech'
            ? 'Did not hear anything—try speaking closer to the mic or type below.'
            : `Voice capture error (${event.error}). You can type below anytime!`;
      onError?.(reason);
    };

    rec.onend = () => {
      const wasListening = this.isListening;
      this.isListening = false;
      this.recognition = null;
      if (wasListening) soundEngine.playMicStop();
      const cleaned = finalTranscript.trim();
      if (cleaned) {
        onFinal?.(cleaned);
      }
      onEnd?.();
    };

    this.recognition = rec;
    try {
      rec.start();
      return true;
    } catch {
      this.isListening = false;
      onError?.('Could not start microphone. Type your command below!');
      return false;
    }
  }

  stopListening() {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore already-stopped recognition
      }
    }
    this.isListening = false;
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
