# OmniAI — Multi-Model AI Agent Platform

A production-quality multi-model AI assistant platform. Connect your own AI provider API credentials (OpenAI, Anthropic, Google Gemini, Groq, Mistral, xAI, OpenRouter, or any OpenAI-compatible custom endpoint) and use them through one unified ChatGPT-like interface.

## Features

- **Multi-Provider Support** — OpenAI, Anthropic, Google Gemini, Groq, Mistral, xAI, OpenRouter, and custom OpenAI-compatible endpoints
- **Secure API Key Storage** — AES-256-GCM encryption at rest; keys are never sent to the browser
- **Model Discovery** — Automatically fetch available models from connected providers
- **Capability Detection** — Knows which models support vision, tool calling, streaming, reasoning
- **Real-time Streaming** — ChatGPT-style streaming responses
- **Web Search Agent** — Search the web and get cited sources (requires Serper API key)
- **Tool Calling** — Calculator and web search tools, executed server-side
- **File Upload** — PDF, TXT, DOCX, images with text extraction
- **Voice Input** — Browser speech recognition (where supported)
- **Compare Models** — Send one question to up to 4 models and compare responses
- **Auto Model Routing** — Automatically picks the best model for each question
- **Model Fallback** — Falls back to a secondary model if the primary fails
- **Dark/Light/System Theme**
- **Responsive Design** — Works from 320px to 1440px+
- **Authentication** — Email/password (bcrypt) + optional Google OAuth
- **User Data Isolation** — Every query is scoped to the authenticated user (IDOR protection)

## Quick Start (Local)

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` and set:
- `DATABASE_URL` — PostgreSQL connection string (see below)
- `NEXTAUTH_SECRET` — generate with `openssl rand -base64 32`
- `ENCRYPTION_KEY` — generate with `openssl rand -base64 32`
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — optional, only if you want Google login
- `SERPER_API_KEY` — optional, only for web search

### 3. Initialize Database

```bash
npx prisma db push
```

### 4. Run the Development Server

```bash
npm run dev
```

Open http://localhost:3000 in your browser.

## Deploy on Vercel (No Computer Needed — Mobile Friendly)

### Step 1: Create a Neon Database (Free)

1. Go to https://neon.tech in your phone browser
2. Sign up (free) with GitHub or email
3. Click "Create New Project"
4. Name it "ai-agent-platform"
5. Copy the connection string (looks like: `postgresql://user:pass@ep-xxx.neon.tech/dbname`)

### Step 2: Upload to GitHub

1. Go to https://github.com/new
2. Repository name: `ai-agent-platform`
3. Set to Public
4. Click "Create repository"
5. Click "uploading an existing file"
6. Upload all files from the project zip (unzip first on your phone or upload from a file manager)
7. Click "Commit changes"

### Step 3: Deploy on Vercel

1. Go to https://vercel.com and sign up with GitHub
2. Click "Add New" → "Project"
3. Find your `ai-agent-platform` repository and click "Import"
4. Under "Environment Variables", add these:
   - `DATABASE_URL` = your Neon connection string from Step 1
   - `NEXTAUTH_SECRET` = any random string (e.g. `my-secret-key-12345`)
   - `ENCRYPTION_KEY` = any random string (e.g. `my-encryption-key-67890`)
   - `NEXTAUTH_URL` = `https://your-project-name.vercel.app` (Vercel will show you this URL after deploy)
5. Click "Deploy"
6. Wait 2-3 minutes for the build to complete
7. If NEXTAUTH_URL wasn't set correctly, go to Project Settings → Environment Variables, add it, and redeploy

### Step 4: Run Database Migration

After the first deploy:
1. Go to your Vercel project dashboard
2. Click "Settings" → "Functions" or use the Vercel CLI
3. Or go to https://neon.tech, open your database's SQL editor, and run:
   ```sql
   -- The tables are created automatically by prisma db push
   -- But on Vercel you need to run migration manually
   ```
4. Actually, easiest way: use prisma migrate. In your GitHub repo, the postinstall script runs `prisma generate`. For the database, add a Vercel build script or run `npx prisma db push` via the Neon SQL editor.

**Simplest approach:** Use Neon's SQL editor to create tables. The Prisma schema in `prisma/schema.prisma` shows all table definitions.

## Architecture

```
User Request
    ↓
Chat API (Next.js API Route)
    ↓
AI Provider Manager
    ↓
Selected Provider Adapter (OpenAI/Anthropic/Google/Custom)
    ↓
Selected Model
    ↓
Streaming Response → Browser (SSE)
```

### Provider Adapter System

Each provider implements a common `ProviderAdapter` interface:

- `validateCredentials()` — Test if the API key works
- `listModels()` — Discover available models
- `getCapabilities()` — Get model capabilities (vision, tools, streaming, etc.)
- `streamChat()` — Stream a chat response
- `generateText()` — Generate a non-streaming response

### Security

- API keys are encrypted with AES-256-GCM before database storage
- Decrypted keys are only used server-side during AI requests
- The browser never receives decrypted API keys
- Saved keys are displayed as `sk-••••••••••••••••1234`
- Every database query is scoped to the authenticated user ID
- Passwords are hashed with bcrypt (12 rounds)

### Adding a New Provider

1. Create a new adapter in `src/lib/ai/adapters/`
2. Implement the `ProviderAdapter` interface
3. Register it in `src/lib/ai/provider-manager.ts`

That's it — the rest of the application works automatically.

## Tech Stack

- **Framework:** Next.js 14 (App Router)
- **Database:** SQLite via Prisma ORM (easily migratable to PostgreSQL)
- **Auth:** NextAuth.js (Credentials + Google OAuth)
- **Styling:** Tailwind CSS
- **Icons:** Lucide React
- **Encryption:** Node.js crypto (AES-256-GCM)
- **Language:** TypeScript

## API Routes

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/auth/signup` | Register a new user |
| POST | `/api/chat` | Stream a chat response (SSE) |
| GET | `/api/providers` | List connected providers |
| POST | `/api/providers` | Connect a new provider |
| GET | `/api/providers/[id]` | Get provider details |
| PATCH | `/api/providers/[id]` | Update provider |
| DELETE | `/api/providers/[id]` | Remove provider |
| POST | `/api/providers/test` | Test a connection |
| POST | `/api/providers/discover` | Discover models |
| GET | `/api/conversations` | List conversations |
| POST | `/api/conversations` | Create conversation |
| GET | `/api/conversations/[id]` | Get conversation with messages |
| PATCH | `/api/conversations/[id]` | Rename/archive/favorite |
| DELETE | `/api/conversations/[id]` | Delete conversation |
| GET | `/api/files` | List files |
| POST | `/api/files` | Upload a file |
| DELETE | `/api/files/[id]` | Delete a file |
| POST | `/api/search` | Web search |
| POST | `/api/compare` | Compare model responses |
| GET | `/api/settings` | Get settings |
| PUT | `/api/settings` | Update settings |

## License

MIT
