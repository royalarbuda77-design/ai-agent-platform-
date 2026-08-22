/**
 * Google Gemini Adapter — native Gemini API
 *
 * Gemini uses a different API format:
 *   POST /v1beta/models/{model}:generateContent
 *   POST /v1beta/models/{model}:streamGenerateContent
 *   Key is passed as ?key= query param
 *
 * Message format is different from OpenAI — uses "contents" array with
 * "parts" (text, inline_data for images).
 */

import type {
  ProviderAdapter,
  ProviderConfig,
  ProviderType,
  ModelInfo,
  ChatRequest,
  ChatResponse,
  ChatStreamChunk,
} from "../types";
import { resolveCapabilities } from "../types";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";

export class GoogleAdapter implements ProviderAdapter {
  readonly providerType: ProviderType = "google";
  readonly displayName = "Google Gemini";
  readonly defaultBaseUrl = GEMINI_BASE_URL;

  protected getBaseUrl(config: ProviderConfig): string {
    return (config.baseUrl || GEMINI_BASE_URL).replace(/\/$/, "");
  }

  protected getHeaders(config: ProviderConfig): Record<string, string> {
    return {
      "Content-Type": "application/json",
    };
  }

  async validateCredentials(config: ProviderConfig): Promise<boolean> {
    try {
      const url = `${this.getBaseUrl(config)}/v1beta/models?key=${config.apiKey}`;
      const res = await fetch(url, { headers: this.getHeaders(config), method: "GET" });
      return res.ok;
    } catch {
      return false;
    }
  }

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const url = `${this.getBaseUrl(config)}/v1beta/models?key=${config.apiKey}`;
    const res = await fetch(url, { headers: this.getHeaders(config), method: "GET" });

    if (!res.ok) {
      const errorBody = await res.text().catch(() => "");
      throw new Error(`Failed to list models: ${res.status}${errorBody ? ` — ${errorBody.slice(0, 200)}` : ""}`);
    }

    const data = await res.json();
    const models: any[] = data.models || [];

    return models
      .filter((m: any) => {
        // Only include models that support text generation
        const methods = m.supportedGenerationMethods || [];
        return methods.includes("generateContent");
      })
      .map((m: any) => {
        const modelId = m.name.replace(/^models\//, "");
        const caps = resolveCapabilities(modelId);
        // Gemini provides some capability info
        if (m.inputTokenLimit) caps.contextWindow = m.inputTokenLimit;
        return {
          id: modelId,
          provider: "google" as const,
          displayName: m.displayName || this.formatModelName(modelId),
          capabilities: caps,
          contextWindow: m.inputTokenLimit,
          description: m.description,
          status: "active" as const,
        };
      });
  }

  async getModel(config: ProviderConfig, modelId: string): Promise<ModelInfo | null> {
    const models = await this.listModels(config);
    return models.find((m) => m.id === modelId) ?? null;
  }

  getCapabilities(modelId: string) {
    return resolveCapabilities(modelId);
  }
  supportsToolCalling(modelId: string): boolean {
    return resolveCapabilities(modelId).toolCalling;
  }
  supportsVision(modelId: string): boolean {
    return resolveCapabilities(modelId).vision;
  }
  supportsStreaming(modelId: string): boolean {
    return resolveCapabilities(modelId).streaming;
  }
  supportsStructuredOutput(modelId: string): boolean {
    return resolveCapabilities(modelId).structuredOutput;
  }

  protected formatModelName(modelId: string): string {
    return modelId
      .split(/[-_]/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }

  /**
   * Convert to Gemini message format.
   * Gemini uses "contents" with "parts" (text or inline_data).
   * System prompt becomes the first user message or a systemInstruction.
   */
  protected buildBody(request: ChatRequest): any {
    const body: any = {
      contents: request.messages
        .filter((m) => m.role !== "system")
        .map((m) => {
          // Gemini uses "user" and "model" (not "assistant")
          const role = m.role === "assistant" ? "model" : "user";
          const parts: any[] = [{ text: m.content }];
          if (m.imageUrl) {
            const base64Data = m.imageUrl.replace(/^data:[^;]+;base64,/, "");
            parts.push({
              inline_data: { mimeType: "image/jpeg", data: base64Data },
            });
          }
          return { role, parts };
        }),
    };

    if (request.systemPrompt) {
      body.systemInstruction = { parts: [{ text: request.systemPrompt }] };
    }

    const genConfig: any = {};
    if (request.temperature !== undefined) genConfig.temperature = request.temperature;
    if (request.maxTokens !== undefined) genConfig.maxOutputTokens = request.maxTokens;
    if (Object.keys(genConfig).length > 0) body.generationConfig = genConfig;

    if (request.tools && request.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: request.tools.map((t) => ({
            name: t.function.name,
            description: t.function.description,
            parameters: t.function.parameters,
          })),
        },
      ];
    }

