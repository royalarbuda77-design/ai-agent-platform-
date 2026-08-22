/**
 * OpenAI-Compatible Base Adapter
 *
 * This adapter implements the ProviderAdapter interface for any provider
 * that follows the OpenAI API format (POST /v1/chat/completions).
 * This covers: OpenAI, Groq, Mistral, xAI, OpenRouter, and custom providers.
 *
 * Anthropic and Google have their own native formats and use separate adapters.
 */

import type {
  ProviderAdapter,
  ProviderConfig,
  ProviderType,
  ModelInfo,
  ChatRequest,
  ChatResponse,
  ChatStreamChunk,
  ToolCall,
} from "./types";
import { resolveCapabilities } from "./types";

export interface OpenAICompatOptions {
  providerType: ProviderType;
  displayName: string;
  defaultBaseUrl: string;
  modelsEndpoint?: string; // default: /models
  chatEndpoint?: string; // default: /chat/completions
}

export class OpenAICompatAdapter implements ProviderAdapter {
  readonly providerType: ProviderType;
  readonly displayName: string;
  readonly defaultBaseUrl: string;
  protected modelsEndpoint: string;
  protected chatEndpoint: string;

  constructor(options: OpenAICompatOptions) {
    this.providerType = options.providerType;
    this.displayName = options.displayName;
    this.defaultBaseUrl = options.defaultBaseUrl;
    this.modelsEndpoint = options.modelsEndpoint ?? "/models";
    this.chatEndpoint = options.chatEndpoint ?? "/chat/completions";
  }

  protected getBaseUrl(config: ProviderConfig): string {
    const url = config.baseUrl || this.defaultBaseUrl;
    return url.replace(/\/$/, ""); // strip trailing slash
  }

  protected getHeaders(config: ProviderConfig): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    };
    if (config.organizationId) {
      headers["OpenAI-Organization"] = config.organizationId;
    }
    if (config.projectId) {
      headers["OpenAI-Project"] = config.projectId;
    }
    return headers;
  }

  async validateCredentials(config: ProviderConfig): Promise<boolean> {
    try {
      const url = `${this.getBaseUrl(config)}${this.modelsEndpoint}`;
      const res = await fetch(url, {
        headers: this.getHeaders(config),
        method: "GET",
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const url = `${this.getBaseUrl(config)}${this.modelsEndpoint}`;
    const res = await fetch(url, {
      headers: this.getHeaders(config),
      method: "GET",
    });

    if (!res.ok) {
      const errorBody = await res.text().catch(() => "");
      throw new Error(
        `Failed to list models: ${res.status} ${res.statusText}${errorBody ? ` — ${errorBody.slice(0, 200)}` : ""}`
      );
    }

    const data = await res.json();
    const models: any[] = data.data || data.models || [];

    return models.map((m: any) => {
      const modelId = m.id || m.name;
      return {
        id: modelId,
        provider: this.providerType,
        displayName: this.formatModelName(modelId),
        capabilities: resolveCapabilities(modelId),
        contextWindow: m.context_length || m.context_window,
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
   * Convert our ChatMessage[] to the OpenAI messages format.
   * Handles image URLs for vision models.
   */
  protected buildMessages(request: ChatRequest): any[] {
    const messages: any[] = [];

    if (request.systemPrompt) {
      messages.push({ role: "system", content: request.systemPrompt });
    }

    for (const msg of request.messages) {
      if (msg.imageUrl) {
        messages.push({
          role: msg.role,
          content: [
            { type: "text", text: msg.content },
            { type: "image_url", image_url: { url: msg.imageUrl } },
          ],
        });
      } else {
        messages.push({ role: msg.role, content: msg.content });
      }
    }

    return messages;
  }

  protected buildBody(request: ChatRequest, stream: boolean): any {
    const body: any = {
      model: request.model,
      messages: this.buildMessages(request),
      stream,
    };
    if (request.temperature !== undefined) {
      body.temperature = request.temperature;
    }
    if (request.maxTokens !== undefined) {
      body.max_tokens = request.maxTokens;
    }
    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools;
    }
    return body;
  }

  async *streamChat(
    config: ProviderConfig,
    request: ChatRequest
  ): AsyncGenerator<ChatStreamChunk, void, unknown> {
    const url = `${this.getBaseUrl(config)}${this.chatEndpoint}`;
    const body = this.buildBody(request, true);

    const res = await fetch(url, {
      method: "POST",
      headers: this.getHeaders(config),
      body: JSON.stringify(body),
    });

    if (!res.ok || !res.body) {
      const errorText = await res.text().catch(() => "");
      yield {
        type: "error",
        error: this.parseError(res.status, errorText),
      };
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

          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") {
            yield { type: "done", model: request.model };
            return;
          }

          try {
            const json = JSON.parse(data);
            const delta = json.choices?.[0]?.delta;

            if (delta?.content) {
              yield { type: "text", content: delta.content };
            }

            if (delta?.tool_calls) {
              for (const tc of delta.tool_calls) {
                if (tc.function?.name) {
                  yield {
                    type: "tool_call",
                    toolCall: {
                      id: tc.id || crypto.randomUUID(),
                      type: "function",
                      function: {
                        name: tc.function.name,
                        arguments: tc.function.arguments || "",
                      },
                    },
                  };
                }
              }
            }

            // usage info sometimes in the last chunk
            if (json.usage) {
              yield {
                type: "done",
                model: request.model,
                tokensIn: json.usage.prompt_tokens,
                tokensOut: json.usage.completion_tokens,
              };
            }
          } catch {
            // skip malformed JSON
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    yield { type: "done", model: request.model };
  }

  async generateText(config: ProviderConfig, request: ChatRequest): Promise<ChatResponse> {
    const url = `${this.getBaseUrl(config)}${this.chatEndpoint}`;
    const body = this.buildBody(request, false);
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
    const choice = data.choices?.[0];

    const toolCalls: ToolCall[] = (choice?.message?.tool_calls || []).map((tc: any) => ({
      id: tc.id,
      type: "function",
      function: { name: tc.function.name, arguments: tc.function.arguments },
    }));

    return {
      content: choice?.message?.content || "",
      model: data.model || request.model,
      tokensIn: data.usage?.prompt_tokens,
      tokensOut: data.usage?.completion_tokens,
      latencyMs,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    };
  }

  protected parseError(status: number, body: string): string {
    const friendly: Record<number, string> = {
      401: "Authentication failed. Please check your API key.",
      403: "Access denied. Your API key may not have permission for this resource.",
      404: "The requested resource was not found. Check the base URL and model ID.",
      429: "Rate limit exceeded. Please wait and try again.",
      500: "The provider server encountered an error. Please try again later.",
      503: "The provider is temporarily unavailable. Please try again later.",
    };

    let detail = "";
    try {
      const json = JSON.parse(body);
      detail = json.error?.message || json.message || "";
    } catch {
      detail = body.slice(0, 200);
    }

    const base = friendly[status] || `Request failed with status ${status}`;
    return detail ? `${base} (${detail})` : base;
  }
}
