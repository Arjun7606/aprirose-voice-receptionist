import { GoogleGenAI, Modality } from "@google/genai";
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

export class GeminiLiveReceptionistClient {
  private session: any = null;
  private inputAudioCtx: AudioContext | null = null;
  private outputAudioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private nextPlayTime = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private callbacks: LiveSessionCallbacks;
  private isMuted = false;
  private closed = false;
  private failed = false;
  private speakerEnabled = true;
  private outputGain: GainNode | null = null;
  private userTranscript = "";

  constructor(callbacks: LiveSessionCallbacks) {
    this.callbacks = callbacks;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  public setSpeakerEnabled(enabled: boolean) {
    this.speakerEnabled = enabled;
    if (this.outputGain) this.outputGain.gain.value = enabled ? 1 : 0;
  }

  public async connect() {
    let lastError: unknown;
    // The permanent API key stays in the Worker. This client only receives a
    // single-use session credential, constrained to Aprirose's server config.
    // 1. Request microphone permission first so browser audio is ready immediately
    try {
      this.callbacks.onStatusChange(
        "connecting",
        "Requesting microphone access...",
      );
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
    } catch (micErr: any) {
      this.callbacks.onStatusChange(
        "error",
        "Please allow microphone access, or type your message below.",
      );
      throw micErr;
    }

    try {
      this.callbacks.onStatusChange("connecting", "Connecting your call…");
      const response = await fetch("/api/voice/session", { method: "POST" });
      const session = (await response.json()) as {
        token?: string;
        model?: string;
        error?: string;
      };
      if (this.closed) return;
      if (!response.ok || !session.token || !session.model) {
        throw new Error(
          session.error ||
            "Voice is temporarily unavailable. Please try again.",
        );
      }
      const ai = new GoogleGenAI({
        apiKey: session.token,
        httpOptions: { apiVersion: "v1alpha" },
      });
      const modelName = session.model;
      const config = { responseModalities: [Modality.AUDIO] };
      this.outputAudioCtx = new AudioContext({ sampleRate: 24000 });
      this.outputGain = this.outputAudioCtx.createGain();
      this.outputGain.gain.value = this.speakerEnabled ? 1 : 0;
      this.outputGain.connect(this.outputAudioCtx.destination);
      await this.outputAudioCtx.resume();
      this.session = await ai.live.connect({
        model: modelName,
        config,
        callbacks: {
          onopen: () => {
            if (!this.closed)
              this.callbacks.onStatusChange(
                "connected",
                "Connected. How can we help you?",
              );
          },
          onmessage: (message: any) => {
            if (!this.closed) this.handleServerMessage(message);
          },
          onerror: (err: any) => {
            this.failed = true;
            if (!this.closed)
              this.callbacks.onStatusChange(
                "error",
                "The voice connection was interrupted. Please try again.",
              );
            this.cleanupAudio();
          },
          onclose: (ev: any) => {
            if (!this.closed && !this.failed)
              this.callbacks.onStatusChange("disconnected", "Call ended");
            this.cleanupAudio();
          },
        },
      });

      if (this.closed || this.failed) {
        this.session.close();
        this.session = null;
        this.cleanupAudio();
        return;
      }

      await this.startMicrophonePipeline();

      // Trigger initial spoken greeting from the receptionist
      this.sendTextMessage(
        'A caller just connected to the Aprirose Trading Limited voice receptionist line. Remember to pronounce Aprirose clearly as "Ap-ree-rose" (three syllables: Ap-ree-rose, never Aprose). Greet them warmly in 2 sentences and ask how you can help them today.',
      );
      return;
    } catch (err) {
      lastError = err;
    }

    this.cleanupAudio();
    if (!this.closed)
      this.callbacks.onStatusChange(
        "error",
        "We couldn’t connect your call. Please try again shortly.",
      );
    throw lastError;
  }

  public sendTextMessage(text: string) {
    if (!this.session) return;
    try {
      this.session.sendRealtimeInput({ text });
    } catch {
      try {
        this.session.sendClientContent({
          turns: [{ role: "user", parts: [{ text }] }],
          turnComplete: true,
        });
      } catch (e) {
        console.error("Failed to send text to Live session:", e);
      }
    }
  }

  private handleServerMessage(message: any) {
    const content = message?.serverContent;

    if (content?.interrupted) {
      this.stopPlaybackQueue();
    }

    if (content?.inputTranscription?.text) {
      this.userTranscript += content.inputTranscription.text;
      this.callbacks.onUserTranscript(this.userTranscript, false);
    }

    if (content?.outputTranscription?.text) {
      const normalizedTranscript = content.outputTranscription.text.replace(
        /\bAp-?ree-?rose\b/gi,
        "Aprirose",
      );
      this.callbacks.onAssistantTranscript(normalizedTranscript, false);
    }

    if (content?.turnComplete || content?.interrupted) {
      if (this.userTranscript)
        this.callbacks.onUserTranscript(this.userTranscript, true);
      this.userTranscript = "";
      this.callbacks.onAssistantTranscript("", true);
    }

    if (content?.modelTurn?.parts) {
      for (const part of content.modelTurn.parts) {
        if (part.inlineData?.data) {
          this.enqueueAudioChunk(part.inlineData.data);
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
            response: {
              result: "Buyer qualification fields updated in live CRM.",
            },
          });
        } else if (fc.name === "update_simulated_meeting") {
          this.callbacks.onMeetingUpdated({
            status: args.status || "collecting",
            date: args.date,
            clockTime: args.clockTime,
            amPm: args.amPm,
            timezone: args.timezone,
            locationLabel: args.locationLabel,
            confirmedAt:
              args.status === "demo_booked"
                ? new Date().toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : undefined,
          });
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
        this.session.sendToolResponse({ functionResponses });
      }
    }
  }

