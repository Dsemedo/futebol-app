# Meu Racha

App pra organizar racha:

- cadastrar participantes
- definir quantos jogadores por time
- sortear times
- marcar quem ganhou
- subir o próximo time da fila automaticamente (vencedor fica)

## Stack

- Frontend: Vite + React (Vercel)
- API: Express em Vercel Serverless Functions (`/api`)
- Banco + sync ao vivo: Supabase Postgres + Realtime (sem WebSocket próprio)

## Setup local

1. Crie um projeto no [Supabase](https://supabase.com).
2. **Connect → Transaction pooler** → copie a URI → `DATABASE_URL`.
3. **Project Settings → API** → `Project URL` e `anon public` → `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.
4. Gere um `JWT_SECRET` longo.
5. Na raiz:

```bash
cp .env.example .env
```

Preencha as variáveis (incluindo `APP_OWNER_EMAIL` com o seu e-mail).

```bash
npm install
npm run dev
```

Na primeira request o server cria tabelas, RLS e adiciona `rachas` à publication do Realtime (statements individuais, compatível com o Transaction pooler). Se o sync ao vivo não funcionar, rode `server/schema.sql` no SQL Editor do Supabase. Se a API responder “Banco indisponível”, confira `DATABASE_URL` (porta **6543**) e se o projeto Supabase não está pausado.

## Deploy na Vercel (grátis)

1. Importe o repo `Dsemedo/futebol-app` na Vercel.
2. Em **Settings → Environment Variables**, adicione (Production + Preview):
   - `DATABASE_URL` — Transaction pooler (porta **6543**)
   - `JWT_SECRET`
   - `APP_OWNER_EMAIL` — seu e-mail (dono do app; aceita contas)
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Deploy. O `vercel.json` já aponta o build Vite (`dist`) e as rotas `/api`.
4. Abra **https://meu-racha-dsemedos-projects.vercel.app** e teste login + racha compartilhado.

Contas novas entram **aguardando aceite**. Só o e-mail em `APP_OWNER_EMAIL` vê o painel **Contas** na home e libera quem pode criar racha. Contas antigas no banco são liberadas automaticamente na migração.

As variáveis `VITE_*` entram no **build** — se mudar depois, faça Redeploy.

## Fluxo

1. Adicione os nomes dos jogadores.
2. Ajuste o tamanho do time (ex.: 5).
3. Toque em **Sortear times**.
4. Confira e toque em **Começar racha**.
5. Ao fim de cada partida, marque o vencedor: ele fica em campo, o perdedor vai pro fim da fila e o próximo sobe.
