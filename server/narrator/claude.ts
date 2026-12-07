// Live narrator backed by Claude. Every call has a deadline and falls back to the offline
// narrator, so a slow or missing connection never stops the evening.
// Speed strategy: think ahead. Station scripts are drafted in the background during quiet
// moments (prefetch), live calls (replies to what someone said) use low effort.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { FALLBACK, SCHEMAS, type StationId, type StationScript } from "../content/scripts.ts";
import type { Keepsake, Narrator, SpeechRequest, SpeechResult, StoryContext, WishResult } from "../engine/types.ts";
import { pick, type Rng } from "../engine/util.ts";
import { loadDrafts, normalize, OfflineNarrator } from "./offline.ts";
import { keepsakePrompt, speechPrompt, stationPrompt, SYSTEM, wishPrompt } from "./prompts.ts";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface CallStat {
  kind: string;
  ms: number;
  ok: boolean;
  error?: string;
}

export interface ClaudeOptions {
  rng: Rng;
  model?: string;
  /** Effort for calls the players are waiting on. */
  liveEffort?: Effort;
  /** Effort for background drafting. */
  draftEffort?: Effort;
  client?: Anthropic;
  /** Deadlines in ms (tests shorten them). */
  deadlines?: Partial<typeof DEADLINES>;
}

/** How long each kind of call may take before the prepared texts step in. */
export const DEADLINES = {
  /** Background drafting of the next station. */
  prefetch: 150000,
  /** How long a station start waits for its background draft. */
  prefetchWait: 25000,
  /** A station drafted live because nothing was prefetched. */
  station: 30000,
  speech: 15000,
  wish: 15000,
  keepsake: 240000,
};

const SpeechSchema = z.object({ misheard: z.string(), reply_kept: z.string(), mood_kept: z.string(), reply_repaired: z.string(), mood_repaired: z.string() });
const WishSchema = z.object({ reply: z.string(), mood: z.string(), blessing: z.string() });
/** How each spoken line of a station should sound; see MOOD_RULE in prompts.ts. */
const Moods = z.array(z.object({ field: z.string(), mood: z.string() }));
const mood = (s?: string) => String(s ?? "").trim().replace(/[.!]+$/, "").slice(0, 120) || undefined;
const KeepsakeSchema = z.object({ title: z.string(), story: z.string() });

/** The family asked for one carol never to appear; Claude's free text is checked for it. */
export const banned = (s: string) => s.replace(/stille\s+nacht/gi, "O du fröhliche");
const unquote = (s: string) => banned(s.trim().replace(/^[„"“»]+|[“"”«]+$/g, "").trim());

export class ClaudeNarrator implements Narrator {
  readonly name = "claude";
  readonly calls: CallStat[] = [];
  private client: Anthropic;
  private offline: OfflineNarrator;
  private drafts = loadDrafts();
  private prefetched = new Map<StationId, Promise<StationScript | null>>();
  private model: string;
  private liveEffort: Effort;
  private draftEffort: Effort;
  private deadlines: typeof DEADLINES;

  constructor(private o: ClaudeOptions) {
    this.client = o.client ?? new Anthropic();
    this.offline = new OfflineNarrator(o.rng);
    this.model = o.model ?? process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
    this.liveEffort = o.liveEffort ?? (process.env.CLAUDE_LIVE_EFFORT as Effort) ?? "low";
    this.draftEffort = o.draftEffort ?? (process.env.CLAUDE_DRAFT_EFFORT as Effort) ?? "medium";
    this.deadlines = { ...DEADLINES, ...o.deadlines };
  }

