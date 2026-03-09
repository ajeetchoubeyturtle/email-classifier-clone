# LibreDesk

A modern customer support desk application built with Node.js, React, PostgreSQL, and Redis.

## Features

- **Conversations**: Multi-channel inbox management with real-time updates
- **Email Integration**: Full SMTP/IMAP support for sending and receiving emails
- **AI Assist**: Connect your own AI model for reply suggestions, summarization, tone adjustment
- **Contacts Management**: Contact profiles, notes, channels, custom attributes
- **Teams & Agents**: Team-based assignment, role-based access control (RBAC)
- **Automation Rules**: Trigger-based automation with conditions and actions
- **Macros**: Reusable action sequences for common tasks
- **Custom Views**: Save filtered conversation views
- **Tags & Custom Attributes**: Flexible categorization and metadata
- **Webhooks**: Event-driven HTTP callbacks
- **OIDC/SSO**: Single sign-on via OpenID Connect
- **Real-time**: WebSocket-powered live updates
- **Email Templates**: Customizable outgoing email templates

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js, Express.js |
| Database | PostgreSQL 17 (via Knex.js) |
| Cache/Queue | Redis 7, BullMQ |
| WebSocket | Socket.IO |
| Frontend | React 18, Vite, Tailwind CSS, shadcn/ui |
| Editor | TipTap |
| Auth | Session-based + OIDC SSO |

## Quick Start

### Prerequisites
- Node.js 20+
- PostgreSQL 17+
- Redis 7+

### Development

```bash
# Clone and install
git clone <repo>
cd libredesk
npm install
cd server && npm install && cd ..
cd client && npm install && cd ..

# Copy and configure env
cp .env.example .env
# Edit .env with your database and Redis credentials

# Run migrations and seed
npm run migrate
npm run seed

# Start development servers
npm run dev
```

The server runs on `http://localhost:9000` and the client on `http://localhost:5173`.

**Default login**: `admin@libredesk.local` / `admin123`

### Docker

```bash
# Build and start all services
docker-compose up -d

# Run migrations
docker-compose exec app node server/src/database/migrate.js

# Seed initial data
docker-compose exec app node server/src/database/seed.js
```

Access the app at `http://localhost:9000`.

## Project Structure

```
├── server/
│   ├── src/
│   │   ├── config/          # Logger, Redis config
│   │   ├── database/        # Knex connection, migrations, seeds
│   │   ├── middleware/       # Auth, CSRF, session, error handler
│   │   ├── routes/           # API route handlers
│   │   ├── services/         # Email service
│   │   ├── utils/            # Crypto, response helpers
│   │   ├── websocket/        # Socket.IO hub
│   │   ├── workers/          # BullMQ background workers
│   │   ├── app.js            # Express app setup
│   │   └── index.js          # Entry point
│   └── package.json
├── client/
│   ├── src/
│   │   ├── components/       # UI components, layout, conversations
│   │   ├── pages/            # Route pages
│   │   ├── stores/           # Zustand stores
│   │   └── lib/              # API client, socket, utils
│   └── package.json
├── docker-compose.yml
├── Dockerfile
└── package.json
```

## Environment Variables

See `.env.example` for all configuration options.

## AI Integration

LibreDesk connects to your own AI model server. Configure the endpoint in Settings → AI or via environment variables:

```
AI_MODEL_ENDPOINT=http://your-server:8080/v1/chat/completions
AI_MODEL_API_KEY=your-key
AI_RESPONSE_FORMAT=openai  # openai | huggingface | generic
```

Supported features: Rephrase, Summarize, Expand, Fix Grammar, Change Tone (formal/friendly).

## License

MIT
