import { config } from "../config";
import {
  madeReports, NOT_REGENERATED_ANSWER, REPORT_TOOL_NAME, reportClaim,
} from "../report/delivery";
import { NO_DEVICE_MATCH } from "../tools/querySensorData";
import type { ChatMessage } from "../types/chat.types";
import type {
  ToolCall, ToolContext, ToolDefinition, ToolHandler, ToolInvocation,
} from "../types/tool.types";
import { USER_NOTES_FIELD } from "../types/tool.types";
import { stripCommentaryMarkers } from "../utils/answerFormat";
import { createLogger } from "../utils/logger";
import type { LlmService, LlmUsage } from "./LlmService";

const log = createLogger("Orchestrator");

/**
 * The tool-round loop (`MIGRATION_SPEC.md` §3), deferred from Phase N1 and restored in N3.
 *
 * Per request: up to `MAX_TOOL_ROUNDS` tool-enabled rounds, then **one final round with tools
 * omitted** to force a text answer. A round that comes back without tool calls ends the loop
 * immediately and its content is the answer.
 *
 * **The cap is 16, not the legacy 5.** The heaviest eval fixture asks for all six parameters and
 * then a follow-up over them, which cannot fit in five rounds. Raising it is N5's "raise the
 * tool-round cap" item landing early; `timeline.md` records it there.
 *
 * A high cap changes the shape of the *failure*, not the success: a model stuck in a loop now has
 * 16 paid LLM calls to burn instead of 5. Two things bound that. Identical repeated calls are
 * served from the round's own cache instead of re-running (`deduped`), which is the common stuck
 * pattern — the model re-asking the question it just asked. And every round's usage is summed
 * into the reported total, so an expensive conversation is visible in the response rather than
 * only on the invoice.
 *
 * **A report the answer claims but did not make is retried, not trusted** (`SPECS.md` §10.7). On
 * a second edit in one chat the model sometimes said a new PDF was ready without calling
 * `generate_report`, and no prompt wording stopped it. A tool-free answer that points at the
 * download button or says notes were left out, when no report was made in this answer, is
 * discarded and its round rerun once with `generate_report` forced; if the answer that follows
 * still claims a report it did not make, it is replaced with `NOT_REGENERATED_ANSWER`.
 */

/**
 * Per-request inputs to one `run()`. Everything here is scoped to a single call and lives on
 * that call's stack — never on the orchestrator, which is constructed once per process and
 * shared by every concurrent request.
 */
export interface RunOptions {
  /**
   * The pod the caller already chose, used as the **default** `device` argument for any tool
   * that declares one and was called without it.
   *
   * **The model's choice wins.** This only fills the gap where the tool would otherwise have to
   * come back and ask which pod was meant (`SENSOR_DEVICE_LABEL` is deliberately unset, so with
   * several pods visible that question is the tool's normal answer). If the model names a device
   * in its arguments — because the user asked about a different pod in the question itself —
   * that name is used and this one is ignored.
   */
  device?: string;

  /**
   * The caller's bearer token, forwarded to every tool call this run makes.
   *
   * Without it the sensor and report tools refuse with a coded `caller_token_required` 401, which
   * propagates out of `run()` and ends the request. That is the intended outcome: the device API
   * is organization-scoped, so there is no fleet a question from an unidentified caller could
   * correctly be answered from. It used to authenticate with the deployment's `DEVICE_API_TOKEN`
   * instead — answering one user's question out of another organization's fleet.
   */
  token?: string;

  /**
   * Aborts the run between rounds.
   *
   * The loop can make up to `MAX_TOOL_ROUNDS + 1` paid LLM calls, so a caller that has gone
   * away — a closed tab, a cancelled stream — should not keep paying for rounds whose result
   * nothing will read. Checked at the top of each round rather than mid-call, so a round in
   * flight completes and the transcript stays coherent.
   */
  signal?: AbortSignal;

  /**
   * An earlier reply in this chat carried a delivery line. A sentence pointing back at that
   * copy ("your current copy already leaves out ...") is then true, not a claim to retry.
   */
  earlierReport?: boolean;
}

