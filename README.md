# Bakbak 🎙️ — Talk to Any Webpage in Real Time

> **Bakbak** is an AI-powered voice assistant browser extension and web platform that lets you **talk directly to any webpage**. Ask questions out loud, get spoken explanations or summaries, listen in Indian regional languages, and navigate the web hands-free — without switching tabs, copy-pasting, or losing your place.

---

## ✨ Features

- 🗣️ **Real-Time Voice Conversations**: Speak out loud to ask questions, request summaries, or get explanations of whatever page you are browsing.
- 🌐 **Multilingual & Indic Language Support**: Powered by Sarvam AI to understand and speak fluently across multiple Indian languages.
- 🔍 **DOM & Page-Aware**: Automatically extracts headings, links, accessibility trees, and metadata to give the AI full situational awareness.
- 🎯 **Targeted Selection Priority**: Highlight any paragraph, code block, or equation with your mouse for focused instant explanation.
- 🧭 **Safe Browser Automation**: Can scroll pages, navigate links, and interact with safe controls — with strict guardrails preventing form submission or interaction with sensitive personal/banking data.
- 🔐 **Unified Authentication**: Sign in once on the website; the browser extension seamlessly shares your session.

---

## 🏗️ Architecture & Stack

```
bakbak-monorepo/
├── apps/
│   ├── api/             # Express 5 REST API + WebSocket Server + Drizzle ORM
│   ├── extension/       # WXT + React Manifest V3 Browser Extension
│   └── website/         # Next.js 16 + React 19 + Tailwind CSS v4 Web App
├── packages/
│   ├── api-client/      # Auto-generated typed SDK from OpenAPI spec (@hey-api/openapi-ts)
│   ├── eslint-config/   # Shared ESLint configuration
│   └── typescript-config/# Shared TypeScript configs
└── docker-compose.yml   # PostgreSQL Database setup
```

| Layer | Technology |
|---|---|
| **Monorepo** | Turborepo + Bun Workspaces |
| **Browser Extension** | WXT (Web Extension Tools) + React 19 (Manifest V3) |
| **Web Frontend** | Next.js 16 + React 19 + Tailwind CSS v4 + Radix UI |
| **Backend API** | Express 5 + `express-zod-api` + WebSocket Server |
| **Authentication** | Better Auth (Email/Password, session cookies & bearer tokens) |
| **Database & ORM** | PostgreSQL 16 + Drizzle ORM |
| **Voice & Speech AI** | Sarvam Conversational AI SDK (`sarvam-conv-ai-sdk`) |
| **Type Safety & SDK** | Hey API (OpenAPI spec → Auto-generated typed SDK) |

---

## 🚀 Quickstart & Local Setup

### 1. Prerequisites
- **[Bun](https://bun.sh)** (v1.1+)
- **[Node.js](https://nodejs.org)** (v20+)
- **[Docker Desktop](https://www.docker.com/products/docker-desktop/)** (for PostgreSQL)

---

### 2. Clone & Install Dependencies

```bash
git clone https://github.com/YOUR_USERNAME/bakbak-monorepo.git
cd bakbak-monorepo

bun install
```

---

### 3. Start PostgreSQL Database

Launch the local PostgreSQL database using Docker Compose:

```bash
docker compose up -d
```

---

### 4. Configure Environment Variables

#### Backend API (`apps/api/.env`)
Create `apps/api/.env` with your database and Sarvam AI credentials:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bakbak
BETTER_AUTH_SECRET=your_random_32_character_secret
BETTER_AUTH_URL=http://localhost:3000
TRUSTED_ORIGINS=http://localhost:3000,http://localhost:3001
WEB_APP_URL=http://localhost:3001
APP_NAME=Bakbak

SARVAM_TOOL_SECRET=your_random_tool_secret
ANALYTICS_HASH_SECRET=your_random_analytics_secret

# Sarvam AI Credentials (from https://dashboard.sarvam.ai)
SARVAM_API_KEY=sk_xxxx
SARVAM_CONVERSATIONS_API_KEY=sk_samvaad_xxxx
SARVAM_VOICE_AGENT_ID=your-agent-id
SARVAM_ORG_ID=your-org-id
SARVAM_WORKSPACE_ID=your-workspace-id
```

#### Web Application (`apps/website/.env`)
```env
API_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:3000
```

#### Browser Extension (`apps/extension/.env`)
```env
WXT_API_URL=http://localhost:3000
WXT_WEB_URL=http://localhost:3001
```

---

### 5. Run Database Migrations

```bash
bun run db:generate
bun run db:migrate
```

---

### 6. Build Packages & SDK

```bash
bun run build
```

---

### 7. Start Development Servers

```bash
bun run dev
```

- **🌐 Web App**: [http://localhost:3001](http://localhost:3001)
- **🔌 API Server & Interactive Docs**: [http://localhost:3000/docs](http://localhost:3000/docs)
- **🧩 Extension Dev Server**: [http://localhost:3002](http://localhost:3002)

---

## 🧩 Installing the Browser Extension

1. Open Google Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** (top-left button).
4. Select the directory:
   ```
   path/to/bakbak-monorepo/apps/extension/.output/chrome-mv3
   ```
5. Pin the **Bakbak** extension to your toolbar.
6. Open [http://localhost:3001/signup](http://localhost:3001/signup) to create your account.
7. Open any webpage, click **Bakbak**, and start talking!

---

## 🛠️ Monorepo Scripts & Commands

```bash
bun run dev                # Start all apps in dev mode
bun run build              # Build all apps & generate OpenAPI client SDK
bun run test               # Run all test suites
bun --filter api test      # Run backend API Vitest suite
bun run db:generate        # Generate Drizzle migrations from schema changes
bun run db:migrate         # Apply pending PostgreSQL migrations
bun run db:studio          # Open Drizzle Studio database UI
bun --filter api generate-spec                 # Regenerate OpenAPI JSON spec
bun --filter @repo/api-client generate-client  # Regenerate typed SDK from OpenAPI spec
```

---

## 🛡️ Security & Privacy Guardrails

- **Zero Interaction on Sensitive Forms**: Automatically identifies financial, banking, government, and identity portals (e.g. Aadhaar, PAN, Netbanking) and disables automated form interaction.
- **Microphone Privacy**: The microphone opens strictly after the user explicitly triggers a conversation, and disconnects the moment the session ends.
- **Action Auditing**: Every browser interaction (scrolls, clicks, navigation) is recorded directly in the panel transcript.

---

## 📄 License

MIT License. Built with ❤️.
