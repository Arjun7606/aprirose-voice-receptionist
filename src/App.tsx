import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  CalendarDays,
  Check,
  Copy,
  Headphones,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  BuyerFacts,
  SimulatedMeetingState,
} from "./data/apriroseKnowledge";
import { extractFactsAndProcessTurn } from "./lib/apriroseGroundedEngine";
import type { GeminiLiveReceptionistClient } from "./lib/geminiLiveService";
import { KnowledgeBase } from "./components/KnowledgeBase";

type Turn = {
  id: string;
  role: "caller" | "receptionist";
  text: string;
  time: string;
};
type CallStatus = "disconnected" | "connecting" | "connected" | "error";
const time = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const welcome = (): Turn => ({
  id: crypto.randomUUID(),
  role: "receptionist",
  text: "Welcome to Aprirose Trading Limited. I can help with product enquiries, quotation requests or arranging a sales meeting. How can I help you today?",
  time: time(),
});
const examples = [
  [
    "Explore our products",
    "Which polymers and industrial chemicals do you supply?",
  ],
  [
    "Request a quotation",
    "I’m looking for 100 MT of PP raffia, shipped to Tamatave, Madagascar. Can you help with a quotation?",
  ],
  ["Arrange a meeting", "I’d like to arrange a meeting with your sales team."],
];
const factLabels: [keyof BuyerFacts, string][] = [
  ["company", "Company"],
  ["companyCountry", "Company country"],
  ["buyerType", "Business activity"],
  ["material", "Product"],
  ["application", "Application"],
  ["requestedGrade", "Grade"],
  ["mfi", "MFI"],
  ["preferredProducer", "Preferred producer"],
  ["quantity", "Order quantity"],
  ["monthlyVolume", "Monthly volume"],
  ["dischargePort", "Destination port"],
  ["destinationCity", "Destination city"],
  ["destinationCountry", "Destination country"],
  ["shippingTermRequested", "Shipping terms"],
  ["paymentTermsRequested", "Payment terms"],
  ["shipmentTiming", "Shipment timing"],
  ["contactName", "Contact name"],
  ["email", "Email"],
  ["phone", "Phone / WhatsApp"],
  ["preferredContactMethod", "Preferred contact"],
  ["technicalSpecification", "Technical specification"],
  ["preferredOrigin", "Preferred origin"],
  ["technicalDocumentRequested", "Documents requested"],
  ["specialRequirements", "Other requirements"],
  ["equivalentGradeAcceptable", "Equivalent grade"],
];

