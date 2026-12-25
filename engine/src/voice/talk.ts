import { randomUUID } from "node:crypto";
import { BedrockRuntimeClient, InvokeModelWithBidirectionalStreamCommand, type InvokeModelWithBidirectionalStreamInput } from "@aws-sdk/client-bedrock-runtime";
import { NodeHttp2Handler } from "@smithy/node-http-handler";

export const MODEL = "amazon.nova-2-5-sonic", IN_HZ = 16000, OUT_HZ = 24000;
export interface ToolSpec { name: string; description: string; inputSchema: object }
export interface Usage { speechIn: number; textIn: number; speechOut: number; textOut: number }
export interface TalkHandlers {
  audio(base64: string): void;
  caption(who: "caller" | "helper", text: string): void;
  /** The caller started talking over the helper, so anything still playing must stop. */
  interrupted(): void;
  tool(name: string, args: Record<string, unknown>): Promise<object>;
  ended(error?: string): void;
}

/** The nearest region that runs this voice model is Tokyo. */
export const voiceClient = (region = process.env.VOICE_REGION ?? "ap-northeast-1") =>
  new BedrockRuntimeClient({ region, requestHandler: new NodeHttp2Handler({ requestTimeout: 420_000, sessionTimeout: 420_000, disableConcurrentStreams: true }) });

/** One spoken conversation with the model. Nothing said here is stored. */
export class Talk {
  usage: Usage = { speechIn: 0, textIn: 0, speechOut: 0, textOut: 0 };
  private queue: object[] = [];
  private wake: (() => void) | null = null;
  private open = true;
  private closing = false;
  private readonly prompt = randomUUID();
  private readonly mic = randomUUID();
  private roles = new Map<string, { role: string; stage: string }>();
  private calls = new Map<string, { id: string; name: string; args: string }>();

  constructor(private client: BedrockRuntimeClient, private on: TalkHandlers, private cfg: { system: string; tools: ToolSpec[]; voice: string }) {}

  async start(greeting: string) {
    const promptName = this.prompt;
    this.push({ sessionStart: { inferenceConfiguration: { maxTokens: 1024, topP: 0.9, temperature: 0.3 }, turnDetectionConfiguration: { endpointingSensitivity: "MEDIUM" } } });
    this.push({ promptStart: {
      promptName, textOutputConfiguration: { mediaType: "text/plain" },
      audioOutputConfiguration: { mediaType: "audio/lpcm", sampleRateHertz: OUT_HZ, sampleSizeBits: 16, channelCount: 1, voiceId: this.cfg.voice, encoding: "base64", audioType: "SPEECH" },
      toolUseOutputConfiguration: { mediaType: "application/json" },
      toolConfiguration: { tools: this.cfg.tools.map((t) => ({ toolSpec: { name: t.name, description: t.description, inputSchema: { json: JSON.stringify(t.inputSchema) } } })) },
    } });
    this.text("SYSTEM", this.cfg.system, false);
    this.push({ contentStart: { promptName, contentName: this.mic, type: "AUDIO", interactive: true, role: "USER", audioInputConfiguration: { mediaType: "audio/lpcm", sampleRateHertz: IN_HZ, sampleSizeBits: 16, channelCount: 1, audioType: "SPEECH", encoding: "base64" } } });
    this.say(greeting);
    try {
      const res = await this.client.send(new InvokeModelWithBidirectionalStreamCommand({ modelId: MODEL, body: this.feed() }));
      for await (const part of res.body ?? []) {
        if (part.chunk?.bytes) this.read(JSON.parse(Buffer.from(part.chunk.bytes).toString()).event ?? {});
        else throw Object.values(part)[0];
      }
      this.finish();
    } catch (err) { this.finish(err instanceof Error ? `${err.name}: ${err.message}` : "voice stream failed"); }
  }
  /** Typed words the model treats as part of the conversation. */
  say(content: string) { this.text("USER", content, true); }
  hear(base64: string) { if (this.open && !this.closing) this.push({ audioInput: { promptName: this.prompt, contentName: this.mic, content: base64 } }); }
  stop() {
    if (this.closing) return;
    this.closing = true;
    this.push({ contentEnd: { promptName: this.prompt, contentName: this.mic } });
    this.push({ promptEnd: { promptName: this.prompt } });
    this.push({ sessionEnd: {} });
    this.open = false; this.wake?.();
    setTimeout(() => this.finish(), 3000).unref();
  }