export interface OrchestratorResult {
  content: string;
  model: string;
  /** Summed across every round — this is what a request actually cost, not just its last call. */
  usage: LlmUsage;
  /** Every invocation in order, including cached repeats with their own evidence handles. */
  invocations: ToolInvocation[];
  /** LLM calls made, including the forced final round. */
  rounds: number;
  /** True when the loop hit the cap without the model producing a tool-free answer. */
  capped: boolean;
  /** True when an answer claimed a report it had not made and its round was rerun forced. */
  reportRetried: boolean;
}

/** Returned when the cap is hit and the model never produced any prose at all (§3 rule 5). */
export const ROUND_CAP_PLACEHOLDER = "I could not finish working through that question — I kept "
  + "needing more sensor lookups and ran out of steps. Please ask about one metric or one time "
  + "range at a time.";

const sumUsage = (total: LlmUsage, round?: LlmUsage): LlmUsage => {
  if (!round) {
    return total;
  }
  const add = (a?: number, b?: number): number | undefined => (
    // `undefined` means "not reported", which is not zero — adding it in as 0 would silently
    // turn a provider that omits cached-token counts into one reporting a 0% cache rate, and
    // that number decides ◆G7 (see LlmUsage.cachedPromptTokens).
    a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0)
  );
  return {
    promptTokens: add(total.promptTokens, round.promptTokens),
    completionTokens: add(total.completionTokens, round.completionTokens),
    totalTokens: add(total.totalTokens, round.totalTokens),
    cachedPromptTokens: add(total.cachedPromptTokens, round.cachedPromptTokens),
  };
};

/** Stable key for the dedupe cache: same tool, same arguments, regardless of key order. */
const callKey = (name: string, args: Record<string, unknown>): string => {
  const ordered = Object.keys(args).sort().map((key) => [key, args[key]]);
  return `${name}(${JSON.stringify(ordered)})`;
};

/**
 * One answer's record of a pod the user named that no device tool could find.
 *
 * Told "No device matches Demo Public Dock Buoy. Available devices: Harbor Pier Buoy.", the model
 * ran the report on Harbor Pier Buoy instead and the user got a report on a pod they had not
 * asked about (Mirror G13, 2026-11-21, after a prompt rule against it). Once a name has failed to
 * match, a device call for any other pod the question does not name is refused, so the answer can
 * only say the pod is not on the account and ask.
 */
interface PodGuard {
  /** The user's question, to tell a pod they named from one the model substituted. */
  question: string;
  /** The first `device` argument that matched no visible pod in this answer. */
  unmatched?: string;
}

/** The text of the last user message: the question this answer is for. */
const lastQuestion = (messages: ChatMessage[]): string => {
  const last = [...messages].reverse().find((message) => message.role === "user");
  return typeof last?.content === "string" ? last.content : "";
};

/** True for a device tool's "no visible pod has that name" result. */
const isNoDeviceMatch = (result: unknown): boolean => (
  result !== null && typeof result === "object" && "error" in result
  && typeof (result as { error: unknown }).error === "string"
  && (result as { error: string }).error.startsWith(NO_DEVICE_MATCH)
);

export class ChatOrchestrator {
  private readonly llm: LlmService;

  private readonly handlers: Map<string, ToolHandler>;

  private readonly definitions: ToolDefinition[];

  private readonly maxToolRounds: number;

  constructor(
    llm: LlmService,
    tools: ToolHandler[] = [],
    maxToolRounds: number = config.tools.maxToolRounds,
  ) {
    this.llm = llm;
    this.handlers = new Map(tools.map((tool) => [tool.definition.function.name, tool]));
    this.definitions = tools.map((tool) => tool.definition);
    this.maxToolRounds = maxToolRounds;
  }

  /** True when this orchestrator has anything to offer the model. */
  get hasTools(): boolean {
    return this.definitions.length > 0;
  }

  /** True when `generate_report` is registered, so an answer may make a PDF. */
  get offersReports(): boolean {
    return this.handlers.has(REPORT_TOOL_NAME);
  }

  /**
   * The registry name for a pod id or name, or undefined when no tool can say or the lookup
   * fails: the name only improves the prompt, so a failed lookup must not fail the request.
   */
  async deviceName(device: string, context?: ToolContext): Promise<string | undefined> {
    const named = [...this.handlers.values()].find((handler) => handler.deviceName);
    try {
      return await named?.deviceName?.(device, context);
    } catch (error) {
      log.warn(`Could not resolve the selected pod's name: ${(error as Error).message}`);
      return undefined;
    }
  }

