/**
 * Anthropic Adapter — native Anthropic Messages API
 *
 * Anthropic uses a different API format from OpenAI:
 *   POST /v1/messages
 *   Header: x-api-key instead of Authorization: Bearer
 *   Header: anthropic-version: 2023-06-01
 *   Messages do NOT include a "system" role — system prompt goes in a top-level field.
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
} from "../types";
import { resolveCapabilities } from "../types";

const ANTHROPIC_BASE_URL = "https://api.anthropic.com";
const ANTHROPIC_VERSION = "2023-06-01";

export class AnthropicAdapter implements ProviderAdapter {
  readonly providerType: ProviderType = "anthropic";
  readonly displayName = "Anthropic";
  readonly defaultBaseUrl = ANTHROPIC_BASE_URL;

  protected getBaseUrl(config: ProviderConfig): string {
    return (config.baseUrl || ANTHROPIC_BASE_URL).replace(/\/$/, "");
  }

  protected getHeaders(config: ProviderConfig): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    };
  }

  async validateCredentials(config: ProviderConfig): Promise<boolean> {
    try {
      const res = await fetch(`${this.getBaseUrl(config)}/v1/models`, {
        headers: this.getHeaders(config),
        method: "GET",
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const res = await fetch(`${this.getBaseUrl(config)}/v1/models`, {
      headers: this.getHeaders(config),
      method: "GET",
    });

    if (!res.ok) {
      const errorBody = await res.text().catch(() => "");
      throw new Error(`Failed to list models: ${res.status}${errorBody ? ` — ${errorBody.slice(0, 200)}` : ""}`);
    }

    const data = await res.json();
    const models: any[] = data.data || [];

    return models.map((m: any) => ({
      id: m.id,
      provider: "anthropic" as const,
      displayName: m.display_name || m.id,
      capabilities: resolveCapabilities(m.id),
      contextWindow: m.max_tokens ? undefined : undefined, // Anthropic doesn't expose context window in /models
      status: "active" as const,
    }));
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

  /**
   * Anthropic separates system prompts from the messages array.
   * The system prompt goes in a top-level "system" field.
   */
  protected buildBody(request: ChatRequest, stream: boolean): any {
    const body: any = {
      model: request.model,
      max_tokens: request.maxTokens || 4096,
      stream,
    };

    // Extract system prompt
    const systemPrompt = request.systemPrompt;
    if (systemPrompt) {
      body.system = systemPrompt;
    }

    // Convert messages — Anthropic doesn't support "system" role in messages
    body.messages = request.messages
      .filter((m) => m.role !== "system")
      .map((m) => {
        if (m.imageUrl) {
          return {
            role: m.role,
            content: [
              { type: "text", text: m.content },
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/jpeg",
                  data: m.imageUrl.replace(/^data:[^;]+;base64,/, ""),
                },
              },
            ],
          };
        }
        return { role: m.role, content: m.content };
      });

    if (request.temperature !== undefined) {
      body.temperature = request.temperature;
    }

    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        input_schema: t.function.parameters,
      }));
    }

    return body;
  }

  async *streamChat(
    config: ProviderConfig,
    request: ChatRequest
  ): AsyncGenerator<ChatStreamChunk, void, unknown> {
    const url = `${this.getBaseUrl(config)}/v1/messages`;
    const body = this.buildBody(request, true);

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

            if (json.type === "content_block_delta") {
              if (json.delta?.type === "text_delta") {
                yield { type: "text", content: json.delta.text };
              }
              if (json.delta?.type === "input_json_delta") {
                // tool call argument streaming
                yield {
                  type: "tool_call",
                  toolCall: {
                    id: json.index?.toString() || crypto.randomUUID(),
                    type: "function",
                    function: { name: "", arguments: json.delta.partial_json || "" },
                  },
                };
              }
            }

            if (json.type === "message_start" && json.message?.usage) {
              // input tokens
            }

            if (json.type === "message_delta" && json.usage) {
              yield {
                type: "done",
                model: request.model,
                tokensOut: json.usage.output_tokens,
              };
            }
          } catch {
            // skip malformed
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    yield { type: "done", model: request.model };
  }

  async generateText(config: ProviderConfig, request: ChatRequest): Promise<ChatResponse> {
    const url = `${this.getBaseUrl(config)}/v1/messages`;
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

    const content = (data.content || [])
      .filter((c: any) => c.type === "text")
      .map((c: any) => c.text)
      .join("");

    const toolCalls: ToolCall[] = (data.content || [])
      .filter((c: any) => c.type === "tool_use")
      .map((c: any) => ({
        id: c.id,
        type: "function",
        function: {
          name: c.name,
          arguments: JSON.stringify(c.input),
        },
      }));

    return {
      content,
      model: data.model || request.model,
      tokensIn: data.usage?.input_tokens,
      tokensOut: data.usage?.output_tokens,
      latencyMs,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    };
  }

  protected parseError(status: number, body: string): string {
    const friendly: Record<number, string> = {
      401: "Authentication failed. Please check your Anthropic API key.",
      403: "Access denied. Your API key may not have permission.",
      404: "The requested resource was not found. Check the model ID.",
      429: "Rate limit exceeded. Please wait and try again.",
      500: "Anthropic server error. Please try again later.",
      529: "Anthropic is overloaded. Please try again later.",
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
