/**
 * AI Provider Manager
 *
 * This is the central registry and dispatcher for all provider adapters.
 * It abstracts away which provider is being used, so the ChatService and
 * API routes don't need to know about individual provider implementations.
 *
 * Adding a new provider = create an adapter + register it here.
 */

import type { ProviderAdapter, ProviderConfig, ProviderType, ModelInfo } from "./types";
import { OpenAICompatAdapter } from "./adapters/openai-compat";
import { AnthropicAdapter } from "./adapters/anthropic";
import { GoogleAdapter } from "./adapters/google";

// ─── Register all supported providers ──────────────

const adapters = new Map<ProviderType, ProviderAdapter>();

adapters.set(
  "openai",
  new OpenAICompatAdapter({
    providerType: "openai",
    displayName: "OpenAI",
    defaultBaseUrl: "https://api.openai.com/v1",
  })
);

adapters.set(
  "groq",
  new OpenAICompatAdapter({
    providerType: "groq",
    displayName: "Groq",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
  })
);

adapters.set(
  "mistral",
  new OpenAICompatAdapter({
    providerType: "mistral",
    displayName: "Mistral AI",
    defaultBaseUrl: "https://api.mistral.ai/v1",
  })
);

adapters.set(
  "xai",
  new OpenAICompatAdapter({
    providerType: "xai",
    displayName: "xAI (Grok)",
    defaultBaseUrl: "https://api.x.ai/v1",
  })
);

adapters.set(
  "openrouter",
  new OpenAICompatAdapter({
    providerType: "openrouter",
    displayName: "OpenRouter",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
  })
);

adapters.set("anthropic", new AnthropicAdapter());
adapters.set("google", new GoogleAdapter());

// Custom provider reuses the OpenAI-compatible adapter with no fixed base URL
adapters.set(
  "custom",
  new OpenAICompatAdapter({
    providerType: "custom",
    displayName: "Custom Provider",
    defaultBaseUrl: "", // must be provided by user
  })
);

// ─── Public API ─────────────────────────────────────

export function getAdapter(providerType: ProviderType): ProviderAdapter {
  const adapter = adapters.get(providerType);
  if (!adapter) {
    throw new Error(`Unsupported provider type: ${providerType}`);
  }
  return adapter;
}

export function getSupportedProviders(): { type: ProviderType; displayName: string; supportsDiscovery: boolean }[] {
  return Array.from(adapters.entries()).map(([type, adapter]) => ({
    type,
    displayName: adapter.displayName,
    supportsDiscovery: type !== "custom", // custom requires manual model entry
  }));
}

export async function testConnection(
  config: ProviderConfig
): Promise<{ success: boolean; message: string; models?: ModelInfo[] }> {
  const adapter = getAdapter(config.providerType);

  // For custom providers, validate the base URL first
  if (config.providerType === "custom" && !config.baseUrl) {
    return {
      success: false,
      message: "Base URL is required for custom providers.",
    };
  }

  try {
    const isValid = await adapter.validateCredentials(config);
    if (!isValid) {
      return {
        success: false,
        message: "Authentication failed. Please check your API key and base URL.",
      };
    }
    return {
      success: true,
      message: "Connection successful.",
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : "Provider is unavailable.",
    };
  }
}

export async function discoverModels(
  config: ProviderConfig
): Promise<{ success: boolean; message: string; models?: ModelInfo[] }> {
  const adapter = getAdapter(config.providerType);

  try {
    const models = await adapter.listModels(config);
    return {
      success: true,
      message: `Found ${models.length} models.`,
      models,
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : "Failed to discover models.",
    };
  }
}
