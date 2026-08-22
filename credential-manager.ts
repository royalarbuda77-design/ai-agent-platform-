/**
 * Credential Manager — server-side only
 *
 * This module handles loading and decrypting user credentials from the database.
 * It is the ONLY place where API keys are decrypted, and it runs exclusively
 * on the server. The decrypted key is never sent to the browser.
 */

import { prisma } from "@/lib/prisma";
import { decrypt } from "./crypto";
import type { ProviderConfig, ProviderType } from "./types";

/**
 * Load a decrypted ProviderConfig from the database for a given credential ID.
 * The credential must belong to the given userId (authorization check).
 */
export async function loadCredential(
  credentialId: string,
  userId: string
): Promise<ProviderConfig | null> {
  const cred = await prisma.providerCredential.findFirst({
    where: { id: credentialId, userId },
  });

  if (!cred || !cred.isEnabled) {
    return null;
  }

  let apiKey: string;
  try {
    apiKey = decrypt(cred.apiKeyEnc);
  } catch {
    console.error(`[CredentialManager] Failed to decrypt credential ${cred.id} for user ${userId}`);
    return null;
  }

  return {
    providerType: cred.providerType as ProviderType,
    apiKey,
    baseUrl: cred.baseUrl || undefined,
    organizationId: cred.organizationId || undefined,
    projectId: cred.projectId || undefined,
  };
}

/**
 * Load all credentials for a user (for model selection, auto-routing, etc.)
 */
export async function loadUserCredentials(
  userId: string
): Promise<{ credentialId: string; providerType: ProviderType; config: ProviderConfig }[]> {
  const creds = await prisma.providerCredential.findMany({
    where: { userId, isEnabled: true },
  });

  const result: { credentialId: string; providerType: ProviderType; config: ProviderConfig }[] = [];

  for (const cred of creds) {
    try {
      const apiKey = decrypt(cred.apiKeyEnc);
      result.push({
        credentialId: cred.id,
        providerType: cred.providerType as ProviderType,
        config: {
          providerType: cred.providerType as ProviderType,
          apiKey,
          baseUrl: cred.baseUrl || undefined,
          organizationId: cred.organizationId || undefined,
          projectId: cred.projectId || undefined,
        },
      });
    } catch {
      console.error(`[CredentialManager] Failed to decrypt credential ${cred.id}`);
    }
  }

  return result;
}
