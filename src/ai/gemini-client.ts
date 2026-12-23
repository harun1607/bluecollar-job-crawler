/**
 * Gemini Client — pembungkus tipis SDK Google Gen AI.
 *
 * Tanggung jawab: kirim gambar + prompt, terima teks mentah.
 * Tidak boleh menentukan status accepted/rejected, tidak menulis CSV,
 * tidak menyimpan secret.
 */

import { GoogleGenAI } from "@google/genai";
import { GEMINI_RESPONSE_SCHEMA } from "./gemini-schema.ts";
import { SYSTEM_INSTRUCTION, buildUserPrompt } from "./gemini-prompt.ts";
import type { UserPromptInput } from "./gemini-prompt.ts";
import { GeminiError, classifyError } from "./gemini-errors.ts";
import type { AiLogger } from "./gemini-types.ts";

/** Module name untuk field `module` pada log terstruktur. */
const AI_MODULE = "ai/gemini-client";

export interface GeminiImageInput {
  /** Isi file gambar dalam base64 (tanpa prefix data URI). */
  base64:   string;
  mimeType: string;
}

export interface GeminiRawResult {
  text:         string;
  model:        string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  finishReason?: string;
}

export interface GeminiClientOptions {
  apiKey:    string;
  model:     string;
  timeoutMs: number;
  /**
   * Level thinking model ("LOW", "MINIMAL", ...). Kosong = biarkan default
   * provider. Menghemat waktu & token untuk tugas ekstraksi terstruktur.
   */
  thinkingLevel?: string;
  /** Budget token thinking. 0 = thinking dimatikan. */
  thinkingBudget?: number;
}

export class GeminiClient {
  private readonly ai: GoogleGenAI;

  constructor(
    private readonly options: GeminiClientOptions,
    /** Logger opsional — tanpa logger modul tetap berjalan (mis. unit test). */
    private readonly logger?: AiLogger
  ) {
    this.ai = new GoogleGenAI({ apiKey: options.apiKey });
  }

  get model(): string {
    return this.options.model;
  }

  async extract(
    input: UserPromptInput,
    images: GeminiImageInput[]
  ): Promise<GeminiRawResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);

    this.logger?.debug(AI_MODULE, "Request Gemini dikirim.", {
      model:     this.options.model,
      imageCount: images.length,
      timeoutMs: this.options.timeoutMs,
    });

    try {
      const response = await this.ai.models.generateContent({
        model: this.options.model,
        contents: [
          {
            role: "user",
            parts: [
              { text: buildUserPrompt(input) },
              ...images.map((img) => ({
                inlineData: { data: img.base64, mimeType: img.mimeType },
              })),
            ],
          },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: GEMINI_RESPONSE_SCHEMA,
          temperature: 0,
          abortSignal: controller.signal,
          ...(this.options.thinkingLevel || this.options.thinkingBudget !== undefined
            ? {
                thinkingConfig: {
                  ...(this.options.thinkingLevel
                    ? { thinkingLevel: this.options.thinkingLevel as never }
                    : {}),
                  ...(this.options.thinkingBudget !== undefined
                    ? { thinkingBudget: this.options.thinkingBudget }
                    : {}),
                },
              }
            : {}),
        },
      });

      const candidate = response.candidates?.[0];
      const finishReason = candidate?.finishReason;

      if (finishReason === "SAFETY" || finishReason === "RECITATION" || finishReason === "PROHIBITED_CONTENT") {
        throw new GeminiError(
          "safety_refusal",
          `Permintaan ditolak model (finishReason=${finishReason}).`,
          false
        );
      }

      const text = response.text;
      if (!text || text.trim() === "") {
        throw new GeminiError(
          "invalid_response",
          "Respons Gemini kosong.",
          true
        );
      }

      const usage = response.usageMetadata;

      return {
        text,
        model:          response.modelVersion ?? this.options.model,
        inputTokens:    usage?.promptTokenCount,
        outputTokens:   usage?.candidatesTokenCount,
        totalTokens:    usage?.totalTokenCount,
        finishReason:   finishReason ?? undefined,
      };
    } catch (err) {
      const error = classifyError(err);
      // Pesan error sudah disanitasi oleh sanitizeMessage — aman untuk log.
      this.logger?.warn(AI_MODULE, "Permintaan Gemini gagal.", {
        errorCode:    error.category,
        retryable:    error.retryable,
        status:       error.status,
        errorDetails: error.message,
      });
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}