  async run(messages: ChatMessage[], options: RunOptions = {}): Promise<OrchestratorResult> {
    // Copied, not mutated in place: the caller's message list is built per request and reused
    // by the streaming path, and a loop that appends to it would leak tool turns across calls.
    const conversation: ChatMessage[] = [...messages];
    const invocations: ToolInvocation[] = [];
    const resultCache = new Map<string, unknown>();
    const podGuard: PodGuard = { question: lastQuestion(messages) };

    let usage: LlmUsage = {};
    let model = "";
    let lastContent = "";
    let rounds = 0;
    let reportRetried = false;
    let forceReport = false;

    // Rounds 1..N offer tools; round N+1 omits them so the model must answer in text.
    const totalRounds = this.maxToolRounds + 1;

    for (let round = 1; round <= totalRounds; round += 1) {
      // Checked before the round is paid for, not after. A caller that has gone away should
      // stop costing money at the next boundary rather than at the round cap.
      if (options.signal?.aborted) {
        break;
      }

      const offerTools = this.hasTools && round <= this.maxToolRounds;

      // Sequential by nature — each round's input is the previous round's output.
      // eslint-disable-next-line no-await-in-loop
      const answer = await this.llm.complete(
        conversation,
        offerTools ? this.definitions : undefined,
        offerTools && forceReport ? REPORT_TOOL_NAME : undefined,
      );
      forceReport = false;

      // The one place gpt-oss's leaked `【commentary…】` markers are stripped (WS-5).
      // Every way out of this loop reads `content`, so both the JSON and SSE paths and the
      // round-cap fallback get the cleaned text from a single call. The raw `answer.content`
      // is kept for the assistant turn replayed to the provider below — that has to go back
      // verbatim, and rewriting it would perturb the cacheable prefix the bake-off measures.
      const content = stripCommentaryMarkers(answer.content);

      rounds = round;
      usage = sumUsage(usage, answer.usage);
      model = answer.model;
      const previousContent = lastContent;
      // A round that was nothing but markers is not prose, so it must not become the fallback
      // answer below — the placeholder is honest where a stripped-empty string is not.
      if (content.trim() !== "") {
        lastContent = content;
      }

      // `?? []` rather than trusting the type: `LlmService` always sets this, but a test double
      // or a future caller that does not would otherwise throw a TypeError here and turn every
      // chat request into a 500. Treating "absent" as "no tools requested" is the safe reading.
      const toolCalls = answer.toolCalls ?? [];

      if (toolCalls.length === 0) {
        // The forced round must still offer tools, so a claim on the last tool round or later
        // goes straight to the correction below. The claiming answer is dropped, not replayed:
        // keeping it in the conversation would show the model the claim it is meant to replace.
        const canRetry = !reportRetried && round < this.maxToolRounds;
        const claim = canRetry ? this.unmadeReportClaim(content, invocations, options) : undefined;
        if (claim !== undefined) {
          // The claiming sentence is logged because the answer itself is dropped: without it a
          // false trigger cannot be told from a real one afterwards.
          log.warn(`Answer claims a report it did not make ("${claim.slice(0, 200)}"); rerunning the round with generate_report forced.`);
          reportRetried = true;
          forceReport = true;
          lastContent = previousContent;
          // eslint-disable-next-line no-continue
          continue;
        }
        // An answer that was entirely markers leaves here as `""` rather than as the marker's
        // contents dressed up as prose. Empty is reportable; invented is not.
        return {
          content: this.withoutUnmadeReportClaim(content, invocations, options),
          model,
          usage,
          invocations,
          rounds,
          capped: this.hasTools && round > this.maxToolRounds,
          reportRetried,
        };
      }

      if (!offerTools) {
        // The final round was not offered tools and asked for them anyway. Running them would
        // hit the device API for results that can never be sent anywhere — this round's output
        // is the last thing the loop will produce. Stop here and fall through to the fallback.
        log.warn("Model requested tools on the forced text-only round; ignoring the calls.");
        break;
      }

      // The assistant turn is replayed verbatim, tool_calls included. Providers reject a
      // `tool` message whose `tool_call_id` has no matching call in the history.
      conversation.push({
        role: "assistant",
        content: answer.content,
        tool_calls: toolCalls,
      });

      // `options.device` is passed down rather than stored: two requests running through this
      // shared orchestrator at the same time must not be able to see each other's pod.
      // eslint-disable-next-line no-await-in-loop
      const results = await this.dispatch(
        toolCalls,
        round,
        resultCache,
        invocations.length,
        options.device,
        podGuard,
        { token: options.token },
      );
      invocations.push(...results.invocations);
      conversation.push(...results.messages);
    }

    // Round-cap fallback (§3 rule 5): the model never stopped calling tools. Return whatever
    // prose it last produced rather than nothing — a partial answer beats silence — and say
    // plainly that it was cut short when there is no prose at all.
    log.warn(`Hit the ${this.maxToolRounds}-round tool cap after ${invocations.length} tool calls.`);
    return {
      content: lastContent === ""
        ? ROUND_CAP_PLACEHOLDER
        : this.withoutUnmadeReportClaim(lastContent, invocations, options),
      model,
      usage,
      invocations,
      rounds,
      capped: true,
      reportRetried,
    };
  }

