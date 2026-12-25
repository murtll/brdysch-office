# Brdysch Office

Teacher cabinet in the Brdysch ecosystem for managing students, manual balance top-ups, and a recurring/one-off lesson schedule with automatic balance deduction when lessons occur.

## Stack

- **Backend**: Node.js, Fastify 5, TypeBox, Kysely, PostgreSQL 17, Nodemailer
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Zustand, React Router 7, Lucide icons, Vite 6
- **Deploy**: Docker (`Dockerfile.server`, `Dockerfile.client`), Helm chart (`deploy/helm/brdysch-office`)

## Containerized Development

`docker-compose.yml` starts PostgreSQL and a single `dev` container running `pnpm run dev` with live code reload from the host (`./:/app`):

```bash
docker compose up --build
```

- Web UI (Vite): `http://localhost:5174`
- API server: `http://localhost:3001`
- PostgreSQL (from host): `postgres://postgres:postgres@localhost:5433/brdysch_office` (inside `dev`: `db:5432`)

Ports (`5174`, `3001`, `5433`) are offset so they do not conflict with `brdysch` (`5173`, `3000`, `8080`, `5432`).

To seed demo data inside the running dev container:

```bash
docker compose exec dev pnpm run seed
```

## Commands

```bash
pnpm install
pnpm run dev            # API :3000 + Vite :5173
pnpm run typecheck      # tsc client + server
pnpm test               # vitest (requires reachable PostgreSQL)
pnpm run build          # dist/client
pnpm start              # production server on :3000
pnpm run db:migrate     # apply SQL migrations
pnpm run seed           # seed demo teacher (teacher@brdysch.local / password123)
```
