"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ArrowUp, Square, Paperclip, Mic, Globe, X, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Attachment {
  id: string;
  filename: string;
  mimeType: string;
  isImage: boolean;
  extractedText?: string;
}

export function ChatComposer({
  onSend,
  onStop,
  isGenerating,
  disabled,
  enableWebSearch,
  onToggleWebSearch,
  modelSupportsVision,
}: {
  onSend: (content: string, attachments?: Attachment[], imageUrl?: string) => void;
  onStop?: () => void;
  isGenerating: boolean;
  disabled?: boolean;
  enableWebSearch?: boolean;
  onToggleWebSearch?: () => void;
  modelSupportsVision?: boolean;
}) {
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);

  // Check voice support
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      setVoiceSupported(!!SR);
    }
  }, []);

  // Auto-grow textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [input]);

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || isGenerating || disabled) return;

    onSend(trimmed, attachments.length > 0 ? attachments : undefined, imageUrl || undefined);
    setInput("");
    setAttachments([]);
    setImagePreview(null);
    setImageUrl(null);
  }, [input, isGenerating, disabled, attachments, imageUrl, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append("file", file);

      try {
        const res = await fetch("/api/files", {
          method: "POST",
          body: formData,
        });

        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            setAttachments((prev) => [
              ...prev,
              {
                id: data.file.id,
                filename: data.file.filename,
                mimeType: data.file.mimeType,
                isImage: data.file.isImage,
                extractedText: data.file.extractedText,
              },
            ]);
          }
        } else {
          const data = await res.json().catch(() => ({}));
          toast.error(data.error || "Failed to upload file");
        }
      } catch {
        toast.error("Failed to upload file");
      }
    }

    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setImagePreview(result);
      setImageUrl(result);
    };
    reader.readAsDataURL(file);

    // Also upload as a regular file
    handleFileUpload(e);
  };

  const toggleVoiceInput = () => {
    if (!voiceSupported) {
      toast.error("Voice input is not supported in this browser.");
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SR();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results)
        .map((r: any) => r[0].transcript)
        .join("");
      setInput((prev) => {
        // For interim results, replace the last voice input
        return transcript;
      });
    };

    recognition.onerror = (event: any) => {
      if (event.error === "not-allowed") {
        toast.error("Microphone permission denied. Please allow access to use voice input.");
      } else {
        toast.error("Voice input error: " + event.error);
      }
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  return (
    <div className="border-t border-border bg-background">
      <div className="mx-auto max-w-3xl px-4 py-3">
        {/* Attachments */}
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs"
              >
                <Paperclip className="h-3 w-3" />
                <span className="max-w-[120px] truncate">{att.filename}</span>
                <button
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  className="rounded p-0.5 hover:bg-background"
                  aria-label={`Remove ${att.filename}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Image preview */}
        {imagePreview && (
          <div className="mb-2 inline-block relative">
            <img
              src={imagePreview}
              alt="Upload preview"
              className="max-h-32 rounded-lg border border-border"
            />
            <button
              onClick={() => {
                setImagePreview(null);
                setImageUrl(null);
              }}
              className="absolute -top-2 -right-2 rounded-full bg-destructive text-destructive-foreground p-1"
              aria-label="Remove image"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <div className="relative flex items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm focus-within:ring-1 focus-within:ring-ring">
          {/* Attach file */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg p-2 text-muted-foreground transition hover:bg-accent hover:text-foreground"
            aria-label="Attach file"
            title="Attach file (PDF, TXT, DOCX)"
          >
            <Paperclip className="h-5 w-5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.docx"
            multiple
            className="hidden"
            onChange={handleFileUpload}
          />

          {/* Image upload (only if model supports vision) */}
          {modelSupportsVision && (
            <>
              <button
                onClick={() => imageInputRef.current?.click()}
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-accent hover:text-foreground"
                aria-label="Upload image"
                title="Upload image for vision analysis"
              >
                <ImageIcon className="h-5 w-5" />
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
              />
            </>
          )}

          {/* Web search toggle */}
          <button
            onClick={onToggleWebSearch}
            className={cn(
              "rounded-lg p-2 transition",
              enableWebSearch
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
            aria-label="Toggle web search"
            title="Web search mode"
          >
            <Globe className="h-5 w-5" />
          </button>

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Send a message..."
            rows={1}
            disabled={disabled}
            className="flex-1 resize-none bg-transparent py-2 text-sm placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
          />

          {/* Voice input */}
          <button
            onClick={toggleVoiceInput}
            className={cn(
              "rounded-lg p-2 transition",
              isListening
                ? "bg-red-500/10 text-red-500"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
            aria-label="Voice input"
            title={voiceSupported ? "Voice input" : "Voice input not supported"}
          >
            <Mic className="h-5 w-5" />
          </button>

          {/* Send / Stop */}
          {isGenerating ? (
            <button
              onClick={onStop}
              className="rounded-lg bg-destructive p-2.5 text-destructive-foreground transition hover:bg-destructive/90"
              aria-label="Stop generation"
              title="Stop"
            >
              <Square className="h-5 w-5" />
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!input.trim() || disabled}
              className="rounded-lg bg-primary p-2.5 text-primary-foreground transition hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Send message"
              title="Send (Enter)"
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          )}
        </div>

        <p className="mt-1.5 text-center text-xs text-muted-foreground">
          Press <kbd className="rounded bg-muted px-1 py-0.5 text-[10px]">Enter</kbd> to send,{" "}
          <kbd className="rounded bg-muted px-1 py-0.5 text-[10px]">Shift+Enter</kbd> for new line
        </p>
      </div>
    </div>
  );
}
