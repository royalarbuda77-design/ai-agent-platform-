"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, Copy, X, Check, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const PROVIDERS = [
  { value: "openai", label: "OpenAI", needsBaseUrl: false },
  { value: "anthropic", label: "Anthropic", needsBaseUrl: false },
  { value: "google", label: "Google Gemini", needsBaseUrl: false },
  { value: "groq", label: "Groq", needsBaseUrl: false },
  { value: "mistral", label: "Mistral AI", needsBaseUrl: false },
  { value: "xai", label: "xAI (Grok)", needsBaseUrl: false },
  { value: "openrouter", label: "OpenRouter", needsBaseUrl: false },
  { value: "custom", label: "Custom (OpenAI-compatible)", needsBaseUrl: true },
];

export function ProviderModal({
  open,
  onClose,
  onSaved,
  editProvider,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
  editProvider?: {
    id: string;
    providerType: string;
    displayName: string;
    apiKeyMasked: string;
    baseUrl?: string;
    organizationId?: string;
    projectId?: string;
    isEnabled: boolean;
  } | null;
}) {
  const [providerType, setProviderType] = useState("openai");
  const [displayName, setDisplayName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [testing, setTesting] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; models?: any[] } | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<any[]>([]);

  useEffect(() => {
    if (editProvider) {
      setProviderType(editProvider.providerType);
      setDisplayName(editProvider.displayName);
      setApiKey(""); // never pre-fill the key
      setBaseUrl(editProvider.baseUrl || "");
      setOrganizationId(editProvider.organizationId || "");
      setProjectId(editProvider.projectId || "");
    } else {
      // Reset
      setProviderType("openai");
      setDisplayName("");
      setApiKey("");
      setBaseUrl("");
      setOrganizationId("");
      setProjectId("");
    }
    setTestResult(null);
    setDiscoveredModels([]);
  }, [editProvider, open]);

  const currentProvider = PROVIDERS.find((p) => p.value === providerType);
  const needsBaseUrl = currentProvider?.needsBaseUrl || providerType === "custom";

  const handleTest = async () => {
    if (!apiKey && !editProvider) {
      toast.error("Please enter an API key first");
      return;
    }

    setTesting(true);
    setTestResult(null);

    try {
      const res = await fetch("/api/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editProvider && !apiKey
            ? { credentialId: editProvider.id }
            : { providerType, apiKey, baseUrl, organizationId, projectId }
        ),
      });
      const data = await res.json();
      setTestResult(data);
      if (data.success) {
        toast.success("Connection successful!");
      } else {
        toast.error(data.message || "Connection failed");
      }
    } catch {
      toast.error("Failed to test connection");
    } finally {
      setTesting(false);
    }
  };

  const handleDiscover = async () => {
    if (!apiKey && !editProvider) {
      toast.error("Please enter an API key first");
      return;
    }

    setDiscovering(true);

    try {
      const res = await fetch("/api/providers/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editProvider && !apiKey
            ? { credentialId: editProvider.id }
            : { providerType, apiKey, baseUrl, organizationId, projectId }
        ),
      });
      const data = await res.json();
      if (data.success && data.models) {
        setDiscoveredModels(data.models);
        toast.success(`Found ${data.models.length} models`);
      } else {
        toast.error(data.message || "Failed to discover models");
      }
    } catch {
      toast.error("Failed to discover models");
    } finally {
      setDiscovering(false);
    }
  };

  const handleSave = async () => {
    if (!apiKey && !editProvider) {
      toast.error("Please enter an API key");
      return;
    }
    if (needsBaseUrl && !baseUrl) {
      toast.error("Base URL is required for custom providers");
      return;
    }

    setSaving(true);

    try {
      if (editProvider) {
        // Update existing
        const res = await fetch(`/api/providers/${editProvider.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName: displayName || undefined,
            baseUrl: baseUrl || undefined,
            organizationId: organizationId || undefined,
            projectId: projectId || undefined,
            ...(apiKey ? { apiKey } : {}),
          }),
        });
        if (res.ok) {
          toast.success("Provider updated");
          onSaved?.();
          onClose();
        } else {
          toast.error("Failed to update provider");
        }
      } else {
        // Create new
        const res = await fetch("/api/providers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            providerType,
            displayName: displayName || currentProvider?.label,
            apiKey,
            baseUrl: baseUrl || undefined,
            organizationId: organizationId || undefined,
            projectId: projectId || undefined,
          }),
        });
        if (res.ok) {
          toast.success("Provider connected successfully!");
          onSaved?.();
          onClose();
        } else {
          const data = await res.json().catch(() => ({}));
          toast.error(data.error || "Failed to connect provider");
        }
      }
    } catch {
      toast.error("Something went wrong");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editProvider ? "Configure Provider" : "Connect AI Provider"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Provider type */}
          <div className="space-y-1.5">
            <Label htmlFor="provider">Provider</Label>
            <select
              id="provider"
              value={providerType}
              onChange={(e) => setProviderType(e.target.value)}
              disabled={!!editProvider}
              className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
            >
              {PROVIDERS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Display name */}
          <div className="space-y-1.5">
            <Label htmlFor="displayName">Display Name (optional)</Label>
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={currentProvider?.label || "My Provider"}
            />
          </div>

          {/* API Key */}
          <div className="space-y-1.5">
            <Label htmlFor="apiKey">
              API Key {editProvider && <span className="text-xs text-muted-foreground">(leave empty to keep current)</span>}
            </Label>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={editProvider ? editProvider.apiKeyMasked : "Enter your API key"}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 pr-24 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                <button
                  onClick={() => setShowKey(!showKey)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-accent"
                  aria-label={showKey ? "Hide key" : "Show key"}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
                {apiKey && (
                  <>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(apiKey);
                        toast.success("Copied");
                      }}
                      className="rounded p-1.5 text-muted-foreground hover:bg-accent"
                      aria-label="Copy key"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setApiKey("")}
                      className="rounded p-1.5 text-muted-foreground hover:bg-accent"
                      aria-label="Clear key"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Base URL (for custom or optional override) */}
          {(needsBaseUrl || providerType !== "custom") && (
            <div className="space-y-1.5">
              <Label htmlFor="baseUrl">
                Base URL {needsBaseUrl ? <span className="text-destructive">*</span> : <span className="text-xs text-muted-foreground">(optional override)</span>}
              </Label>
              <Input
                id="baseUrl"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={needsBaseUrl ? "https://your-provider.com/v1" : "Leave empty to use default"}
              />
            </div>
          )}

          {/* Organization ID */}
          {providerType === "openai" && (
            <div className="space-y-1.5">
              <Label htmlFor="orgId">Organization ID <span className="text-xs text-muted-foreground">(optional)</span></Label>
              <Input
                id="orgId"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                placeholder="org-..."
              />
            </div>
          )}

          {/* Project ID */}
          {providerType === "openai" && (
            <div className="space-y-1.5">
              <Label htmlFor="projectId">Project ID <span className="text-xs text-muted-foreground">(optional)</span></Label>
              <Input
                id="projectId"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                placeholder="proj_..."
              />
            </div>
          )}

          {/* Test result */}
          {testResult && (
            <div
              className={cn(
                "flex items-center gap-2 rounded-lg p-3 text-sm",
                testResult.success
                  ? "bg-green-500/10 text-green-600 dark:text-green-400"
                  : "bg-destructive/10 text-destructive"
              )}
            >
              {testResult.success ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
              {testResult.message}
            </div>
          )}

          {/* Discovered Models */}
          {discoveredModels.length > 0 && (
            <div className="space-y-2">
              <Label>Discovered Models ({discoveredModels.length})</Label>
              <div className="max-h-48 overflow-y-auto scrollbar-thin rounded-lg border border-border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-secondary">
                    <tr>
                      <th className="p-2 text-left font-medium">Model</th>
                      <th className="p-2 text-center font-medium">Vision</th>
                      <th className="p-2 text-center font-medium">Tools</th>
                      <th className="p-2 text-center font-medium">Stream</th>
                      <th className="p-2 text-center font-medium">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {discoveredModels.map((m) => {
                      const c = m.capabilities || {};
                      return (
                        <tr key={m.id} className="border-t border-border">
                          <td className="p-2">{m.displayName}</td>
                          <td className="p-2 text-center">{c.vision ? "✓" : "—"}</td>
                          <td className="p-2 text-center">{c.toolCalling ? "✓" : "—"}</td>
                          <td className="p-2 text-center">{c.streaming ? "✓" : "—"}</td>
                          <td className="p-2 text-center">{c.reasoning ? "✓" : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <div className="flex gap-2 flex-1">
            <Button variant="outline" size="sm" onClick={handleTest} disabled={testing}>
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Test
            </Button>
            <Button variant="outline" size="sm" onClick={handleDiscover} disabled={discovering}>
              {discovering ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Discover
            </Button>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editProvider ? "Update" : "Save Provider"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
