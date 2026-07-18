# Pelada

App pra organizar racha/pelada:

- cadastrar participantes
- definir quantos jogadores por time
- sortear times
- marcar quem ganhou
- subir o próximo time da fila automaticamente (vencedor fica)

## Setup local (Supabase)

1. Crie um projeto no [Supabase](https://supabase.com).
2. No dashboard, clique em **Connect** → **Session pooler** → copie a URI.
3. Na raiz do projeto:

```bash
cp .env.example .env
```

Edite `.env` e preencha `DATABASE_URL` e `JWT_SECRET`.

```bash
npm install
npm run dev
```

Build de produção (mesmo fluxo do Railway):

```bash
npm run build
npm start
```

## Deploy no Railway

Este app é **Node completo** (Express + WebSocket + frontend). Não use só a Vercel — o backend não roda lá.

1. Crie conta em [railway.app](https://railway.app) e faça login com GitHub.
2. **New Project** → **Deploy from GitHub repo** → `Dsemedo/futebol-app`.
3. Em **Variables**, adicione as mesmas do `.env` local:
   - `DATABASE_URL` — connection string do Supabase (Session pooler)
   - `JWT_SECRET` — o mesmo segredo do local (ou um novo, forte)
4. Railway define `PORT` automaticamente. O `railway.toml` já configura build (`npm run build`), start (`npm start`) e healthcheck (`/api/health`).
5. Em **Settings → Networking → Generate Domain**, gere a URL pública (ex.: `https://futebol-app-production.up.railway.app`).
6. Abra a URL: login, criar racha e sync ao vivo devem funcionar.

Redeploy automático: cada push na `main` dispara um novo deploy.

## Fluxo

1. Adicione os nomes dos jogadores.
2. Ajuste o tamanho do time (ex.: 5).
3. Toque em **Sortear times**.
4. Confira e toque em **Começar pelada**.
5. Ao fim de cada partida, marque o vencedor: ele fica em campo, o perdedor vai pro fim da fila e o próximo sobe.
