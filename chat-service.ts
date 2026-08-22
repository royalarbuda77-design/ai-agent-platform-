/**
 * Chat Service
 *
 * Orchestrates a chat request through the provider adapter system.
 * Handles:
 *   - Credential loading (server-side, decrypted)
 *   - Streaming responses
 *   - Tool calling (agent loop)
 *   - Fallback to secondary model
 *   - Auto model routing (optional)
 */

import { prisma } from "@/lib/prisma";
import { getAdapter } from "./provider-manager";
import { loadCredential, loadUserCredentials } from "./credential-manager";
import { executeTool, getToolDefinitions } from "./tools";
import { resolveCapabilities } from "./types";
import type {
  ChatMessage,
  ChatRequest,
  ChatStreamChunk,
  ProviderConfig,
  ProviderType,
  ModelInfo,
  SourceRef,
} from "./types";

interface ChatParams {
  userId: string;
  credentialId: string;
  modelId: string;
  messages: ChatMessage[];
  temperature?: number;
  systemPrompt?: string;
  enableWebSearch?: boolean;
  enableTools?: boolean;
  fallbackCredentialId?: string;
  fallbackModelId?: string;
  conversationId?: string;
}

export async function* streamChat(params: ChatParams): AsyncGenerator<ChatStreamChunk, void, unknown> {
  const { userId, credentialId, modelId, messages, temperature, systemPrompt } = params;

  // ─── Load credentials ─────────────────────────────
  const config = await loadCredential(credentialId, userId);
  if (!config) {
    yield {
      type: "error",
      error: "Could not load provider credentials. The provider may be disabled or the key may be corrupted.",
    };
    return;
  }

  const adapter = getAdapter(config.providerType);
  const caps = adapter.getCapabilities(modelId);

  // ─── Build request ─────────────────────────────────
  const request: ChatRequest = {
    model: modelId,
    messages,
    temperature: temperature ?? 0.7,
    stream: true,
    systemPrompt,
  };

  // Attach tools if the model supports tool calling
  const useTools = params.enableTools !== false && caps.toolCalling;
  if (useTools) {
    request.tools = getToolDefinitions();
  }

  // ─── Stream ───────────────────────────────────────
  yield* streamWithFallback(params, config, request);
}

async function* streamWithFallback(
  params: ChatParams,
  config: ProviderConfig,
  request: ChatRequest
): AsyncGenerator<ChatStreamChunk, void, unknown> {
  const adapter = getAdapter(config.providerType);
  let usedFallback = false;
  let primaryFailed = false;

  try {
    // Stream from primary model
    for await (const chunk of adapter.streamChat(config, request)) {
      if (chunk.type === "error") {
        primaryFailed = true;

        // ─── Try fallback ─────────────────────────────
        if (params.fallbackCredentialId && params.fallbackModelId) {
          const fallbackConfig = await loadCredential(params.fallbackCredentialId, params.userId!);
          if (fallbackConfig) {
            usedFallback = true;
            const fallbackRequest = { ...request, model: params.fallbackModelId };
            const fallbackAdapter = getAdapter(fallbackConfig.providerType);

            yield {
              type: "text",
              content: "_(Primary model unavailable. Response generated using your fallback model.)_\n\n",
            };

            for await (const fc of fallbackAdapter.streamChat(fallbackConfig, fallbackRequest)) {
              yield fc;
            }
            return;
          }
        }

        yield chunk; // forward the error
        return;
      }

      // ─── Handle tool calls ─────────────────────────
      if (chunk.type === "tool_call" && chunk.toolCall) {
        const toolName = chunk.toolCall.function.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(chunk.toolCall.function.arguments || "{}");
        } catch {
          // invalid args
        }

        const result = await executeTool(toolName, args);

        if (result.success) {
          yield { type: "text", content: `\n\n_Using ${toolName}..._\n\n` };
          yield { type: "text", content: result.output };
          if (result.sources && result.sources.length > 0) {
            yield { type: "sources", sources: result.sources };
          }
        } else {
          yield { type: "text", content: `\n\n_Tool ${toolName} failed: ${result.error}_\n` };
        }
      }

      yield chunk;
    }
  } catch (err) {
    // Network error or disconnect
    yield {
      type: "error",
      error: err instanceof Error ? err.message : "An unexpected error occurred.",
    };
  }
}

/**
 * Auto model routing — selects an appropriate model based on message content.
 * Only uses models the user has connected.
 */
export async function selectModelForRequest(
  userId: string,
  messages: ChatMessage[]
): Promise<{ credentialId: string; modelId: string } | null> {
  const credentials = await loadUserCredentials(userId);
  if (credentials.length === 0) return null;

  // Get all available models across all credentials
  const models = await prisma.connectedModel.findMany({
    where: {
      credential: { userId, isEnabled: true },
    },
  });

  if (models.length === 0) return null;

  // Analyze the last user message
  const lastMessage = messages.filter((m) => m.role === "user").pop();
  const content = lastMessage?.content?.toLowerCase() || "";

  // Simple heuristics for routing
  const needsVision = lastMessage?.imageUrl !== undefined;
  const needsReasoning = /code|debug|architecture|design|explain|analyze|compare|reasoning|step by step/.test(content);
  const needsSearch = /current|latest|news|today|recent|2024|2025|2026/.test(content);

  // Score models
  let best: { credentialId: string; modelId: string; score: number } | null = null;

  for (const model of models) {
    const caps = resolveCapabilities(model.modelId);
    let score = 1; // base score

    if (needsVision && caps.vision) score += 10;
    if (needsReasoning && caps.reasoning) score += 5;
    if (needsSearch && caps.toolCalling) score += 5;

    if (!best || score > best.score) {
      best = { credentialId: model.credentialId, modelId: model.modelId, score };
    }
  }

  return best;
}
