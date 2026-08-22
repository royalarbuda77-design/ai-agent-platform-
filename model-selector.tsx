"use client";

import { useState, useEffect, useRef } from "react";
import { Check, ChevronDown, Cpu, Zap, Eye, Wrench, Brain, Code } from "lucide-react";
import { cn } from "@/lib/utils";

interface ModelCapabilities {
  text: boolean;
  streaming: boolean;
  vision: boolean;
  toolCalling: boolean;
  structuredOutput: boolean;
  reasoning: boolean;
  imageGeneration: boolean;
}

interface AvailableModel {
  id: string;
  credentialId: string;
  modelId: string;
  displayName: string;
  provider: string;
  capabilities: ModelCapabilities;
  contextWindow?: number;
}

export function ModelSelector({
  selectedCredentialId,
  selectedModelId,
  onSelect,
  onToggleAutoRoute,
  autoRoute,
  compact = false,
}: {
  selectedCredentialId?: string;
  selectedModelId?: string;
  onSelect: (credentialId: string, modelId: string, displayName: string) => void;
  onToggleAutoRoute?: () => void;
  autoRoute?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<AvailableModel[]>([]);
  const [loading, setLoading] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchModels();
  }, []);

  const fetchModels = async () => {
    try {
      const res = await fetch("/api/providers");
      if (res.ok) {
        const data = await res.json();
        const allModels: AvailableModel[] = [];
        for (const provider of data.providers || []) {
          for (const model of provider.models || []) {
            allModels.push({
              id: model.id,
              credentialId: provider.id,
              modelId: model.modelId,
              displayName: model.displayName,
              provider: provider.providerType,
              capabilities: model.capabilities,
              contextWindow: model.contextWindow,
            });
          }
        }
        setModels(allModels);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const selected = models.find(
    (m) => m.credentialId === selectedCredentialId && m.modelId === selectedModelId
  );

  const caps = selected?.capabilities;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium transition hover:bg-accent",
          compact && "px-2 py-1.5 text-xs"
        )}
        aria-label="Select model"
        aria-expanded={open}
      >
        <Cpu className="h-4 w-4 text-primary" />
        <span className="max-w-[150px] truncate">
          {autoRoute ? "Auto Model" : selected ? selected.displayName : "Select Model"}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute z-50 mt-2 w-80 rounded-xl border border-border bg-popover shadow-lg animate-slide-up max-h-[400px] overflow-y-auto scrollbar-thin">
          {/* Auto Route toggle */}
          {onToggleAutoRoute && (
            <div className="border-b border-border p-2">
              <button
                onClick={() => {
                  onToggleAutoRoute();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition",
                  autoRoute ? "bg-primary/10 text-primary" : "hover:bg-accent"
                )}
              >
                <Zap className="h-4 w-4" />
                <span className="font-medium">Auto Model</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {autoRoute ? "Enabled" : "Disabled"}
                </span>
              </button>
            </div>
          )}

          {loading ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              Loading models...
            </div>
          ) : models.length === 0 ? (
            <div className="p-4 text-center">
              <p className="text-sm text-muted-foreground">No models available.</p>
              <a href="/dashboard/models" className="mt-2 inline-block text-xs text-primary underline">
                Connect a provider →
              </a>
            </div>
          ) : (
            <div className="p-2 space-y-0.5">
              {models.map((model) => {
                const isSelected =
                  model.credentialId === selectedCredentialId &&
                  model.modelId === selectedModelId;
                const mc = model.capabilities;

                return (
                  <button
                    key={model.id}
                    onClick={() => {
                      onSelect(model.credentialId, model.modelId, model.displayName);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full flex-col gap-1 rounded-lg px-3 py-2.5 text-left transition",
                      isSelected ? "bg-primary/10" : "hover:bg-accent"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                      <span className="text-sm font-medium">{model.displayName}</span>
                      <span className="ml-auto text-xs text-muted-foreground uppercase">{model.provider}</span>
                    </div>

                    {/* Capability badges */}
                    <div className="flex flex-wrap gap-1 pl-5">
                      {mc.text && <Badge icon={Check} label="Text" />}
                      {mc.streaming && <Badge icon={Zap} label="Stream" />}
                      {mc.toolCalling && <Badge icon={Wrench} label="Tools" />}
                      {mc.vision && <Badge icon={Eye} label="Vision" />}
                      {mc.reasoning && <Badge icon={Brain} label="Reason" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Badge({ icon: Icon, label }: { icon: React.ComponentType<{ className?: string }>; label: string }) {
  return (
    <span className="flex items-center gap-0.5 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
      <Icon className="h-2.5 w-2.5" />
      {label}
    </span>
  );
}