    return body;
  }

  async *streamChat(
    config: ProviderConfig,
    request: ChatRequest
  ): AsyncGenerator<ChatStreamChunk, void, unknown> {
    const url = `${this.getBaseUrl(config)}/v1beta/models/${request.model}:streamGenerateContent?key=${config.apiKey}&alt=sse`;
    const body = this.buildBody(request);

    const res = await fetch(url, {
      method: "POST",
      headers: this.getHeaders(config),
      body: JSON.stringify(body),
    });

    if (!res.ok || !res.body) {
      const errorText = await res.text().catch(() => "");
      yield { type: "error", error: this.parseError(res.status, errorText) };
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data:")) continue;

          try {
            const json = JSON.parse(trimmed.slice(5).trim());
            const parts = json.candidates?.[0]?.content?.parts || [];

            for (const part of parts) {
              if (part.text) {
                yield { type: "text", content: part.text };
              }
              if (part.functionCall) {
                yield {
                  type: "tool_call",
                  toolCall: {
                    id: crypto.randomUUID(),
                    type: "function",
                    function: {
                      name: part.functionCall.name,
                      arguments: JSON.stringify(part.functionCall.args || {}),
                    },
                  },
                };
              }
            }

            if (json.usageMetadata) {
              yield {
                type: "done",
                model: request.model,
                tokensIn: json.usageMetadata.promptTokenCount,
                tokensOut: json.usageMetadata.candidatesTokenCount,
              };
            }
          } catch {
            // skip
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    yield { type: "done", model: request.model };
  }

  async generateText(config: ProviderConfig, request: ChatRequest): Promise<ChatResponse> {
    const url = `${this.getBaseUrl(config)}/v1beta/models/${request.model}:generateContent?key=${config.apiKey}`;
    const body = this.buildBody(request);
    const startTime = Date.now();

    const res = await fetch(url, {
      method: "POST",
      headers: this.getHeaders(config),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => "");
      throw new Error(this.parseError(res.status, errorText));
    }

    const data = await res.json();
    const latencyMs = Date.now() - startTime;

    const candidate = data.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const content = parts
      .filter((p: any) => p.text)
      .map((p: any) => p.text)
      .join("");

    const toolCalls = parts
      .filter((p: any) => p.functionCall)
      .map((p: any) => ({
        id: crypto.randomUUID(),
        type: "function" as const,
        function: {
          name: p.functionCall.name,
          arguments: JSON.stringify(p.functionCall.args || {}),
        },
      }));

    return {
      content,
      model: request.model,
      tokensIn: data.usageMetadata?.promptTokenCount,
      tokensOut: data.usageMetadata?.candidatesTokenCount,
      latencyMs,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    };
  }

  protected parseError(status: number, body: string): string {
    const friendly: Record<number, string> = {
      400: "Bad request. The model ID or parameters may be invalid.",
      401: "Authentication failed. Please check your Google API key.",
      403: "Access denied. Your API key may not have access to this model.",
      404: "Model not found. Check the model ID.",
      429: "Rate limit exceeded. Please wait and try again.",
      500: "Google server error. Please try again later.",
      503: "Google AI is temporarily unavailable. Please try again later.",
    };

    let detail = "";
    try {
      const json = JSON.parse(body);
      detail = json.error?.message || "";
    } catch {
      detail = body.slice(0, 200);
    }

    const base = friendly[status] || `Request failed with status ${status}`;
    return detail ? `${base} (${detail})` : base;
  }
}
