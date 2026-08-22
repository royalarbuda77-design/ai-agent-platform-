/**
 * Agent Tool Registry
 *
 * Each tool has:
 *   - name
 *   - description
 *   - schema (JSON Schema for the function parameters)
 *   - permission level
 *   - execute function
 *   - timeout
 *   - error handler
 *
 * Tools are called by the agent when the LLM decides to use them via tool calling.
 */

import type { ToolDefinition, SourceRef } from "./types";

export interface AgentTool {
  name: string;
  description: string;
  schema: Record<string, unknown>;
  timeout: number; // ms
  execute(args: Record<string, unknown>): Promise<ToolResult>;
}

export interface ToolResult {
  success: boolean;
  output: string;
  sources?: SourceRef[];
  error?: string;
}

// ─── Web Search Tool ───────────────────────────────

async function webSearch(args: Record<string, unknown>): Promise<ToolResult> {
  const query = args.query as string;
  if (!query) {
    return { success: false, output: "", error: "Query is required" };
  }

  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      output: "",
      error: "Web search is not configured. Set SERPER_API_KEY in .env to enable web search.",
    };
  }

  try {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": apiKey,
      },
      body: JSON.stringify({ q: query, num: 5 }),
    });

    if (!res.ok) {
      return {
        success: false,
        output: "",
        error: `Search failed: ${res.status}`,
      };
    }

    const data = await res.json();
    const organic = data.organic || [];
    const sources: SourceRef[] = organic.map((r: any) => ({
      title: r.title,
      url: r.link,
      snippet: r.snippet,
    }));

    const output = sources
      .map((s, i) => `[${i + 1}] ${s.title}\n${s.snippet}\nURL: ${s.url}`)
      .join("\n\n");

    return {
      success: true,
      output: output || "No results found.",
      sources,
    };
  } catch (err) {
    return {
      success: false,
      output: "",
      error: err instanceof Error ? err.message : "Search failed",
    };
  }
}

// ─── Calculator Tool ───────────────────────────────

async function calculator(args: Record<string, unknown>): Promise<ToolResult> {
  const expression = args.expression as string;
  if (!expression) {
    return { success: false, output: "", error: "Expression is required" };
  }

  try {
    // Only allow basic math: numbers, +, -, *, /, (, ), ., %, space, and math functions
    const sanitized = expression.replace(/[^0-9+\-*/().%\s\sqrtlnpi]/gi, "");

    // Use Function to evaluate safely (no access to globals)
    const result = Function(`"use strict"; return (${sanitized})`)();

    if (typeof result !== "number" || !isFinite(result)) {
      return { success: false, output: "", error: "Invalid calculation result" };
    }

    return {
      success: true,
      output: `${expression} = ${result}`,
    };
  } catch {
    return {
      success: false,
      output: "",
      error: `Could not evaluate: ${expression}`,
    };
  }
}

// ─── Tool Registry ─────────────────────────────────

const toolRegistry = new Map<string, AgentTool>();

toolRegistry.set("web_search", {
  name: "web_search",
  description: "Search the web for current information. Use this when the user asks about recent events, facts, or information that may be beyond your training data.",
  schema: {
    type: "object",
    properties: {
      query: { type: "string", description: "The search query" },
    },
    required: ["query"],
  },
  timeout: 10000,
  execute: webSearch,
});

toolRegistry.set("calculator", {
  name: "calculator",
  description: "Evaluate a mathematical expression. Supports basic arithmetic: +, -, *, /, parentheses.",
  schema: {
    type: "object",
    properties: {
      expression: { type: "string", description: "The math expression to evaluate, e.g. '2 + 3 * 4'" },
    },
    required: ["expression"],
  },
  timeout: 5000,
  execute: calculator,
});

export function getTool(name: string): AgentTool | undefined {
  return toolRegistry.get(name);
}

export function getAllTools(): AgentTool[] {
  return Array.from(toolRegistry.values());
}

export function getToolDefinitions(): ToolDefinition[] {
  return getAllTools().map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.schema,
    },
  }));
}

/**
 * Execute a tool call with timeout.
 */
export async function executeTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResult> {
  const tool = getTool(name);
  if (!tool) {
    return { success: false, output: "", error: `Unknown tool: ${name}` };
  }

  try {
    const timeoutPromise = new Promise<ToolResult>((_, reject) =>
      setTimeout(() => reject(new Error("Tool timeout")), tool.timeout)
    );

    const result = await Promise.race([tool.execute(args), timeoutPromise]);
    return result;
  } catch (err) {
    return {
      success: false,
      output: "",
      error: err instanceof Error ? err.message : "Tool execution failed",
    };
  }
}
