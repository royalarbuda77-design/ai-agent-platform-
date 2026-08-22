"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Copy,
  RotateCcw,
  ThumbsUp,
  ThumbsDown,
  MoreHorizontal,
  Check,
  ExternalLink,
  User,
  Bot,
  AlertCircle,
} from "lucide-react";
import { cn, timeAgo } from "@/lib/utils";
import { toast } from "sonner";

export interface ChatMessage {
  id?: string;
  role: "user" | "assistant" | "system";
  content: string;
  modelUsed?: string;
  providerUsed?: string;
  tokensIn?: number;
  tokensOut?: number;
  latencyMs?: number;
  sources?: { title: string; url: string; snippet?: string }[];
  error?: string;
  createdAt?: string;
}

export function ChatMessageView({
  message,
  onRegenerate,
  isLast,
  isStreaming,
}: {
  message: ChatMessage;
  onRegenerate?: () => void;
  isLast: boolean;
  isStreaming?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<"up" | "down" | null>(null);
  const [showMenu, setShowMenu] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyMarkdown = () => {
    navigator.clipboard.writeText(message.content);
    toast.success("Copied as Markdown");
    setShowMenu(false);
  };

  const isUser = message.role === "user";

  return (
    <div className={cn("group flex gap-3 px-4 py-5", isUser && "bg-secondary/30")}>
      {/* Avatar */}
      <div className="shrink-0">
        {isUser ? (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <User className="h-5 w-5" />
          </div>
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Bot className="h-5 w-5" />
          </div>
        )}
      </div>

      <div className="flex-1 overflow-hidden min-w-0">
        {/* Header */}
        <div className="mb-1 flex items-center gap-2">
          <span className="text-sm font-semibold">
            {isUser ? "You" : "Assistant"}
          </span>
          {!isUser && message.modelUsed && (
            <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {message.modelUsed}
            </span>
          )}
          {message.createdAt && (
            <span className="text-xs text-muted-foreground">{timeAgo(message.createdAt)}</span>
          )}
        </div>

        {/* Error */}
        {message.error ? (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{message.error}</span>
          </div>
        ) : (
          <div className="prose-chat text-sm">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
              a: ({ href, children }) => (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              ),
            }}>
              {message.content || (isStreaming ? "..." : "")}
            </ReactMarkdown>
            {isStreaming && message.content && (
              <span className="inline-block h-4 w-2 animate-pulse bg-primary align-middle ml-0.5" />
            )}
          </div>
        )}

        {/* Sources */}
        {message.sources && message.sources.length > 0 && (
          <div className="mt-3 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Sources:</p>
            {message.sources.map((source, i) => (
              <a
                key={i}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-2 rounded-lg border border-border bg-card p-2 text-xs transition hover:bg-accent"
              >
                <span className="shrink-0 font-medium text-primary">[{i + 1}]</span>
                <div className="flex-1 overflow-hidden">
                  <p className="font-medium truncate">{source.title}</p>
                  {source.snippet && (
                    <p className="text-muted-foreground line-clamp-2">{source.snippet}</p>
                  )}
                  <p className="text-muted-foreground truncate">{source.url}</p>
                </div>
                <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
              </a>
            ))}
          </div>
        )}

        {/* Token info */}
        {!isUser && (message.tokensIn || message.tokensOut) && !isStreaming && (
          <div className="mt-2 flex gap-3 text-xs text-muted-foreground">
            {message.tokensIn && <span>↑ {message.tokensIn} tokens</span>}
            {message.tokensOut && <span>↓ {message.tokensOut} tokens</span>}
            {message.latencyMs && <span>{(message.latencyMs / 1000).toFixed(1)}s</span>}
          </div>
        )}

        {/* Actions */}
        {!isUser && !isStreaming && message.content && !message.error && (
          <div className="mt-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <button
              onClick={handleCopy}
              className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label="Copy"
              title="Copy"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            {onRegenerate && isLast && (
              <button
                onClick={onRegenerate}
                className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="Regenerate"
                title="Regenerate"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              onClick={() => setFeedback(feedback === "up" ? null : "up")}
              className={cn(
                "rounded p-1.5 transition",
                feedback === "up" ? "text-green-500" : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
              aria-label="Good response"
              title="Good response"
            >
              <ThumbsUp className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setFeedback(feedback === "down" ? null : "down")}
              className={cn(
                "rounded p-1.5 transition",
                feedback === "down" ? "text-red-500" : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
              aria-label="Bad response"
              title="Bad response"
            >
              <ThumbsDown className="h-3.5 w-3.5" />
            </button>

            {/* More menu */}
            <div className="relative">
              <button
                onClick={() => setShowMenu(!showMenu)}
                className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="More options"
                title="More"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
              {showMenu && (
                <div className="absolute right-0 z-50 mt-1 w-44 rounded-lg border border-border bg-popover shadow-lg animate-slide-up">
                  <button
                    onClick={handleCopyMarkdown}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy as Markdown
                  </button>
                  {onRegenerate && (
                    <button
                      onClick={() => {
                        onRegenerate();
                        setShowMenu(false);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Regenerate
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