  private async startMicrophonePipeline() {
    if (!this.mediaStream) return;

    // Use native hardware AudioContext sample rate and downsample cleanly to 16kHz PCM
    this.inputAudioCtx = new AudioContext();
    if (this.inputAudioCtx.state === "suspended") {
      await this.inputAudioCtx.resume();
    }
    const nativeRate = this.inputAudioCtx.sampleRate;
    const source = this.inputAudioCtx.createMediaStreamSource(this.mediaStream);
    this.processorNode = this.inputAudioCtx.createScriptProcessor(4096, 1, 1);

    this.processorNode.onaudioprocess = (event) => {
      if (this.isMuted || !this.session) {
        this.callbacks.onAudioLevel(0, 0);
        return;
      }
      const inputData = event.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < inputData.length; i++) {
        sum += inputData[i] * inputData[i];
      }
      const rms = Math.min(1, Math.sqrt(sum / inputData.length) * 4);
      this.callbacks.onAudioLevel(rms, 0);

      const pcm16kBuffer = downsampleTo16kPCM(inputData, nativeRate);
      const base64Audio = arrayBufferToBase64(pcm16kBuffer);

      try {
        this.session.sendRealtimeInput({
          audio: {
            data: base64Audio,
            mimeType: "audio/pcm;rate=16000",
          },
        });
      } catch {
        // Ignore transient send errors on close
      }
    };

    source.connect(this.processorNode);
    this.processorNode.connect(this.inputAudioCtx.destination);
  }

  private enqueueAudioChunk(base64Pcm24k: string) {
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
    this.callbacks.onAudioLevel(0, outLevel);

    const audioBuffer = this.outputAudioCtx.createBuffer(
      1,
      float32.length,
      24000,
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
    if (this.outputAudioCtx) {
      this.nextPlayTime = this.outputAudioCtx.currentTime;
    }
  }

  private cleanupAudio() {
    this.stopPlaybackQueue();
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode = null;
    }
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
