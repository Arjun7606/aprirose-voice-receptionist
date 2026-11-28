import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import {
  GeminiLiveReceptionistClient,
  type LiveSessionCallbacks,
} from "../src/lib/geminiLiveService";

function fixture() {
  const users: [string, boolean][] = [];
  const assistants: [string, boolean][] = [];
  const facts: unknown[] = [];
  const meetings: unknown[] = [];
  const statuses: string[] = [];
  const sent: { kind: string; body: any }[] = [];
  const callbacks: LiveSessionCallbacks = {
    onStatusChange: (status) => statuses.push(status),
    onUserTranscript: (text, final) => users.push([text, final]),
    onAssistantTranscript: (text, final) => assistants.push([text, final]),
    onFactsUpdated: (update) => facts.push(update),
    onMeetingUpdated: (update) => meetings.push(update),
    onHumanHandoff: () => {},
    onAudioLevel: () => {},
  };
  const session = {
    sendClientContent: (body: unknown) => sent.push({ kind: "text", body }),
    sendRealtimeInput: (body: unknown) => sent.push({ kind: "realtime", body }),
    sendToolResponse: (body: unknown) => sent.push({ kind: "tool", body }),
    close: () => sent.push({ kind: "close", body: null }),
  };
  const client = new GeminiLiveReceptionistClient(callbacks);
  // Protocol fixture: a provider session that has completed setup.
  Object.assign(client, { session, ready: true });
  const receive = (message: unknown) =>
    Reflect.get(client, "handleServerMessage").call(client, message);
  return {
    client,
    session,
    receive,
    users,
    assistants,
    facts,
    meetings,
    statuses,
    sent,
  };
}

test("typed messages commit a complete turn and immediately stop stale playback", () => {
  const f = fixture();
  let stopped = false;
  Object.assign(f.client, {
    activeSources: [
      {
        stop: () => {
          stopped = true;
        },
      },
    ],
  });
  f.client.sendTextMessage("Where is your head office?");
  assert.equal(stopped, true);
  assert.deepEqual(f.sent, [
    {
      kind: "text",
      body: {
        turns: [
          { role: "user", parts: [{ text: "Where is your head office?" }] },
        ],
        turnComplete: true,
      },
    },
  ]);
  assert.deepEqual(f.assistants, [["", true]]);
});
test("finished input updates qualification without waiting for the assistant to finish speaking", () => {
  const f = fixture();
  f.receive({
    serverContent: { inputTranscription: { text: "100 MT ", finished: false } },
  });
  f.receive({
    serverContent: {
      inputTranscription: { text: "of PP raffia", finished: true },
    },
  });
  assert.deepEqual(f.users.at(-1), ["100 MT of PP Raffia", true]);
  f.receive({ serverContent: { turnComplete: true } });
  assert.equal(f.users.filter(([, final]) => final).length, 1);
});
test("barge-in discards old audio and keeps the new caller utterance intact", () => {
  const f = fixture();
  let played = 0;
  Object.assign(f.client, { enqueueAudioChunk: () => played++ });
  f.receive({
    serverContent: {
      interrupted: true,
      inputTranscription: { text: "I need " },
      modelTurn: { parts: [{ inlineData: { data: "AAAA" } }] },
    },
  });
  f.receive({ serverContent: { turnComplete: true } });
  assert.equal(played, 0);
  assert.equal(f.users.filter(([, final]) => final).length, 0);
  f.receive({
    serverContent: {
      inputTranscription: { text: "PP raffia", finished: true },
    },
  });
  assert.deepEqual(f.users.at(-1), ["I need PP Raffia", true]);
});
test("assistant transcript fragments accumulate and normalize as one turn", () => {
  const f = fixture();
  f.receive({ serverContent: { outputTranscription: { text: "Ap-ree" } } });
  f.receive({
    serverContent: { outputTranscription: { text: "-rose supplies p p rafia", finished: true } },
  });
  f.receive({ serverContent: { turnComplete: true } });
  assert.deepEqual(f.assistants.at(-1), ["Aprirose supplies PP Raffia", true]);
  assert.equal(f.assistants.filter(([, final]) => final).length, 1);
});

