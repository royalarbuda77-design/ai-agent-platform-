/**
 * AI Provider Adapter System — Type Definitions
 *
 * Every provider adapter implements the ProviderAdapter interface.
 * This is the contract that the AIProviderManager and ChatService rely on.
 */

export type ProviderType =
  | "openai"
  | "anthropic"
  | "google"
  | "openrouter"
  | "groq"
  | "mistral"
  | "xai"
  | "custom";

export interface ModelCapabilities {
  text: boolean;
  streaming: boolean;
  vision: boolean;
  toolCalling: boolean;
  structuredOutput: boolean;
  reasoning: boolean;
  imageGeneration: boolean;
}

export interface ModelInfo {
  id: string;
  provider: ProviderType;
  displayName: string;
  capabilities: ModelCapabilities;
  contextWindow?: number;
  description?: string;
  status?: "active" | "deprecated" | "preview";
  metadata?: Record<string, unknown>;
}

export interface ProviderConfig {
  providerType: ProviderType;
  apiKey: string;
  baseUrl?: string;
  organizationId?: string;
  projectId?: string;
}

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
  imageUrl?: string; // for vision models — base64 or URL
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  tools?: ToolDefinition[];
  systemPrompt?: string;
}

export interface ChatResponse {
  content: string;
  model: string;
  tokensIn?: number;
  tokensOut?: number;
  latencyMs?: number;
  toolCalls?: ToolCall[];
}

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>; // JSON Schema
  };
}

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

export interface ChatStreamChunk {
  type: "text" | "tool_call" | "done" | "error" | "sources";
  content?: string;
  toolCall?: ToolCall;
  error?: string;
  model?: string;
  tokensIn?: number;
  tokensOut?: number;
  sources?: SourceRef[];
}

export interface SourceRef {
  title: string;
  url: string;
  snippet?: string;
}

/**
 * The common interface every provider adapter must implement.
 */
export interface ProviderAdapter {
  readonly providerType: ProviderType;
  readonly displayName: string;
  readonly defaultBaseUrl: string;

  validateCredentials(config: ProviderConfig): Promise<boolean>;
  listModels(config: ProviderConfig): Promise<ModelInfo[]>;
  getModel(config: ProviderConfig, modelId: string): Promise<ModelInfo | null>;
  getCapabilities(modelId: string): ModelCapabilities;
  streamChat(
    config: ProviderConfig,
    request: ChatRequest
  ): AsyncGenerator<ChatStreamChunk, void, unknown>;
  generateText(config: ProviderConfig, request: ChatRequest): Promise<ChatResponse>;
  supportsToolCalling(modelId: string): boolean;
  supportsVision(modelId: string): boolean;
  supportsStreaming(modelId: string): boolean;
  supportsStructuredOutput(modelId: string): boolean;
}

/**
 * Known capability overrides for models where the provider API doesn't
 * return capability information. These are conservative defaults —
 * when in doubt, we mark as "false" (not "unknown" which is represented
 * as false in the boolean fields, with the understanding that "Unknown"
 * is shown in the UI when no data is available).
 *
 * For models not listed here, capabilities default to all-true for
 * text/streaming/toolCalling/structuredOutput and false for the rest,
 * which is a safe default for modern LLMs.
 */
export const MODEL_CAPABILITY_OVERRIDES: Record<string, Partial<ModelCapabilities>> = {
  // ─── OpenAI ─────────────────────────────
  "gpt-4o": { vision: true, reasoning: true, imageGeneration: false },
  "gpt-4o-mini": { vision: true, reasoning: false, imageGeneration: false },
  "gpt-4-turbo": { vision: true, reasoning: true },
  "gpt-4": { vision: false, reasoning: true },
  "gpt-3.5-turbo": { vision: false, reasoning: false },
  "o1": { vision: false, reasoning: true, toolCalling: false, streaming: false },
  "o1-mini": { vision: false, reasoning: true, toolCalling: false, streaming: false },
  "o1-preview": { vision: false, reasoning: true, toolCalling: false, streaming: false },
  "o3-mini": { reasoning: true, vision: false },
  "dall-e-3": { text: false, imageGeneration: true, toolCalling: false, vision: false, streaming: false, structuredOutput: false, reasoning: false },

  // ─── Anthropic ──────────────────────────
  "claude-3-5-sonnet-20241022": { vision: true, reasoning: true, toolCalling: true, structuredOutput: false },
  "claude-3-5-haiku-20241022": { vision: true, reasoning: false },
  "claude-3-opus-20240229": { vision: true, reasoning: true },
  "claude-3-sonnet-20240229": { vision: true, reasoning: true },
  "claude-3-haiku-20240307": { vision: true, reasoning: false },

  // ─── Google ─────────────────────────────
  "gemini-1.5-pro": { vision: true, reasoning: true },
  "gemini-1.5-flash": { vision: true, reasoning: false },
  "gemini-2.0-flash": { vision: true, reasoning: true },
  "gemini-2.0-flash-thinking-exp": { vision: true, reasoning: true },
  "gemini-pro": { vision: false, reasoning: false },

  // ─── xAI ────────────────────────────────
  "grok-beta": { vision: false, reasoning: true },
  "grok-vision-beta": { vision: true, reasoning: false },

  // ─── Groq (fast inference) ──────────────
  "llama-3.3-70b-versatile": { vision: false, reasoning: true },
  "llama-3.1-8b-instant": { vision: false, reasoning: false },
  "mixtral-8x7b-32768": { vision: false, reasoning: false },
  "gemma2-9b-it": { vision: false, reasoning: false },
};

/**
 * Default capabilities for an unknown model.
 * Conservative: supports text, streaming, tool calling, structured output.
 * Does NOT assume vision, reasoning, or image generation.
 */
export function getDefaultCapabilities(): ModelCapabilities {
  return {
    text: true,
    streaming: true,
    vision: false,
    toolCalling: true,
    structuredOutput: true,
    reasoning: false,
    imageGeneration: false,
  };
}

/**
 * Get capabilities for a model, merging known overrides with defaults.
 */
export function resolveCapabilities(modelId: string): ModelCapabilities {
  const defaults = getDefaultCapabilities();
  const overrides = MODEL_CAPABILITY_OVERRIDES[modelId.toLowerCase()];
  if (overrides) {
    return { ...defaults, ...overrides };
  }
  return defaults;
}