export default function App() {
  const [status, setStatus] = useState<CallStatus>("disconnected");
  const [statusDetail, setStatusDetail] = useState("Ready when you are");
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [level, setLevel] = useState(0);
  const [transcript, setTranscript] = useState<Turn[]>(() => [welcome()]);
  const [input, setInput] = useState("");
  const [facts, setFacts] = useState<BuyerFacts>({});
  const [meeting, setMeeting] = useState<SimulatedMeetingState>({
    status: "none",
    validationNotes: [],
  });
  const [humanPaused, setHumanPaused] = useState(false);
  const [panel, setPanel] = useState<"summary" | "knowledge">("summary");
  const [copied, setCopied] = useState(false);
  const client = useRef<GeminiLiveReceptionistClient | null>(null);
  const recognition = useRef<any>(null);
  const factsRef = useRef(facts);
  const meetingRef = useRef(meeting);
  const humanRef = useRef(false);
  const activeRef = useRef(false);
  const speakerRef = useRef(true);
  const mutedRef = useRef(false);
  const speakingRef = useRef(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const callAbortRef = useRef<AbortController | null>(null);
  const mode = useRef<"live" | "browser">("browser");
  const generation = useRef(0);
  const recognitionBlocked = useRef(false);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const scrollArea = useRef<HTMLDivElement>(null);
  const processInputRef = useRef<(text: string, live?: boolean) => void>(
    () => {},
  );

  useEffect(() => {
    try {
      localStorage.removeItem("aprirose_gemini_api_key");
    } catch {
      /* Restricted browser storage must not prevent a call. */
    }
  }, []);
  useEffect(() => {
    const area = scrollArea.current;
    if (area) area.scrollTop = area.scrollHeight;
  }, [transcript]);
  useEffect(
    () => () => {
      generation.current++;
      activeRef.current = false;
      callAbortRef.current?.abort();
      utteranceRef.current = null;
      clearTimeout(restartTimer.current);
      client.current?.disconnect();
      recognition.current?.abort();
      window.speechSynthesis?.cancel();
    },
    [],
  );

  function updateFacts(next: Partial<BuyerFacts>) {
    factsRef.current = { ...factsRef.current, ...next };
    setFacts(factsRef.current);
  }
  function updateMeeting(next: Partial<SimulatedMeetingState>) {
    meetingRef.current = { ...meetingRef.current, ...next };
    setMeeting(meetingRef.current);
  }
  function updateHuman(paused: boolean) {
    humanRef.current = paused;
    setHumanPaused(paused);
  }

  function startListening() {
    if (
      !activeRef.current ||
      mode.current !== "browser" ||
      mutedRef.current ||
      speakingRef.current ||
      recognitionBlocked.current ||
      recognition.current
    )
      return;
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const listener = new SpeechRecognition();
    const current = generation.current;
    recognition.current = listener;
    listener.lang = "en-GB";
    listener.continuous = true;
    listener.interimResults = false;
    listener.onresult = (event: any) => {
      if (current !== generation.current || recognition.current !== listener)
        return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal && activeRef.current && !mutedRef.current)
          processInputRef.current(event.results[i][0].transcript);
      }
    };
    listener.onerror = (event: any) => {
      if (current !== generation.current || recognition.current !== listener)
        return;
      if (
        ["not-allowed", "service-not-allowed", "audio-capture"].includes(
          event.error,
        )
      ) {
        recognitionBlocked.current = true;
        activeRef.current = false;
        setStatus("error");
        setStatusDetail(
          "Please allow microphone access, or type your message below.",
        );
      }
    };
    listener.onend = () => {
      if (current !== generation.current || recognition.current !== listener)
        return;
      recognition.current = null;
      clearTimeout(restartTimer.current);
      restartTimer.current = setTimeout(startListening, 350);
    };
    try {
      listener.start();
    } catch {
      if (recognition.current === listener) recognition.current = null;
      /* A previous listener may still be stopping. */
    }
  }

  function speak(text: string) {
    if (!speakerRef.current || !window.speechSynthesis) return;
    speakingRef.current = true;
    utteranceRef.current = null;
    recognition.current?.abort();
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      text.replace(/\*\*/g, "").replace(/\bAprirose\b/gi, "Apree-rose"),
    );
    utteranceRef.current = utterance;
    utterance.voice =
      window.speechSynthesis
        .getVoices()
        .find((v) => v.lang.startsWith("en-GB")) || null;
    utterance.rate = 1.03;
    utterance.onstart = () => {
      if (utteranceRef.current === utterance) setSpeaking(true);
    };
    const finish = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      speakingRef.current = false;
      setSpeaking(false);
      startListening();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  }

  function processInput(text: string, fromLive = false) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const result = extractFactsAndProcessTurn(
      trimmed,
      factsRef.current,
      meetingRef.current,
      humanRef.current,
    );
    updateFacts(result.updatedFacts);
    if (result.updatedMeeting) updateMeeting(result.updatedMeeting);
    if (result.humanHandoffTriggered) updateHuman(true);
    if (result.humanHandoffResumed) updateHuman(false);
    if (fromLive) return;
    const turn: Turn = {
      id: crypto.randomUUID(),
      role: "caller",
      text: trimmed,
      time: time(),
    };
    if (mode.current === "live" && activeRef.current && client.current) {
      setTranscript((prev) => [...prev, turn]);
      client.current.sendTextMessage(trimmed);
    } else {
      setTranscript((prev) => [
        ...prev,
        turn,
        {
          id: crypto.randomUUID(),
          role: "receptionist",
          text: result.replyText,
          time: time(),
        },
      ]);
      speak(result.replyText);
    }
  }
  processInputRef.current = processInput;

  function stopCall() {
    generation.current++;
    activeRef.current = false;
    callAbortRef.current?.abort();
    callAbortRef.current = null;
    utteranceRef.current = null;
    clearTimeout(restartTimer.current);
    client.current?.disconnect();
    client.current = null;
    recognition.current?.abort();
    recognition.current = null;
    window.speechSynthesis?.cancel();
    speakingRef.current = false;
    setSpeaking(false);
    setLevel(0);
    setStatus("disconnected");
    setStatusDetail("Call ended. Start again whenever you like.");
  }

  async function toggleCall() {
    if (activeRef.current) {
      stopCall();
      return;
    }
    const current = ++generation.current;
    callAbortRef.current?.abort();
    const controller = new AbortController();
    callAbortRef.current = controller;
    // Stop local preview speech before the live model takes over the audio.
    utteranceRef.current = null;
    recognition.current?.abort();
    recognition.current = null;
    clearTimeout(restartTimer.current);
    window.speechSynthesis?.cancel();
    speakingRef.current = false;
    setSpeaking(false);
    activeRef.current = true;
    mutedRef.current = false;
    setMuted(false);
    setStatus("connecting");
    setStatusDetail("Connecting your call…");
    const liveModulePromise = import("./lib/geminiLiveService").catch(
      () => null,
    );
    let liveAvailable = false;
    try {
      const response = await fetch("/api/config", {
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      });
      if (!response.ok) throw new Error("Voice service unavailable");
      const config = await response.json();
      if (typeof config.liveVoiceAvailable !== "boolean")
        throw new Error("Invalid voice configuration");
      liveAvailable = config.liveVoiceAvailable;
    } catch {
      if (current === generation.current) {
        activeRef.current = false;
        setStatus("error");
        setStatusDetail(
          "We couldn’t reach the voice service. Please try again.",
        );
      }
      return;
    }
    if (current !== generation.current) return;
    if (!liveAvailable) {
      mode.current = "browser";
      if (
        !(window as any).SpeechRecognition &&
        !(window as any).webkitSpeechRecognition
      ) {
        activeRef.current = false;
        setStatus("error");
        setStatusDetail(
          "Voice isn’t available in this browser. You can type your message below.",
        );
        return;
      }
      recognitionBlocked.current = false;
      setStatus("connected");
      setStatusDetail("Connected. How can we help you?");
      speak(
        "Welcome to Aprirose Trading Limited. How can I help you with your polymer or chemical requirements today?",
      );
      if (!speakerRef.current) startListening();
      return;
    }
    mode.current = "live";
    let moduleTimer: ReturnType<typeof setTimeout> | undefined;
    const liveModule = await Promise.race([
      liveModulePromise,
      new Promise<null>((resolve) => {
        moduleTimer = setTimeout(() => resolve(null), 8000);
      }),
    ]);
    clearTimeout(moduleTimer);
    if (current !== generation.current) return;
    if (!liveModule) {
      activeRef.current = false;
      setStatus("error");
      setStatusDetail(
        "We couldn’t load the voice service. Please refresh and try again.",
      );
      return;
    }
    const { GeminiLiveReceptionistClient } = liveModule;
    const live = new GeminiLiveReceptionistClient({
      onStatusChange: (next, detail) => {
        if (current !== generation.current) return;
        setStatus(next);
        if (detail) setStatusDetail(detail);
        if (next === "error" || next === "disconnected") {
          activeRef.current = false;
          setLevel(0);
        }
      },
      onUserTranscript: (text, final) => {
        if (current !== generation.current) return;
        if (final) processInputRef.current(text, true);
        setTranscript((prev) => {
          if (prev.some((turn) => turn.id === "live-caller"))
            return prev.map((turn) =>
              turn.id === "live-caller"
                ? { ...turn, text, id: final ? crypto.randomUUID() : turn.id }
                : turn,
            );
          return text
            ? [
                ...prev,
                {
                  id: final ? crypto.randomUUID() : "live-caller",
                  role: "caller",
                  text,
                  time: time(),
                },
              ]
            : prev;
        });
      },
      onAssistantTranscript: (text, final) => {
        if (current !== generation.current) return;
        setTranscript((prev) => {
          if (prev.some((turn) => turn.id === "live-receptionist"))
            return prev.map((turn) =>
              turn.id === "live-receptionist"
                ? {
                    ...turn,
                    text: turn.text + text,
                    id: final ? crypto.randomUUID() : turn.id,
                  }
                : turn,
            );
          return text
            ? [
                ...prev,
                {
                  id: final ? crypto.randomUUID() : "live-receptionist",
                  role: "receptionist",
                  text,
                  time: time(),
                },
              ]
            : prev;
        });
      },
      onFactsUpdated: (next) => {
        if (current === generation.current) updateFacts(next);
      },
      onMeetingUpdated: (next) => {
        if (current === generation.current) updateMeeting(next);
      },
      onHumanHandoff: (paused) => {
        if (current === generation.current) updateHuman(paused);
      },
      onAudioLevel: (inputLevel, outputLevel) => {
        if (current === generation.current)
          setLevel(Math.max(inputLevel, outputLevel));
      },
    });
    client.current = live;
    live.setSpeakerEnabled(speakerRef.current);
    try {
      const hasContext =
        transcript.length > 1 ||
        Object.keys(factsRef.current).length > 0 ||
        meetingRef.current.status !== "none";
      await live.connect(
        hasContext
          ? {
              buyerFacts: factsRef.current,
              meeting: meetingRef.current,
              humanPaused: humanRef.current,
              recentTurns: transcript
                .slice(-4)
                .map(({ role, text }) => ({ role, text: text.slice(0, 800) })),
            }
          : undefined,
      );
    } catch {
      /* The callback presents a friendly connection error. */
    }
  }

  function toggleMic() {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    client.current?.setMuted(mutedRef.current);
    if (mutedRef.current) recognition.current?.abort();
    else startListening();
  }
  function toggleSpeaker() {
    speakerRef.current = !speakerRef.current;
    setSpeaker(speakerRef.current);
    client.current?.setSpeakerEnabled(speakerRef.current);
    if (!speakerRef.current) {
      utteranceRef.current = null;
      window.speechSynthesis?.cancel();
      speakingRef.current = false;
      setSpeaking(false);
      startListening();
    }
  }
  function reset() {
    stopCall();
    factsRef.current = {};
    meetingRef.current = { status: "none", validationNotes: [] };
    setFacts({});
    setMeeting(meetingRef.current);
    updateHuman(false);
    setTranscript([welcome()]);
    setInput("");
    setCopied(false);
    setStatusDetail("Ready when you are");
  }
  const collected = factLabels.filter(([key]) => facts[key]);
  async function copySummary() {
    const lines = [
      "Aprirose enquiry",
      ...collected.map(([key, label]) => `${label}: ${facts[key]}`),
    ];
    if (meeting.status !== "none")
      lines.push(
        `Demo meeting: ${meeting.status === "demo_booked" ? "Booked" : meeting.status}`,
        [meeting.date, meeting.clockTime, meeting.amPm, meeting.timezone]
          .filter(Boolean)
          .join(" "),
      );
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  const connected = status === "connected";
  const busy = connected || status === "connecting";

  return (
    <div className="app-shell">
      <header className="site-header">
        <a
          className="wordmark"
          href="/"
          aria-label="Aprirose Trading Limited home"
        >
          <span className="brand-symbol">
            a<span>·</span>
          </span>
          <span>
            APRIROSE<small>TRADING LIMITED</small>
          </span>
        </a>
        <div className="header-actions">
          <span className="demo-badge">Interactive demo</span>
          <button className="text-button" onClick={reset}>
            <RotateCcw size={15} />
            <span>New conversation</span>
          </button>
        </div>
      </header>
      <main className="main-layout">
        <section
          className="conversation-column"
          aria-label="Voice receptionist"
        >
          <div className="call-card">
            <div className="eyebrow">
              <span className={connected ? "status-dot live" : "status-dot"} />{" "}
              APRIROSE VOICE RECEPTIONIST
            </div>
            <div
              className={`voice-orb ${connected ? "active" : ""}`}
              style={{ transform: `scale(${1 + level * 0.08})` }}
            >
              <Headphones size={35} strokeWidth={1.4} />
            </div>
            <h1>A conversation away.</h1>
            <p className="call-intro">
              Ask about our products, share your requirements
              <br className="desktop-break" /> or plan a meeting with our team.
            </p>
            <button
              className={`call-button ${busy ? "end-call" : ""}`}
              onClick={toggleCall}
            >
              {busy ? <PhoneOff size={18} /> : <Phone size={18} />}
              {status === "connecting"
                ? "Cancel call"
                : connected
                  ? "End call"
                  : "Start a call"}
            </button>
            <p
              className={`call-status ${status === "error" ? "error-text" : ""}`}
              role="status"
            >
              {connected && muted
                ? "Your microphone is muted"
                : connected && speaking
                  ? "Aprirose is speaking…"
                  : statusDetail}
            </p>
            <div className="audio-controls">
              <button
                className={`audio-control ${muted ? "off" : ""}`}
                onClick={toggleMic}
                disabled={!connected}
                aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                aria-pressed={muted}
              >
                {muted ? <MicOff size={16} /> : <Mic size={16} />}
                <span>{muted ? "Mic off" : "Microphone"}</span>
              </button>
              <span className="control-divider" />
              <button
                className={`audio-control ${!speaker ? "off" : ""}`}
                onClick={toggleSpeaker}
                aria-label={speaker ? "Mute speaker" : "Unmute speaker"}
                aria-pressed={!speaker}
              >
                {speaker ? <Volume2 size={16} /> : <VolumeX size={16} />}
                <span>{speaker ? "Speaker on" : "Speaker off"}</span>
              </button>
            </div>
          </div>
          <div className="transcript-card">
            <div className="section-heading">
              <h2>Conversation</h2>
              <span className="subtle-label">Speak or type below</span>
            </div>
            <div
              className="transcript-scroll"
              ref={scrollArea}
              role="log"
              aria-label="Conversation transcript"
              aria-live="polite"
              aria-relevant="additions text"
            >
              {transcript.map((turn) => (
                <div key={turn.id} className={`message ${turn.role}`}>
                  <div className="message-meta">
                    <span>{turn.role === "caller" ? "You" : "Aprirose"}</span>
                    <time>{turn.time}</time>
                  </div>
                  <p>{turn.text.replace(/\*\*/g, "")}</p>
                </div>
              ))}
            </div>
            {humanPaused && (
              <div className="handoff-note">
                Your request to speak with our team has been noted. This demo
                doesn’t place a live transfer.
              </div>
            )}
            <form
              className="message-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (status === "connecting" || !input.trim()) return;
                processInput(input);
                setInput("");
              }}
            >
              <label className="sr-only" htmlFor="message">
                Your message
              </label>
              <input
                id="message"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Type your message…"
                autoComplete="off"
              />
              <button
                type="submit"
                aria-label="Send message"
                disabled={!input.trim() || status === "connecting"}
              >
                <ArrowUp size={19} />
              </button>
            </form>
          </div>
          <div className="example-prompts">
            <span>Try asking</span>
            {examples.map(([label, prompt]) => (
              <button
                key={label}
                onClick={() => processInput(prompt)}
                disabled={status === "connecting"}
              >
                {label}
                <span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </section>
        <aside
          className="details-column"
          aria-label="Enquiry and knowledge base"
        >
          <div
            className="panel-tabs"
            role="tablist"
            aria-label="Enquiry information"
          >
            <button
              role="tab"
              id="summary-tab"
              aria-selected={panel === "summary"}
              aria-controls="summary-panel"
              className={panel === "summary" ? "selected" : ""}
              onClick={() => setPanel("summary")}
            >
              Your enquiry
            </button>
            <button
              role="tab"
              id="knowledge-tab"
              aria-selected={panel === "knowledge"}
              aria-controls="knowledge-panel"
              className={panel === "knowledge" ? "selected" : ""}
              onClick={() => setPanel("knowledge")}
            >
              <BookOpen size={15} />
              Knowledge base
            </button>
          </div>
          {panel === "knowledge" ? (
            <div
              id="knowledge-panel"
              role="tabpanel"
              aria-labelledby="knowledge-tab"
              className="knowledge-panel"
            >
              <div className="panel-intro">
                <h2>Aprirose knowledge base</h2>
                <p>Explore our products, offices and company information.</p>
              </div>
              <KnowledgeBase />
            </div>
          ) : (
            <div
              id="summary-panel"
              role="tabpanel"
              aria-labelledby="summary-tab"
              className="summary-panel"
            >
              <div className="section-heading">
                <h2>Enquiry summary</h2>
                <button
                  className="icon-button"
                  onClick={copySummary}
                  disabled={!collected.length && meeting.status === "none"}
                  aria-label={
                    copied ? "Summary copied" : "Copy enquiry summary"
                  }
                  title={copied ? "Copied" : "Copy summary"}
                >
                  {copied ? <Check size={17} /> : <Copy size={17} />}
                </button>
              </div>
              <p className="panel-description">
                The details you share appear here as you talk.
              </p>
              {collected.length ? (
                <dl className="facts-list">
                  {collected.map(([key, label]) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>{facts[key]}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <div className="summary-empty">
                  <div className="empty-illustration">
                    <span />
                    <span />
                    <span />
                  </div>
                  <h3>Let’s get to know your needs</h3>
                  <p>
                    Start a call or send a message.
                    <br />
                    We’ll keep track of the useful details.
                  </p>
                </div>
              )}
              {meeting.status !== "none" && (
                <div className="meeting-summary">
                  <div className="meeting-title">
                    <CalendarDays size={18} />
                    <h3>Demo meeting</h3>
                    <span>
                      {meeting.status === "demo_booked"
                        ? "Booked"
                        : meeting.status === "cancelled"
                          ? "Cancelled"
                          : "In progress"}
                    </span>
                  </div>
                  <p>
                    {[
                      meeting.date,
                      meeting.clockTime,
                      meeting.amPm === "AM" || meeting.amPm === "PM"
                        ? meeting.amPm
                        : "",
                      meeting.timezone,
                    ]
                      .filter(Boolean)
                      .join(" · ") ||
                      "Share your preferred date, time and location."}
                  </p>
                  {meeting.locationLabel && <p>{meeting.locationLabel}</p>}
                </div>
              )}
              <div className="summary-footer">
                <span className="status-dot" /> A fresh conversation starts with
                a clean summary.
              </div>
            </div>
          )}
          <p className="demo-note">
            This is a demo experience. Quotations and meetings require
            confirmation from the Aprirose team.
          </p>
        </aside>
      </main>
      <footer className="site-footer">
        <span>Aprirose Trading Limited</span>
        <span>Polymers. Chemicals. Connections.</span>
      </footer>
    </div>
  );
}
