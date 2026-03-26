# Checkmate.ai 🏁

**Autonomous Testing for Vibe-Coded Apps.**

> Give it a URL. It finds the bugs.

Checkmate.ai is a zero-configuration AI testing platform powered by Claude (Anthropic). Drop in a URL, and it autonomously explores your app like a real user — catching broken flows, UI regressions, console errors, and security issues.

---

## Stack

| Layer | Tech |
|-------|------|
| Frontend | Next.js 14 (App Router), Tailwind CSS |
| Backend | FastAPI (Python 3.11+) |
| AI Brain | Anthropic Claude (claude-sonnet-4-20250514) |
| Browser Automation | Playwright |
| Database | SQLite (dev) / PostgreSQL (prod) |
| Auth | JWT (python-jose) |

---

## Quick Start

### Prerequisites
- Node.js 18+
- Python 3.11+
- An [Anthropic API key](https://console.anthropic.com/)

---

### 1. Clone & Configure

```bash
git clone <your-repo>
cd checkmate-ai
```

### 2. Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Install Playwright browsers
playwright install chromium

# Configure environment
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY
```

### 3. Frontend Setup

```bash
cd frontend

npm install

cp .env.local.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:8000
```

### 4. Run (Two Terminals)

**Terminal 1 — Backend:**
```bash
cd backend
source venv/bin/activate
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## Project Structure

```
checkmate-ai/
├── backend/
│   ├── main.py              # FastAPI app entry
│   ├── config.py            # Settings & env vars
│   ├── database.py          # SQLAlchemy setup
│   ├── models/
│   │   └── schemas.py       # DB models + Pydantic schemas
│   ├── routers/
│   │   ├── auth.py          # Login / register / JWT
│   │   ├── scan.py          # Quick scan + SSE stream
│   │   ├── projects.py      # Project CRUD
│   │   └── test_runs.py     # Test run management
│   └── agents/
│       └── checkmate_agent.py  # Claude + Playwright agent
└── frontend/
    └── src/
        ├── app/
        │   ├── page.tsx         # Landing page
        │   ├── dashboard/       # Main dashboard
        │   └── projects/[id]/   # Project detail
        ├── components/
        └── lib/
            └── api.ts           # API client
```

---

## How It Works

1. **Quick Scan** — Paste a URL. Claude analyzes structure, Playwright checks links, console errors, render time.
2. **Deep Scan** — Claude autonomously plans test scenarios, Playwright executes them, issues are logged with screenshots + reproduction steps.
3. **Custom Flows** — Write natural-language scenarios. Claude converts them to Playwright actions.
4. **CI/CD** — Trigger scans via webhook on every deploy.

---

## Environment Variables

### Backend `.env`
```
ANTHROPIC_API_KEY=sk-ant-...
SECRET_KEY=your-jwt-secret-key-change-this
DATABASE_URL=sqlite:///./checkmate.db
ENVIRONMENT=development
```

### Frontend `.env.local`
```
NEXT_PUBLIC_API_URL=http://localhost:8000
```
