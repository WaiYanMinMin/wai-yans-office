import { soundEngine } from './soundEngine.js';

const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_MODELS_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const GEMINI_TTS_MODELS = [
  { id: 'gemini-3.8-flash-lite-tts', protocol: 'interactions' },
  { id: 'gemini-3.8-flash-tts', protocol: 'interactions' },
  { id: 'gemini-2.5-flash-preview-tts', protocol: 'generateContent' },
];

function cleanSpeechText(raw) {
  return String(raw || '')
    .replace(/https?:\/\/\S+/gi, 'the link')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_{1,2}([^_]+)_{1,2}/g, '$1')
    .replace(/^#+\s*/gm, '')
    // Strip emojis & pictographs so voices don't read emoji names or stutter
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function base64ToUint8Array(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function pcm16ToWavBlob(pcmBytes, sampleRate = 24000, numChannels = 1) {
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = pcmBytes.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Blob([buffer], { type: 'audio/wav' });
}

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

    // Voice backend config (synced from AntigravityClient / Settings)
    this.voiceMode = localStorage.getItem('agy_office_voice_mode') || 'gemini'; // 'gemini' | 'browser'
    this.geminiApiKey = '';
    this.bridgeUrl = '';
    this.bridgeHasGemini = false;

    this._workingGeminiModel = null;
    this._currentAudio = null;
    this._currentAudioUrl = null;
    this._abortCtrl = null;
    this._speakToken = 0;
    this._pendingOnCancel = null;
    this._lastVoiceSource = 'browser';

    if (this.supportedTTS) {
      const loadVoices = () => {
        this.voices = window.speechSynthesis.getVoices() || [];
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  configure({ geminiApiKey, bridgeUrl, bridgeHasGemini, voiceMode } = {}) {
    if (typeof geminiApiKey === 'string') {
      if (geminiApiKey.trim() !== this.geminiApiKey) {
        this._workingGeminiModel = null;
      }
      this.geminiApiKey = geminiApiKey.trim();
    }
    if (typeof bridgeUrl === 'string') {
      this.bridgeUrl = bridgeUrl.replace(/\/+$/, '');
    }
    if (typeof bridgeHasGemini === 'boolean') {
      this.bridgeHasGemini = bridgeHasGemini;
    }
    if (voiceMode === 'gemini' || voiceMode === 'browser') {
      this.voiceMode = voiceMode;
      localStorage.setItem('agy_office_voice_mode', voiceMode);
    }
  }

  getVoiceMode() {
    return this.voiceMode;
  }

  hasStudioGeminiVoice() {
    return this.voiceMode === 'gemini' && Boolean(this.geminiApiKey || (this.bridgeUrl && this.bridgeHasGemini));
  }

  setTtsEnabled(enabled) {
    this.ttsEnabled = enabled;
    if (!enabled) {
      this.stopSpeaking();
    }
  }

  stopSpeaking() {
    this._speakToken += 1;
    if (this._pendingOnCancel) {
      const cancelCb = this._pendingOnCancel;
      this._pendingOnCancel = null;
      try {
        cancelCb();
      } catch {
        // ignore
      }
    }
    if (this._abortCtrl) {
      try {
        this._abortCtrl.abort();
      } catch {
        // ignore
      }
      this._abortCtrl = null;
    }
    if (this._currentAudio) {
      try {
        this._currentAudio.pause();
        this._currentAudio.src = '';
      } catch {
        // ignore
      }
      this._currentAudio = null;
    }
    if (this._currentAudioUrl) {
      try {
        URL.revokeObjectURL(this._currentAudioUrl);
      } catch {
        // ignore
      }
      this._currentAudioUrl = null;
    }
    if (this.supportedTTS) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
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
    this.stopSpeaking();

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
      if (sessionFinal.trim()) {
        this._accumulatedFinal = `${this._accumulatedFinal} ${sessionFinal}`.replace(/\s+/g, ' ').trim();
      }
      this.recognition = null;

      // If user did NOT tap Stop yet, Chrome/Edge timed out silently — seamlessly keep listening!
      if (this.isListening && !this._userStopped && !this._cancelled) {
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

  /**
   * Smart neural voice ranking for browser SpeechSynthesis fallback.
   * Heavily favors Natural/Neural/Google/macOS Enhanced voices over robotic desktop voices.
   */
  _pickBrowserVoice(voiceCfg = {}) {
    if (!this.voices.length && this.supportedTTS) {
      this.voices = window.speechSynthesis.getVoices() || [];
    }
    const english = this.voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
    const pool = english.length > 0 ? english : this.voices;
    if (!pool.length) return null;

    const preferNames = (voiceCfg.preferNames || []).map((n) => n.toLowerCase());
    const wantGender = voiceCfg.gender || '';
    const wantAccent = voiceCfg.accent || '';

    const femaleHints = ['aria', 'ava', 'jenny', 'emma', 'sonia', 'libby', 'female', 'samantha', 'karen', 'victoria', 'moira', 'tessa', 'serena', 'zoe', 'allison', 'claire', 'hazel', 'susan'];
    const maleHints = ['guy', 'andrew', 'brian', 'ryan', 'christopher', 'eric', 'steffan', 'male', 'daniel', 'alex', 'arthur', 'oliver', 'thomas', 'george'];

    let bestVoice = pool[0];
    let bestScore = -999;

    for (const v of pool) {
      const name = (v.name || '').toLowerCase();
      const lang = (v.lang || '').toLowerCase();
      let score = 0;

      // Exact/partial match from character's curated natural preference list
      const prefIdx = preferNames.findIndex((p) => name.includes(p));
      if (prefIdx !== -1) {
        score += 140 - prefIdx * 10;
      }

      // Natural / Neural / Online voices (Edge / Chrome / macOS Premium) sound genuinely human
      if (/natural|neural|online/i.test(name)) score += 95;
      if (/premium|enhanced|siri/i.test(name)) score += 80;
      if (/google/i.test(name)) score += 70;
      if (/apple|samantha|daniel|karen|moira|tessa|serena|alex|arthur/i.test(name)) score += 55;

      // Heavily penalize robotic legacy voices
      if (/espeak|festival|compact|fred|albert|bad news|bells|boing|bubbles|cellos|deranged|good news|hysterical|pipe organ|trinoids|whisper|zarvox/i.test(name)) {
        score -= 120;
      }
      if (/microsoft (david|zira|mark|hazel) desktop/i.test(name) || /microsoft (david|zira|mark)\b/i.test(name)) {
        score -= 55;
      }

      // Accent preference (e.g. British for Professor Pip)
      if (wantAccent === 'gb' && (lang.includes('gb') || name.includes('uk') || name.includes('british'))) {
        score += 28;
      } else if (!wantAccent && lang.includes('us')) {
        score += 12;
      }

      // Gender match
      if (wantGender === 'female' && femaleHints.some((h) => name.includes(h))) score += 25;
      if (wantGender === 'male' && maleHints.some((h) => name.includes(h))) score += 25;
      if (wantGender === 'female' && maleHints.some((h) => name.includes(h))) score -= 20;
      if (wantGender === 'male' && femaleHints.some((h) => name.includes(h))) score -= 20;

      if (score > bestScore) {
        bestScore = score;
        bestVoice = v;
      }
    }

    return bestVoice;
  }

  async _fetchGeminiTtsWav(text, voiceCfg, signal) {
    const voiceName = voiceCfg.geminiVoice || 'Puck';
    const style = voiceCfg.style || 'warm, natural, friendly conversational tone';

    // 1. Direct Browser Gemini API key (highest priority when user pasted key in UI)
    if (this.geminiApiKey) {
      const candidates = this._workingGeminiModel
        ? [this._workingGeminiModel, ...GEMINI_TTS_MODELS.filter((m) => m.id !== this._workingGeminiModel.id)]
        : GEMINI_TTS_MODELS;

      for (const candidate of candidates) {
        if (signal.aborted) return null;
        try {
          if (candidate.protocol === 'interactions') {
            const res = await fetch(GEMINI_INTERACTIONS_URL, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': this.geminiApiKey,
              },
              signal,
              body: JSON.stringify({
                model: candidate.id,
                input: [
                  {
                    type: 'user_input',
                    content: [
                      {
                        type: 'text',
                        text,
                        annotations: [{ type: 'speech_metadata', style }],
                      },
                    ],
                  },
                ],
                response_format: { type: 'audio' },
                generation_config: {
                  speech_config: [{ voice: voiceName }],
                },
              }),
            });

            if (!res.ok) continue;
            const data = await res.json();

            let audioB64 = data?.output_audio?.data || '';
            if (!audioB64 && Array.isArray(data?.steps)) {
              for (let i = data.steps.length - 1; i >= 0; i--) {
                const step = data.steps[i];
                if (step?.type === 'model_output' && Array.isArray(step.content)) {
                  const audioItem = step.content.find((c) => c?.type === 'audio' && c?.data);
                  if (audioItem?.data) {
                    audioB64 = audioItem.data;
                    break;
                  }
                }
              }
            }

            if (audioB64) {
              this._workingGeminiModel = candidate;
              const bytes = base64ToUint8Array(audioB64);
              // Unary interactions returns a complete RIFF WAV file; check header just in case
              const isWav = bytes.length > 4 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
              return isWav ? new Blob([bytes], { type: 'audio/wav' }) : pcm16ToWavBlob(bytes, 24000);
            }
          } else {
            // Legacy gemini-2.5-flash-preview-tts via generateContent
            const url = `${GEMINI_MODELS_BASE}/${encodeURIComponent(candidate.id)}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
            const res = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal,
              body: JSON.stringify({
                contents: [{ parts: [{ text: `Speak naturally in a ${style}: ${text}` }] }],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName },
                    },
                  },
                },
              }),
            });

            if (!res.ok) continue;
            const data = await res.json();
            const parts = data?.candidates?.[0]?.content?.parts || [];
            const audioPart = parts.find((p) => p?.inlineData?.data);
            if (audioPart?.inlineData?.data) {
              this._workingGeminiModel = candidate;
              const mime = String(audioPart.inlineData.mimeType || '').toLowerCase();
              const bytes = base64ToUint8Array(audioPart.inlineData.data);
              if (mime.includes('wav') || mime.includes('mpeg') || mime.includes('ogg')) {
                return new Blob([bytes], { type: mime });
              }
              const rateMatch = mime.match(/rate=(\d+)/);
              const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
              return pcm16ToWavBlob(bytes, sampleRate);
            }
          }
        } catch (err) {
          if (err?.name === 'AbortError') return null;
          // Try next TTS candidate
        }
      }
    }

    // 2. Python Bridge /api/tts fallback (when GEMINI_API_KEY is set on the local Python server)
    if (this.bridgeUrl && this.bridgeHasGemini && !signal.aborted) {
      try {
        const res = await fetch(`${this.bridgeUrl}/api/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({ text, voice: voiceName, style }),
        });
        if (res.ok) {
          const blob = await res.blob();
          if (blob && blob.size > 100) {
            return blob;
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') return null;
      }
    }

    return null;
  }

  _playAudioBlob(blob, token, { onStart, onEnd }) {
    return new Promise((resolve) => {
      if (token !== this._speakToken || !this.ttsEnabled) {
        resolve(false);
        return;
      }

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this._currentAudio = audio;
      this._currentAudioUrl = url;
      this._lastVoiceSource = 'gemini';

      let started = false;
      let finished = false;
      const fireStartOnce = () => {
        if (started || token !== this._speakToken) return;
        started = true;
        this._pendingOnCancel = null;
        const durMs = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration * 1000) : 0;
        onStart?.({ source: 'gemini', durationMs: durMs });
      };

      const cleanupAndEnd = () => {
        if (finished) return;
        finished = true;
        if (this._currentAudio === audio) this._currentAudio = null;
        if (this._currentAudioUrl === url) this._currentAudioUrl = null;
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
        onEnd?.();
      };

      audio.onplaying = fireStartOnce;
      audio.onplay = fireStartOnce;
      audio.onended = () => {
        cleanupAndEnd();
        resolve(true);
      };
      audio.onerror = () => {
        cleanupAndEnd();
        resolve(false);
      };

      audio
        .play()
        .then(() => {
          fireStartOnce();
        })
        .catch(() => {
          // Autoplay blocked or decode issue — clean up and allow browser fallback
          if (this._currentAudio === audio) this._currentAudio = null;
          if (this._currentAudioUrl === url) this._currentAudioUrl = null;
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore
          }
          resolve(false);
        });
    });
  }

  _speakWithBrowser(text, voiceCfg, token, { onStart, onEnd }) {
    if (token !== this._speakToken) return;
    const estMs = Math.min(14000, Math.max(2800, text.length * 68));
    if (!this.ttsEnabled || !this.supportedTTS) {
      this._pendingOnCancel = null;
      onStart?.({ source: 'muted', durationMs: estMs });
      setTimeout(() => {
        if (token === this._speakToken) onEnd?.();
      }, Math.min(4500, Math.max(1600, text.length * 42)));
      return;
    }

    try {
      window.speechSynthesis.cancel();
      this._lastVoiceSource = 'browser';
      const utter = new SpeechSynthesisUtterance(text);
      const chosen = this._pickBrowserVoice(voiceCfg);
      if (chosen) {
        utter.voice = chosen;
        utter.lang = chosen.lang || 'en-US';
      } else {
        utter.lang = voiceCfg.accent === 'gb' ? 'en-GB' : 'en-US';
      }

      // Keep pitch & rate tightly in the natural human range so browser voices never sound metallic/robotic
      const rawPitch = voiceCfg.pitch ?? 1.0;
      const rawRate = voiceCfg.rate ?? 1.0;
      utter.pitch = Math.min(1.08, Math.max(0.94, rawPitch));
      utter.rate = Math.min(1.06, Math.max(0.94, rawRate));

      let started = false;
      let finished = false;
      const fireStartOnce = () => {
        if (started || token !== this._speakToken) return;
        started = true;
        this._pendingOnCancel = null;
        onStart?.({ source: 'browser', durationMs: estMs });
      };
      const finishOnce = () => {
        if (finished) return;
        finished = true;
        fireStartOnce();
        onEnd?.();
      };

      utter.onstart = fireStartOnce;
      utter.onend = finishOnce;
      utter.onerror = finishOnce;

      // In headless/sandbox browsers where speechSynthesis.onstart never fires, ensure text still reveals promptly
      setTimeout(fireStartOnce, 350);
      setTimeout(finishOnce, Math.min(14000, Math.max(2500, text.length * 78)));
      window.speechSynthesis.speak(utter);
    } catch {
      this._pendingOnCancel = null;
      onStart?.({ source: 'fallback', durationMs: estMs });
      setTimeout(() => {
        if (token === this._speakToken) onEnd?.();
      }, 2400);
    }
  }

  speak(rawText, voiceCfg = {}, { onStart, onEnd, onCancel } = {}) {
    const text = cleanSpeechText(rawText);
    if (!text) {
      onStart?.({ source: 'empty', durationMs: 2000 });
      onEnd?.();
      return;
    }

    this.stopSpeaking();
    const token = this._speakToken;
    this._pendingOnCancel = onCancel || null;

    if (!this.ttsEnabled) {
      this._pendingOnCancel = null;
      const estMs = Math.min(5500, Math.max(2200, text.length * 48));
      onStart?.({ source: 'muted', durationMs: estMs });
      setTimeout(() => {
        if (token === this._speakToken) onEnd?.();
      }, estMs);
      return;
    }

    // Prefer studio-grade Gemini Natural AI Voice whenever configured!
    if (this.hasStudioGeminiVoice()) {
      const ctrl = new AbortController();
      this._abortCtrl = ctrl;

      (async () => {
        const wavBlob = await this._fetchGeminiTtsWav(text, voiceCfg, ctrl.signal);
        if (token !== this._speakToken || ctrl.signal.aborted) return;

        if (wavBlob) {
          const played = await this._playAudioBlob(wavBlob, token, { onStart, onEnd });
          if (played || token !== this._speakToken) return;
        }

        // Seamless natural browser voice fallback if Gemini TTS is unavailable/quota-limited
        this._speakWithBrowser(text, voiceCfg, token, { onStart, onEnd });
      })();
      return;
    }

    this._speakWithBrowser(text, voiceCfg, token, { onStart, onEnd });
  }
}

export const voiceEngine = new VoiceEngine();
