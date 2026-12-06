import { jetonsDe, noterDepense } from "../llm/depenses.js";
import OpenAI from "openai";
import type { ExtractedFact, Fact } from "./types.js";
import type { IFactExtractor } from "../llm/interface.js";
import { EXTRACTION_PROMPT, VALID_CATEGORIES } from "./extraction-prompt.js";
import { withTokenCap } from "../llm/token-cap.js";
import { withReasoningEffort, type ReasoningEffort } from "../llm/reasoning-effort.js";

/** Normalize string or structured provider content to plain text. */
function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part: unknown) => {
    if (typeof part === "string") return part;
    if (typeof part === "object" && part !== null && "text" in part &&
        typeof part.text === "string") {
      return part.text;
    }
    return "";
  }).join("");
}

export class OpenAIFactExtractor implements IFactExtractor {
  private client: OpenAI;
  private model: string;
  private responseFormat: "json_object" | undefined;
  private maxTokens: number;
  private reasoningEffort: ReasoningEffort | undefined;

  constructor(
    apiKey: string,
    model: string,
    baseUrl?: string,
    responseFormat?: "json_object",
    maxTokens?: number,
    reasoningEffort?: ReasoningEffort
  ) {
    this.client = new OpenAI({
      apiKey,
      baseURL: baseUrl,
      // No attribution headers: the upstream project's site and name were
      // sent to every provider; nothing identifying needs to leave.
    });
    this.model = model;
    this.responseFormat = responseFormat;
    this.maxTokens = maxTokens ?? 1000;
    this.reasoningEffort = reasoningEffort;
  }

  async extract(
    userMessage: string,
    assistantResponse: string,
    existingFacts: Fact[] = []
  ): Promise<ExtractedFact[]> {
    try {
      let existingFactsSection = "";
      if (existingFacts.length > 0) {
        const factsJson = existingFacts.map((f) => ({
          id: f.id,
          content: f.content,
          category: f.category,
        }));
        existingFactsSection = `Existing facts (check if new facts should replace any of these):
${JSON.stringify(factsJson)}`;
      } else {
        existingFactsSection = "No existing facts stored yet.";
      }

      const prompt = EXTRACTION_PROMPT.replace(
        "{existing_facts_section}",
        existingFactsSection
      )
        .replace("{user_message}", userMessage)
        .replace("{assistant_response}", assistantResponse);

      const response = await withTokenCap(this.model, this.maxTokens, (cap) =>
        withReasoningEffort(
          this.model,
          this.reasoningEffort,
          (reasoning) =>
            this.client.chat.completions.create({
              model: this.model,
              ...cap,
              ...reasoning,
              messages: [{ role: "user", content: prompt }],
              ...(this.responseFormat
                ? { response_format: { type: this.responseFormat } }
                : {}),
            }),
          this.client.baseURL
        )
      );

      noterDepense({ sorte: "memoire", modele: this.model, appels: 1, ...jetonsDe((response as { usage?: unknown }).usage) });
      const text = contentToText(response.choices[0]?.message?.content);

      // Strip reasoning-model <think>...</think> blocks (Qwen3, DeepSeek-R1, etc.)
      // then markdown code fences (LLMs sometimes wrap JSON in ```json ... ```)
      const cleaned = text
        .replace(/<think>[\s\S]*?<\/think>/gi, "")
        .trim()
        .replace(/^```(?:json)?\s*\n?/i, "")
        .replace(/\n?```\s*$/i, "")
        .trim();

      if (!cleaned) {
        console.warn(
          "Fact extractor returned empty content (possibly thinking-mode token cap). Try raising max_tokens or using a non-reasoning model."
        );
        return [];
      }

      // Some models (gpt-4o-mini, qwen3.6:27b, etc.) append trailing text after
      // the JSON or return a single object instead of an array. Strict
      // JSON.parse would silently lose every fact in those cases.
      let facts: unknown;
      try {
        const parsed = JSON.parse(cleaned);
        // JSON mode (json_object) only allows an object at the top, so the
        // array comes wrapped: {"facts": [...]}. Unwrap the first array
        // unless the object is itself one fact (whose "replaces" is an array).
        const wrapped =
          parsed && typeof parsed === "object" && !Array.isArray(parsed) && !("content" in parsed)
            ? Object.values(parsed as Record<string, unknown>).find(Array.isArray)
            : undefined;
        facts = Array.isArray(parsed)
          ? parsed
          : wrapped ?? (parsed && typeof parsed === "object" && Object.keys(parsed).length === 0 ? [] : [parsed]);
      } catch {
        const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
        if (!arrayMatch) {
          console.warn(
            `Fact extractor: response not valid JSON and no array found. Raw: ${cleaned.slice(0, 200)}`
          );
          return [];
        }
        try {
          facts = JSON.parse(arrayMatch[0]);
        } catch {
          console.warn(
            `Fact extractor: regex-extracted JSON slice also failed to parse. Raw: ${cleaned.slice(0, 200)}`
          );
          return [];
        }
      }

      if (!Array.isArray(facts)) {
        return [];
      }

      return facts
        .filter(
          (f: any) =>
            typeof f.content === "string" &&
            typeof f.category === "string" &&
            (VALID_CATEGORIES as readonly string[]).includes(f.category)
        )
        .map((f: any) => ({
          content: f.content,
          category: f.category,
          confidence: typeof f.confidence === "number" ? f.confidence : undefined,
          replaces: Array.isArray(f.replaces) ? f.replaces : [],
        }));
    } catch (error) {
      console.error("Fact extraction failed:", error);
      return [];
    }
  }
}
