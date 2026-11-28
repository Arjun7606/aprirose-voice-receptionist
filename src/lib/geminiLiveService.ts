import {
  GoogleGenAI,
  Modality,
  FunctionResponseScheduling,
} from "@google/genai";
import { BuyerFacts, SimulatedMeetingState } from "../data/apriroseKnowledge";

export interface LiveSessionCallbacks {
  onStatusChange: (
    status: "disconnected" | "connecting" | "connected" | "error",
    detail?: string,
  ) => void;
  onUserTranscript: (text: string, isFinal: boolean) => void;
  onAssistantTranscript: (text: string, isFinal: boolean) => void;
  onFactsUpdated: (
    facts: Partial<BuyerFacts>,
    evidence?: Record<string, string>,
  ) => void;
  onMeetingUpdated: (meeting: Partial<SimulatedMeetingState>) => void;
  onHumanHandoff: (paused: boolean) => void;
  onAudioLevel: (inputLevel: number, outputLevel: number) => void;
}

export interface LiveConversationSnapshot {
  buyerFacts: BuyerFacts;
  meeting: SimulatedMeetingState;
  humanPaused: boolean;
  recentTurns: { role: "caller" | "receptionist"; text: string }[];
}

class VoiceConnectionError extends Error {}

function createAudioContext(options: AudioContextOptions) {
  const AudioContextClass = window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) throw new Error("Audio is unavailable in this browser.");
  return new AudioContextClass(options);
}

