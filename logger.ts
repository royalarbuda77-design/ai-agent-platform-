/**
 * Logger — server-side observability
 *
 * Logs request metadata for debugging and monitoring.
 * NEVER logs API keys, passwords, or authentication secrets.
 */

import { randomUUID } from "crypto";

export interface LogContext {
  requestId?: string;
  userId?: string;
  provider?: string;
  model?: string;
  latencyMs?: number;
  toolCalls?: string[];
  error?: string;
}

export function createRequestId(): string {
  return randomUUID();
}

export function logInfo(message: string, context: LogContext = {}) {
  const { requestId, userId, provider, model, latencyMs } = context;
  console.log(
    JSON.stringify({
      level: "info",
      message,
      requestId,
      userId,
      provider,
      model,
      latencyMs,
      timestamp: new Date().toISOString(),
    })
  );
}

export function logError(message: string, context: LogContext = {}) {
  const { requestId, userId, provider, model, error } = context;
  console.error(
    JSON.stringify({
      level: "error",
      message,
      requestId,
      userId,
      provider,
      model,
      error: error ? String(error).slice(0, 500) : undefined, // never log full secrets
      timestamp: new Date().toISOString(),
    })
  );
}

export function logWarn(message: string, context: LogContext = {}) {
  const { requestId, userId, provider, model } = context;
  console.warn(
    JSON.stringify({
      level: "warn",
      message,
      requestId,
      userId,
      provider,
      model,
      timestamp: new Date().toISOString(),
    })
  );
}