  /** Only with the report tool registered: without it no answer can be about a new PDF. */
  private unmadeReportClaim(
    content: string,
    invocations: ToolInvocation[],
    options: RunOptions,
  ): string | undefined {
    return this.offersReports && madeReports(invocations).length === 0
      ? reportClaim(content, { earlierReport: options.earlierReport })
      : undefined;
  }

  private withoutUnmadeReportClaim(
    content: string,
    invocations: ToolInvocation[],
    options: RunOptions,
  ): string {
    if (this.unmadeReportClaim(content, invocations, options) === undefined) {
      return content;
    }
    log.warn("Answer still claims a report it did not make; replacing it.");
    return NOT_REGENERATED_ANSWER;
  }

  /**
   * Runs every call the model asked for in one round.
   *
   * Sequential rather than parallel: the calls hit someone else's production API, and the
   * exploration script already established the rule of not bursting against it.
   */
  private async dispatch(
    toolCalls: ToolCall[],
    round: number,
    resultCache: Map<string, unknown>,
    offset: number,
    requestDevice: string | undefined,
    podGuard: PodGuard,
    context?: ToolContext,
  ): Promise<{ messages: ChatMessage[]; invocations: ToolInvocation[] }> {
    const messages: ChatMessage[] = [];
    const invocations: ToolInvocation[] = [];

    // The array methods cannot await sequentially, and these calls hit someone else's
    // production API — `map` would burst them in parallel.
    // eslint-disable-next-line no-restricted-syntax
    for (const call of toolCalls) {
      const { name } = call.function;
      const handler = this.handlers.get(name);

      const parsedArgs = ChatOrchestrator.parseArguments(call.function.arguments);
      let args: Record<string, unknown> = "args" in parsedArgs ? parsedArgs.args : {};
      let result: unknown;
      let deduped = false;

      if (!handler) {
        // Fed back rather than raised (§3): an unknown name is usually a near-miss the model
        // can correct on the next round, and killing the request denies it the chance.
        result = { error: `unknown tool '${name}'` };
      } else if ("error" in parsedArgs) {
        result = parsedArgs;
      } else {
        args = ChatOrchestrator.withRequestDevice(
          parsedArgs.args,
          handler.definition,
          requestDevice,
        );
        // Keyed on the *effective* arguments, so the dedupe cache cannot serve a reading from
        // one pod as the answer for another, and the trace records the pod actually queried.
        const key = callKey(name, args);
        // eslint-disable-next-line no-await-in-loop
        const refusal = await this.substitutionRefusal(args, handler.definition, podGuard, context);
        if (refusal !== undefined) {
          result = refusal;
        } else if (resultCache.has(key)) {
          // The stuck-model pattern: re-asking a question it already asked. Serving the
          // stored answer costs nothing and leaves the round budget for real progress.
          deduped = true;
          result = resultCache.get(key);
          log.warn(`Repeated identical call to ${name}; serving the earlier result.`);
        } else {
          // eslint-disable-next-line no-await-in-loop
          result = await handler.run(args, context);
          resultCache.set(key, result);
          if (podGuard.unmatched === undefined && typeof args.device === "string"
            && isNoDeviceMatch(result)) {
            podGuard.unmatched = args.device;
          }
        }
      }

      const handle = `T${offset + invocations.length + 1}`;
      invocations.push({
        handle,
        raw_arguments: call.function.arguments,
        round,
        name,
        arguments: args,
        result,
        ...(deduped ? { deduped: true } : {}),
      });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        name,
        content: JSON.stringify({ handle, result: ChatOrchestrator.forModel(result) }),
      });
    }

    return { messages, invocations };
  }

  /**
   * The result as the model reads it: without the reader-facing `USER_NOTES_FIELD`, which
   * repeats `note` for the page, so adding reader notes never changes the model's input.
   */
  private static forModel(result: unknown): unknown {
    if (result === null || typeof result !== "object" || !(USER_NOTES_FIELD in result)) {
      return result;
    }
    return Object.fromEntries(Object.entries(result).filter(([key]) => key !== USER_NOTES_FIELD));
  }

  /**
   * The refusal for a device call that would answer about another pod in place of one the user
   * named and no tool could find, or undefined when the call may run (see `PodGuard`).
   *
   * A pod the question itself names may still be read ("compare Harbor Pier with Old Dock"),
   * checked by the argument and by its registry name, since the model may pass either.
   */
  private async substitutionRefusal(
    args: Record<string, unknown>,
    definition: ToolDefinition,
    podGuard: PodGuard,
    context?: ToolContext,
  ): Promise<{ error: string } | undefined> {
    const { unmatched, question } = podGuard;
    if (unmatched === undefined || !("device" in definition.function.parameters.properties)) {
      return undefined;
    }
    const device = typeof args.device === "string" ? args.device.trim() : "";
    const asked = question.toLowerCase();
    const named = (text?: string): boolean => (
      text !== undefined && text.trim() !== "" && asked.includes(text.trim().toLowerCase())
    );
    if (device.toLowerCase() === unmatched.trim().toLowerCase() || named(device)) {
      return undefined;
    }
    if (device !== "" && named(await this.deviceName(device, context))) {
      return undefined;
    }
    log.warn(`Refused a call for "${device || "(default pod)"}" after "${unmatched}" matched no pod.`);
    return {
      error: `The user asked about "${unmatched}", which is not one of the pods on their `
        + "account. Do not answer about another pod in its place: tell the user that pod is "
        + "not on their account and ask which of their pods they mean.",
    };
  }

  /**
   * Fills in the request's device where the model left one out.
   *
   * **Precedence: the model's explicit `device` beats the request's.** The request device is a
   * default, not an override — the caller picked a pod for the session, but a question naming
   * another pod is a more specific instruction and must not be silently redirected. Only an
   * absent or blank argument is filled.
   *
   * Applied only to tools whose schema actually declares `device`, so nothing is injected into a
   * tool that would not understand it and then have it recorded in the trace as if it mattered.
   */
  private static withRequestDevice(
    args: Record<string, unknown>,
    definition: ToolDefinition,
    requestDevice?: string,
  ): Record<string, unknown> {
    if (requestDevice === undefined || requestDevice.trim() === "") {
      return args;
    }
    if (!("device" in definition.function.parameters.properties)) {
      return args;
    }
    if (typeof args.device === "string" && args.device.trim() !== "") {
      return args;
    }
    return { ...args, device: requestDevice };
  }

  /**
   * Parses a tool call's arguments.
   *
   * `arguments` is a model-generated JSON *string*, so malformed JSON is a routine event rather
   * than an exceptional one. It comes back as a tool-result error the model can see and fix.
   */
  private static parseArguments(
    raw: string,
  ): { args: Record<string, unknown> } | { error: string } {
    try {
      const parsed = JSON.parse(raw === "" ? "{}" : raw);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return { error: "tool arguments must be a JSON object" };
      }
      return { args: parsed as Record<string, unknown> };
    } catch {
      return { error: `tool arguments were not valid JSON: ${raw.slice(0, 200)}` };
    }
  }
}