test("enquiry capture responds silently rather than starting an extra spoken turn", () => {
  const f = fixture();
  f.receive({
    serverContent: { outputTranscription: { text: "I can help with that." } },
  });
  f.receive({
    toolCall: {
      functionCalls: [
        {
          id: "facts-1",
          name: "update_buyer_qualification",
          args: { quantity: "100 MT", monthlyVolume: "250 MT/month" },
        },
      ],
    },
  });
  assert.deepEqual(f.facts, [
    { quantity: "100 MT", monthlyVolume: "250 MT/month" },
  ]);
  assert.equal(f.sent[0].body.functionResponses[0].scheduling, "SILENT");
});
test("partial meeting updates preserve details collected in previous turns", () => {
  const f = fixture();
  f.receive({
    toolCall: {
      functionCalls: [
        {
          id: "meeting-1",
          name: "update_simulated_meeting",
          args: { status: "collecting", date: "2030-01-08" },
        },
      ],
    },
  });
  f.receive({
    toolCall: {
      functionCalls: [
        {
          id: "meeting-2",
          name: "update_simulated_meeting",
          args: { status: "collecting", clockTime: "10:30" },
        },
      ],
    },
  });
  assert.deepEqual(f.meetings, [
    { status: "collecting", date: "2030-01-08" },
    { status: "collecting", clockTime: "10:30" },
  ]);
});
test("muting ends the current audio input and disables microphone tracks", () => {
  const f = fixture();
  const track = { enabled: true };
  Object.assign(f.client, { mediaStream: { getAudioTracks: () => [track] } });
  f.client.setMuted(true);
  assert.equal(track.enabled, false);
  assert.deepEqual(f.sent, [
    { kind: "realtime", body: { audioStreamEnd: true } },
  ]);
  f.client.setMuted(false);
  assert.equal(track.enabled, true);
});
test("a failed send closes the session and reports a recoverable connection error", () => {
  const f = fixture();
  f.session.sendClientContent = () => {
    throw new Error("Socket closed");
  };
  f.client.sendTextMessage("Hello");
  assert.deepEqual(f.statuses, ["error"]);
  assert.equal(f.sent[0].kind, "close");
});
test("the audio worklet emits contiguous 20 ms little-endian PCM packets", async () => {
  const packets: { pcm: ArrayBuffer; level: number }[] = [];
  let Processor: any;
  vm.runInNewContext(
    await readFile(
      new URL("../public/audio/pcm-capture.worklet.js", import.meta.url),
      "utf8",
    ),
    {
      sampleRate: 16000,
      AudioWorkletProcessor: class {
        port = { postMessage: (packet: any) => packets.push(packet) };
      },
      registerProcessor: (_: string, constructor: any) => {
        Processor = constructor;
      },
    },
  );
  const processor = new Processor();
  for (let i = 0; i < 10; i++)
    processor.process([
      [Float32Array.from({ length: 128 }, (_, j) => (j % 2 ? -2 : 2))],
    ]);
  assert.equal(packets.length, 4);
  for (const packet of packets) {
    assert.equal(packet.pcm.byteLength, 640);
    const view = new DataView(packet.pcm);
    assert.equal(view.getInt16(0, true), 32767);
    assert.equal(view.getInt16(2, true), -32768);
    assert.equal(packet.level, 1);
  }
  assert.equal(processor.process([]), true);
});

test("a tool-only enquiry turn requests a spoken continuation instead of leaving the caller in silence", () => {
  const f = fixture();
  f.receive({
    serverContent: { turnComplete: true },
    toolCall: {
      functionCalls: [
        {
          id: "facts-only",
          name: "update_buyer_qualification",
          args: { quantity: "100 MT" },
        },
      ],
    },
  });
  assert.equal(f.sent[0].body.functionResponses[0].scheduling, "WHEN_IDLE");
});

test("a restarted call restores enquiry and handoff context without triggering an extra reply", () => {
  const f = fixture();
  const saved = {
    buyerFacts: { company: "Example Plastics", quantity: "100 MT" },
    meeting: { status: "collecting", date: "2030-01-08", validationNotes: [] },
    humanPaused: true,
    recentTurns: [{ role: "caller", text: "Please keep my enquiry details." }],
  };
  Reflect.get(f.client, "restoreConversation").call(f.client, saved);
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].body.turnComplete, false);
  const seed = f.sent[0].body.turns[0].parts[0].text;
  assert.deepEqual(JSON.parse(seed.slice(seed.indexOf("\n") + 1)), saved);
});