  /** One structured call with deadline. Returns null on any failure. */
  private async ask<T>(kind: string, schema: z.ZodType<T>, prompt: string, effort: Effort, deadlineMs: number, maxTokens = 6000): Promise<T | null> {
    const started = Date.now();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), deadlineMs);
    try {
      const res = await this.client.beta.messages.parse(
        {
          model: this.model,
          max_tokens: maxTokens,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: prompt }],
          output_config: { effort, format: betaZodOutputFormat(schema) },
        },
        { signal: abort.signal, maxRetries: 1 },
      );
      if (res.stop_reason === "refusal" || !res.parsed_output) throw new Error(`stop_reason ${res.stop_reason}`);
      this.calls.push({ kind, ms: Date.now() - started, ok: true });
      return res.parsed_output as T;
    } catch (e) {
      const error = e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e instanceof Error ? e.message : String(e);
      this.calls.push({ kind, ms: Date.now() - started, ok: false, error });
      console.warn(`[claude] ${kind} failed after ${Date.now() - started} ms: ${error}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private draftFor(id: StationId): StationScript {
    const pool = [...(this.drafts[id] ?? []), ...FALLBACK[id]] as StationScript[];
    return pick(this.o.rng, pool);
  }

  private generate(id: StationId, ctx: StoryContext, effort: Effort, deadlineMs: number): Promise<StationScript | null> {
    const schema = (SCHEMAS[id] as z.ZodObject<z.ZodRawShape>).extend({ moods: Moods }) as unknown as z.ZodType<StationScript>;
    return this.ask(`station:${id}`, schema, stationPrompt(id, ctx, this.draftFor(id)), effort, deadlineMs, 12000)
      .then((s) => (s ? normalize(id, JSON.parse(banned(JSON.stringify(s)))) : null));
  }

  prefetch(id: StationId, ctx: StoryContext): Promise<StationScript | null> {
    if (!this.prefetched.has(id)) this.prefetched.set(id, this.generate(id, ctx, this.draftEffort, this.deadlines.prefetch));
    return this.prefetched.get(id)!;
  }

  async station<K extends StationId>(id: K, ctx: StoryContext): Promise<StationScript<K>> {
    const ahead = this.prefetched.get(id);
    this.prefetched.delete(id);
    // A background draft gets a little more patience; a live one must be quick.
    const script = ahead
      ? await Promise.race([ahead, new Promise<null>((r) => setTimeout(() => r(null), this.deadlines.prefetchWait))])
      : await this.generate(id, ctx, this.liveEffort, this.deadlines.station);
    return (script as StationScript<K> | null) ?? this.offline.station(id, ctx);
  }

  async speech(req: SpeechRequest, ctx: StoryContext): Promise<SpeechResult> {
    const speaker = ctx.players.find((p) => p.id === req.speakerId)?.name ?? "jemand";
    const r = await this.ask("speech", SpeechSchema, speechPrompt({ ctx, speaker, character: req.character, situation: req.situation, said: req.said, mishear: req.mishear }), this.liveEffort, this.deadlines.speech, 4000);
    if (!r) return this.offline.speech(req, ctx);
    const heard = req.mishear ? unquote(r.misheard) : req.said;
    if (req.mishear && heard.toLowerCase() === req.said.trim().toLowerCase()) {
      // Claude did not change anything: fall back to a guaranteed mishear but keep its replies.
      const off = await this.offline.speech(req, ctx);
      return { heard: off.heard, replyKept: off.replyKept, replyRepaired: unquote(r.reply_repaired), moodRepaired: mood(r.mood_repaired) };
    }
    return { heard, replyKept: unquote(r.reply_kept), replyRepaired: unquote(r.reply_repaired), moodKept: mood(r.mood_kept), moodRepaired: mood(r.mood_repaired) };
  }

  async wish(playerId: string, said: string, ctx: StoryContext): Promise<WishResult> {
    const name = ctx.players.find((p) => p.id === playerId)?.name ?? "du";
    const r = await this.ask("wish", WishSchema, wishPrompt(ctx, name, said), this.liveEffort, this.deadlines.wish, 4000);
    return r ? { reply: unquote(r.reply), blessing: banned(r.blessing.trim()), mood: mood(r.mood) } : this.offline.wish(playerId, said, ctx);
  }

  async keepsake(ctx: StoryContext, blessings: Record<string, string>): Promise<Keepsake> {
    const r = await this.ask("keepsake", KeepsakeSchema, keepsakePrompt(ctx, blessings), this.draftEffort, this.deadlines.keepsake, 16000);
    return r ? { title: banned(r.title.trim()), story: banned(r.story.trim()) } : this.offline.keepsake(ctx, blessings);
  }
}