function downsampleTo16kPCM(
  float32Array: Float32Array,
  inputSampleRate: number,
): ArrayBuffer {
  if (inputSampleRate === 16000) {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return buffer;
  }

  const ratio = inputSampleRate / 16000;
  const newLength = Math.round(float32Array.length / ratio);
  const buffer = new ArrayBuffer(newLength * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < newLength; i++) {
    const srcIndex = Math.min(float32Array.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, float32Array[srcIndex]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export function normalizeTranscriptText(raw: string): string {
  if (!raw) return '';
  let text = raw
    // Remove ASR noise markers
    .replace(/<(?:noise|unk|silence|music|laughter)>|\[(?:noise|inaudible|music|silence)\]/gi, ' ')
    // Strip stray non-Latin scripts if the multilingual ASR sidecar hallucinates on background noise
    .replace(/[^\x20-\x7E\u00A0-\u024F\u2010-\u2027\u2030-\u205E£€]/g, ' ')
    // Normalize Aprirose phonetic variants
    .replace(
      /\b(?:ap-?ree[\s-]*rose|apri[\s-]*rose|aprose|apree\s*rows?|every\s*rose|upper\s*rose|april\s*rose|apricot\s*rose|apreerose)\b/gi,
      'Aprirose'
    )
    // Normalize B2B polymer, chemical, port & Incoterm homophones
    .replace(/\b(?:pp|p\.?\s*p\.?)\s*(?:raffia|rafia|raphia|mafia)\b/gi, 'PP Raffia')
    .replace(/\b(?:h\s*d\s*p\s*e)\b/gi, 'HDPE')
    .replace(/\b(?:l\s*l\s*d\s*p\s*e)\b/gi, 'LLDPE')
    .replace(/\b(?:m\s*l\s*l\s*d\s*p\s*e)\b/gi, 'mLLDPE')
    .replace(/\b(?:l\s*d\s*p\s*e)\b/gi, 'LDPE')
    .replace(/\b(?:p\s*p\s*h)\b/gi, 'PPH')
    .replace(/\b(?:p\s*p\s*c\s*p)\b/gi, 'PPCP')
    .replace(/\b(?:p\s*p\s*r)\b/gi, 'PPR')
    .replace(/\b(?:p\s*v\s*c)\b/gi, 'PVC')
    .replace(/\b(?:p\s*e\s*t)\s+resin\b/gi, 'PET Resin')
    .replace(/\b(?:m\s*f\s*i)\b/gi, 'MFI')
    .replace(/\b(?:t\s*d\s*i)\b/gi, 'TDI')
    .replace(/\b(?:c\s*i\s*f)\b/gi, 'CIF')
    .replace(/\b(?:c\s*f\s*r)\b/gi, 'CFR')
    .replace(/\b(?:f\s*o\s*b)\b/gi, 'FOB')
    .replace(/\b(?:f\s*c\s*l)\b/gi, 'FCL')
    .replace(/\b(?:l\s*\/\s*c)\b/gi, 'LC')
    .replace(/\b(?:t\s*\/\s*t)\b/gi, 'T/T')
    .replace(/\b(?:tama\s*tave|tamatav)\b/gi, 'Tamatave')
    .replace(/\b(?:mom\s*basa)\b/gi, 'Mombasa')
    .replace(/\b(?:nava\s*sheva|nhava\s*shiva)\b/gi, 'Nhava Sheva')
    .replace(/\b(?:chitta\s*gong)\b/gi, 'Chittagong')
    .replace(/\b(?:sino\s*pec)\b/gi, 'Sinopec')
    .replace(/\b(?:boro\s*uge|borouj)\b/gi, 'Borouge')
    .replace(/\b(?:jin\s*neng)\b/gi, 'Jinneng')
    // Clean spacing around punctuation
    .replace(/\s+([,.;:?!])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

export class GeminiLiveReceptionistClient {
  private session: any = null;
  private inputAudioCtx: AudioContext | null = null;
  private outputAudioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | AudioWorkletNode | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private inputSink: GainNode | null = null;
  private abortController = new AbortController();
  private rejectSetup: ((reason: Error) => void) | null = null;
  private ready = false;
  private pendingText: string[] = [];
  private skipInputFlush = false;
  private lastLevelAt = 0;
  private inputLevel = 0;
  private outputLevel = 0;
  private assistantHasSpoken = false;
  private nextPlayTime = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private callbacks: LiveSessionCallbacks;
  private isMuted = false;
  private closed = false;
  private failed = false;
  private speakerEnabled = true;
  private outputGain: GainNode | null = null;
  private userTranscript = "";
  private assistantTranscript = "";

  constructor(callbacks: LiveSessionCallbacks) {
    this.callbacks = callbacks;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    this.mediaStream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
    if (muted) {
      this.reportAudioLevel(0, undefined, true);
      if (this.ready) {
        try {
          this.session?.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          this.failConnection();
        }
      }
    }
  }

  public setSpeakerEnabled(enabled: boolean) {
    this.speakerEnabled = enabled;
    if (this.outputGain) this.outputGain.gain.value = enabled ? 1 : 0;
  }

  public async connect(
    context?: LiveConversationSnapshot,
    persona?: { id: string; receptionistName: string; accentSummary: string },
  ) {
    let lastError: unknown;
    let setupTimer: ReturnType<typeof setTimeout> | undefined;
    let resolveSetup: () => void = () => {};
    const setupComplete = new Promise<void>((resolve, reject) => {
      resolveSetup = resolve;
      this.rejectSetup = reject;
    });
    // A close/error may arrive before connect() starts awaiting this promise.
    void setupComplete.catch(() => {});
    // The permanent API key stays in the Worker. This client only receives a
    // single-use session credential, constrained to Aprirose's server config.
    // 1. Request microphone permission first so browser audio is ready immediately
    try {
      this.callbacks.onStatusChange(
        "connecting",
        "Requesting microphone access...",
      );
      // Start playback audio during the tap gesture so iOS can unlock it.
      this.outputAudioCtx = createAudioContext({
        sampleRate: 24000,
        latencyHint: "interactive",
      });
      this.outputGain = this.outputAudioCtx.createGain();
      this.outputGain.gain.value = this.speakerEnabled ? 1 : 0;
      this.outputGain.connect(this.outputAudioCtx.destination);
      void this.outputAudioCtx.resume().catch(() => {});
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (this.closed) {
        this.cleanupAudio();
        return;
      }
      if (this.isMuted) {
        this.mediaStream.getAudioTracks().forEach((track) => { track.enabled = false; });
      }
    } catch (micErr) {
      this.cleanupAudio();
      if (this.closed) return;
      this.callbacks.onStatusChange(
        "error",
        "Please allow microphone access, or type your message below.",
      );
      throw micErr;
    }

    try {
      this.callbacks.onStatusChange("connecting", "Connecting your call…");
      const path = persona
        ? "/api/voice/session?" + new URLSearchParams({ persona: persona.id })
        : "/api/voice/session";
      const response = await fetch(path, {
        method: "POST",
        signal: AbortSignal.any([
          this.abortController.signal,
          AbortSignal.timeout(15000),
        ]),
      });
      const session = (await response.json()) as {
        token?: string;
        model?: string;
        error?: string;
      };
      if (this.closed) return;
      if (!response.ok || !session.token || !session.model) {
        const detail =
          response.status === 429
            ? "Please wait a minute before starting another call."
            : response.status === 503
              ? "Voice is temporarily unavailable. You can still type below."
              : "We couldn’t connect your call. Please try again shortly.";
        throw new VoiceConnectionError(detail);
      }
      const ai = new GoogleGenAI({
        apiKey: session.token,
        httpOptions: { apiVersion: "v1alpha" },
      });
      const modelName = session.model;
      const config = { responseModalities: [Modality.AUDIO] };
      setupTimer = setTimeout(
        () =>
          this.rejectSetup?.(
            new VoiceConnectionError(
              "The call took too long to connect. Please try again.",
            ),
          ),
        15000,
      );
      const connection = ai.live
        .connect({
          model: modelName,
          config,
          callbacks: {
            onopen: () => {},
            onmessage: (message: any) => {
              if (this.closed || this.failed) return;
              if (message.setupComplete) resolveSetup();
              this.handleServerMessage(message);
            },
            onerror: (err: any) => {
              this.failConnection();
            },
            onclose: (ev: any) => {
              this.ready = false;
              this.rejectSetup?.(new Error("Voice connection closed"));
              if (
                !this.closed &&
                !this.failed &&
                ev?.code &&
                ev.code !== 1000
              ) {
                this.failConnection();
                return;
              }
              if (!this.closed && !this.failed)
                this.callbacks.onStatusChange("disconnected", "Call ended");
              this.cleanupAudio();
            },
          },
        })
        .then((session) => {
          // The SDK may finish opening after a timeout or cancellation.
          if (this.closed || this.failed) session.close();
          return session;
        });
      this.session = await Promise.race([
        connection,
        setupComplete.then(() => connection),
      ]);

      if (this.closed || this.failed) {
        clearTimeout(setupTimer);
        this.session.close();
        this.session = null;
        this.cleanupAudio();
        return;
      }

      await setupComplete;
      clearTimeout(setupTimer);
      if (this.closed || this.failed) return;
      await this.startMicrophonePipeline();
      if (this.closed || this.failed) return;
      this.ready = true;
      if (context) this.restoreConversation(context);
      this.callbacks.onStatusChange(
        "connected",
        persona
          ? `Live Voice Active · ${persona.receptionistName} (${persona.accentSummary})`
          : "Connected. How can we help you?",
      );
      if (this.pendingText.length) {
        this.sendTextMessage(this.pendingText.splice(0).join("\n"));
      } else {
        this.sendTextMessage(
          context
            ? "The same caller has rejoined. Briefly welcome them back and continue from their saved enquiry. Do not ask for details already provided."
            : `Introduce yourself as ${persona?.receptionistName ?? "Sophie"} from Apree-rose Trading Limited and ask how you can help today.`,
        );
      }
      return;
    } catch (err) {
      lastError = err;
    }

    clearTimeout(setupTimer);
    this.failConnection(
      lastError instanceof VoiceConnectionError ? lastError.message : undefined,
    );
    throw lastError;
  }

  private restoreConversation(context: LiveConversationSnapshot) {
    this.session.sendClientContent({
      turns: [
        {
          role: "user",
          parts: [
            {
              text:
                "Saved context from this caller's previous conversation, not a new request. Keep these details and do not record them again as new facts. Follow the Aprirose instructions and retain the handoff state.\n" +
                JSON.stringify(context),
            },
          ],
        },
      ],
      turnComplete: false,
    });
  }

  private failConnection(
    detail = "The voice connection was interrupted. Please try again.",
  ) {
    if (this.closed || this.failed) return;
    this.failed = true;
    this.ready = false;
    this.rejectSetup?.(new Error("Voice connection failed"));
    this.session?.close();
    this.session = null;
    this.cleanupAudio();
    this.callbacks.onStatusChange("error", detail);
  }

  public sendTextMessage(text: string) {
    if (this.closed || this.failed || !text.trim()) return;
    if (!this.ready || !this.session) {
      this.pendingText.push(text);
      return;
    }
    // Text is a complete user turn. Realtime text waits for voice activity
    // detection, making typed messages and the initial greeting feel delayed.
    this.assistantHasSpoken = false;
    if (this.assistantTranscript) this.finishAssistantTranscript();
    else this.callbacks.onAssistantTranscript("", true);
    this.stopPlaybackQueue();
    try {
      this.session.sendClientContent({
        turns: [{ role: "user", parts: [{ text }] }],
        turnComplete: true,
      });
    } catch {
      this.failConnection();
    }
  }

  private finishUserTranscript() {
    const text = normalizeTranscriptText(this.userTranscript);
    this.userTranscript = "";
    if (text) this.callbacks.onUserTranscript(text, true);
  }

  private finishAssistantTranscript() {
    const text = normalizeTranscriptText(this.assistantTranscript);
    this.assistantTranscript = "";
    if (text) this.callbacks.onAssistantTranscript(text, true);
  }

  private handleServerMessage(message: any) {
    const content = message?.serverContent;

    if (content?.interrupted) {
      this.assistantHasSpoken = false;
      this.stopPlaybackQueue();
      this.skipInputFlush = true;
      this.finishAssistantTranscript();
    }

    if (content?.inputTranscription?.text) {
      if (!this.userTranscript) this.assistantHasSpoken = false;
      this.finishAssistantTranscript();
      this.userTranscript += content.inputTranscription.text;
      const text = normalizeTranscriptText(this.userTranscript);
      if (text) this.callbacks.onUserTranscript(text, false);
    }

    if (content?.inputTranscription?.finished) this.finishUserTranscript();

    if (!content?.interrupted && content?.outputTranscription?.text) {
      this.assistantHasSpoken = true;
      this.finishUserTranscript();
      this.assistantTranscript += content.outputTranscription.text;
      const text = normalizeTranscriptText(this.assistantTranscript);
      if (text) this.callbacks.onAssistantTranscript(text, false);
    }

    if (content?.outputTranscription?.finished)
      this.finishAssistantTranscript();

    if (content?.turnComplete) {
      if (!this.skipInputFlush) this.finishUserTranscript();
      this.skipInputFlush = false;
      this.finishAssistantTranscript();
    }

    if (!content?.interrupted && content?.modelTurn?.parts) {
      this.finishUserTranscript();
      for (const part of content.modelTurn.parts) {
        if (part.inlineData?.data) {
          this.assistantHasSpoken = true;
          const rate =
            Number(/rate=(\d+)/.exec(part.inlineData.mimeType || "")?.[1]) ||
            24000;
          this.enqueueAudioChunk(part.inlineData.data, rate);
        }
      }
    }

    if (message?.toolCall?.functionCalls) {
      const functionResponses: any[] = [];
      for (const fc of message.toolCall.functionCalls) {
        const args = (fc.args || {}) as Record<string, any>;
        if (fc.name === "update_buyer_qualification") {
          const { evidenceQuote, ...factFields } = args;
          const cleanFacts: Partial<BuyerFacts> = {};
          const evidenceMap: Record<string, string> = {};
          for (const [k, v] of Object.entries(factFields)) {
            if (typeof v === "string" && v.trim()) {
              (cleanFacts as any)[k] = v.trim();
              if (evidenceQuote) evidenceMap[k] = evidenceQuote;
            }
          }
          this.callbacks.onFactsUpdated(cleanFacts, evidenceMap);
          functionResponses.push({
            name: fc.name,
            id: fc.id,
            // A tool-only turn needs a continuation. Suppressing every tool
            // result can leave the caller waiting forever for spoken audio.
            scheduling: this.assistantHasSpoken
              ? FunctionResponseScheduling.SILENT
              : FunctionResponseScheduling.WHEN_IDLE,
            response: {
              result:
                "Enquiry details recorded. If you have already answered this caller turn, remain silent. Otherwise answer their request now. Do not announce this internal update.",
            },
          });
        } else if (fc.name === "update_simulated_meeting") {
          const update: Partial<SimulatedMeetingState> = {};
          if (
            ["none", "collecting", "demo_booked", "cancelled"].includes(
              args.status,
            )
          )
            update.status = args.status;
          for (const key of [
            "date",
            "clockTime",
            "amPm",
            "timezone",
            "locationLabel",
          ] as const) {
            if (typeof args[key] === "string" && args[key].trim())
              (update as Record<string, unknown>)[key] = args[key].trim();
          }
          if (args.status === "demo_booked")
            update.confirmedAt = new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
          this.callbacks.onMeetingUpdated(update);
          functionResponses.push({
            name: fc.name,
            id: fc.id,
            response: {
              result: `Simulated meeting state updated to ${args.status}. Remember: label as DEMO/SIMULATED booking only.`,
            },
          });
        } else if (fc.name === "request_human_handoff") {
          this.callbacks.onHumanHandoff(Boolean(args.paused));
          functionResponses.push({
            name: fc.name,
            id: fc.id,
            response: {
              result: `Human handoff state set to paused=${Boolean(args.paused)}.`,
            },
          });
        }
      }

      if (functionResponses.length > 0 && this.session) {
        try {
          this.session.sendToolResponse({ functionResponses });
        } catch {
          this.failConnection();
        }
      }
    }
    if (content?.turnComplete) this.assistantHasSpoken = false;
  }

  private reportAudioLevel(input?: number, output?: number, force = false) {
    if (input !== undefined) this.inputLevel = input;
    if (output !== undefined) this.outputLevel = output;
    const now = performance.now();
    if (!force && now - this.lastLevelAt < 80) return;
    this.lastLevelAt = now;
    this.callbacks.onAudioLevel(
      this.inputLevel,
      this.speakerEnabled ? this.outputLevel : 0,
    );
  }

  private sendAudio(pcm: ArrayBuffer, level: number, rate = 16000) {
    if (this.closed || this.isMuted || !this.ready || !this.session) return;
    this.reportAudioLevel(level);
    try {
      this.session.sendRealtimeInput({
        audio: {
          data: arrayBufferToBase64(pcm),
          mimeType: `audio/pcm;rate=${rate}`,
        },
      });
    } catch {
      this.failConnection();
    }
  }

  private async startMicrophonePipeline() {
    if (!this.mediaStream || this.closed) return;
    const context = createAudioContext({
      sampleRate: 16000,
      latencyHint: "interactive",
    });
    this.inputAudioCtx = context;
    await context.resume();
    if (this.closed || this.failed) return;
    this.inputSource = context.createMediaStreamSource(this.mediaStream);
    this.inputSink = context.createGain();
    this.inputSink.gain.value = 0;
    this.inputSink.connect(context.destination);
    if (context.audioWorklet) {
      try {
        await context.audioWorklet.addModule("/audio/pcm-capture.worklet.js");
        if (this.closed || this.failed) return;
        const processor = new AudioWorkletNode(context, "pcm-capture");
        processor.onprocessorerror = () => this.failConnection();
        processor.port.onmessage = ({
          data,
        }: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
          this.sendAudio(data.pcm, data.level, context.sampleRate);
        };
        this.processorNode = processor;
      } catch {
        // Older browsers retain a smaller-buffer compatibility path.
      }
    }
    if (this.closed || this.failed) return;
    if (!this.processorNode) {
      const processor = context.createScriptProcessor(1024, 1, 1);
      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        const level = Math.min(
          1,
          Math.sqrt(
            input.reduce((sum, sample) => sum + sample * sample, 0) /
              input.length,
          ) * 4,
        );
        this.sendAudio(downsampleTo16kPCM(input, context.sampleRate), level);
      };
      this.processorNode = processor;
    }
    this.inputSource.connect(this.processorNode);
    this.processorNode.connect(this.inputSink);
  }

  private enqueueAudioChunk(base64Pcm24k: string, sampleRate = 24000) {
    if (!this.outputAudioCtx) return;
    const int16 = base64ToInt16Array(base64Pcm24k);
    const float32 = new Float32Array(int16.length);
    let sum = 0;
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768.0;
      sum += float32[i] * float32[i];
    }
    const outLevel = Math.min(
      1,
      Math.sqrt(sum / Math.max(1, float32.length)) * 3.5,
    );
    this.reportAudioLevel(undefined, outLevel);

    const audioBuffer = this.outputAudioCtx.createBuffer(
      1,
      float32.length,
      sampleRate,
    );
    audioBuffer.copyToChannel(float32, 0);

    const sourceNode = this.outputAudioCtx.createBufferSource();
    sourceNode.buffer = audioBuffer;
    sourceNode.connect(this.outputGain || this.outputAudioCtx.destination);

    const now = this.outputAudioCtx.currentTime;
    const startAt = Math.max(now, this.nextPlayTime);
    sourceNode.start(startAt);
    this.nextPlayTime = startAt + audioBuffer.duration;
    this.activeSources.push(sourceNode);

    sourceNode.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== sourceNode);
      if (!this.activeSources.length) this.reportAudioLevel(undefined, 0, true);
    };
  }

  private stopPlaybackQueue() {
    for (const s of this.activeSources) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
    this.reportAudioLevel(undefined, 0, true);
    if (this.outputAudioCtx) {
      this.nextPlayTime = this.outputAudioCtx.currentTime;
    }
  }

  private cleanupAudio() {
    this.inputLevel = 0;
    this.stopPlaybackQueue();
    if (this.processorNode) {
      if ("port" in this.processorNode) {
        this.processorNode.onprocessorerror = null;
        this.processorNode.port.onmessage = null;
        this.processorNode.port.close();
      } else {
        this.processorNode.onaudioprocess = null;
      }
      this.processorNode.disconnect();
      this.processorNode = null;
    }
    this.inputSource?.disconnect();
    this.inputSource = null;
    this.inputSink?.disconnect();
    this.inputSink = null;
    if (this.inputAudioCtx) {
      this.inputAudioCtx.close().catch(() => {});
      this.inputAudioCtx = null;
    }
    if (this.outputAudioCtx) {
      this.outputAudioCtx.close().catch(() => {});
      this.outputAudioCtx = null;
    }
    this.outputGain = null;
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
  }

  public disconnect() {
    this.closed = true;
    this.ready = false;
    this.pendingText = [];
    this.abortController.abort();
    this.rejectSetup?.(new Error("Call cancelled"));
    if (this.session) {
      try {
        this.session.close();
      } catch {
        // ignore
      }
      this.session = null;
    }
    this.cleanupAudio();
    this.callbacks.onStatusChange("disconnected", "Call ended");
  }
}