  private done = false;
  private finish(error?: string) { if (this.done) return; this.done = true; this.open = false; this.closing = true; this.wake?.(); this.on.ended(error); }
  private push(event: object) { if (this.queue.length < 2000) this.queue.push(event); this.wake?.(); }
  private text(role: "SYSTEM" | "USER", content: string, interactive: boolean) {
    const promptName = this.prompt, contentName = randomUUID();
    this.push({ contentStart: { promptName, contentName, type: "TEXT", interactive, role, textInputConfiguration: { mediaType: "text/plain" } } });
    this.push({ textInput: { promptName, contentName, content } });
    this.push({ contentEnd: { promptName, contentName } });
  }
  private async *feed(): AsyncGenerator<InvokeModelWithBidirectionalStreamInput> {
    for (;;) {
      while (this.queue.length) yield { chunk: { bytes: Buffer.from(JSON.stringify({ event: this.queue.shift() })) } };
      if (!this.open) return;
      await new Promise<void>((r) => { this.wake = r; });
      this.wake = null;
    }
  }
  /* eslint-disable @typescript-eslint/no-explicit-any */
  private read(e: any) {
    if (e.contentStart) {
      let stage = ""; try { stage = JSON.parse(e.contentStart.additionalModelFields ?? "{}").generationStage ?? ""; } catch { /* not sent for every kind */ }
      this.roles.set(e.contentStart.contentId, { role: e.contentStart.role, stage });
    } else if (e.audioOutput) this.on.audio(e.audioOutput.content);
    else if (e.textOutput) {
      const c = this.roles.get(e.textOutput.contentId), text: string = e.textOutput.content ?? "";
      if (/^\s*\{\s*"interrupted"\s*:\s*true\s*\}\s*$/.test(text)) return this.on.interrupted();
      if (c?.role === "USER") this.on.caption("caller", text);
      else if (c?.role === "ASSISTANT" && c.stage !== "FINAL") this.on.caption("helper", text);
    } else if (e.toolUse) this.calls.set(e.toolUse.contentId, { id: e.toolUse.toolUseId, name: e.toolUse.toolName, args: e.toolUse.content });
    else if (e.contentEnd) {
      const call = this.calls.get(e.contentEnd.contentId);
      this.roles.delete(e.contentEnd.contentId);
      if (call) { this.calls.delete(e.contentEnd.contentId); void this.answer(call); }
      else if (e.contentEnd.stopReason === "INTERRUPTED") this.on.interrupted();
    } else if (e.usageEvent) {
      const t = e.usageEvent.details?.total;
      if (t) this.usage = { speechIn: t.input?.speechTokens ?? 0, textIn: t.input?.textTokens ?? 0, speechOut: t.output?.speechTokens ?? 0, textOut: t.output?.textTokens ?? 0 };
    }
  }
  private async answer(call: { id: string; name: string; args: string }) {
    let out: object;
    try { out = await this.on.tool(call.name, JSON.parse(call.args || "{}")); }
    catch (err) { console.error("tool failed", call.name, err instanceof Error ? err.name : "unknown"); out = { error: "This did not work. Apologise briefly and suggest trying again, or calling 108 in an emergency." }; }
    const promptName = this.prompt, contentName = randomUUID();
    this.push({ contentStart: { promptName, contentName, interactive: false, type: "TOOL", role: "TOOL", toolResultInputConfiguration: { toolUseId: call.id, type: "TEXT", textInputConfiguration: { mediaType: "text/plain" } } } });
    this.push({ toolResult: { promptName, contentName, content: JSON.stringify(out) } });
    this.push({ contentEnd: { promptName, contentName } });
  }
}
/** Tokyo list prices in US dollars per 1,000 tokens, December 2026. */
export const costOf = (u: Usage) => (u.speechIn * 0.0037411 + u.speechOut * 0.0149643 + u.textIn * 0.000396 + u.textOut * 0.003311) / 1000;
