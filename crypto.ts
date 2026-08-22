import crypto from "crypto";

/**
 * Encryption utility — AES-256-GCM
 *
 * Used to encrypt user API keys at rest in the database.
 * The key is derived from the ENCRYPTION_KEY environment variable.
 *
 * Format: iv:authTag:ciphertext (all hex)
 */

const ALGORITHM = "aes-256-gcm";

function getKey(): Buffer {
  const envKey = process.env.ENCRYPTION_KEY;
  if (!envKey) {
    throw new Error(
      "ENCRYPTION_KEY environment variable is not set. API keys cannot be encrypted."
    );
  }

  // Hash the env key to always get exactly 32 bytes
  return crypto.createHash("sha256").update(envKey).digest();
}

export function encrypt(plaintext: string): string {
  const key = getKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted}`;
}

export function decrypt(ciphertext: string): string {
  const key = getKey();
  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid ciphertext format");
  }

  const iv = Buffer.from(parts[0], "hex");
  const authTag = Buffer.from(parts[1], "hex");
  const encrypted = parts[2];

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encrypted, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

/**
 * Mask an API key for display — shows only the last 4 characters.
 * Example: "sk-abc123...7890" → "sk-••••••••••••••••7890"
 */
export function maskApiKey(key: string): string {
  if (!key || key.length < 8) {
    return "••••••••";
  }

  const prefix = key.slice(0, 3); // e.g. "sk-"
  const last4 = key.slice(-4);
  return `${prefix}${"•".repeat(20)}${last4}`;
}
