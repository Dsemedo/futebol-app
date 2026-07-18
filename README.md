# Pelada

App pra organizar racha/pelada:

- cadastrar participantes
- definir quantos jogadores por time
- sortear times
- marcar quem ganhou
- subir o próximo time da fila automaticamente (vencedor fica)

## Setup (Supabase + local)

1. Crie um projeto no [Supabase](https://supabase.com).
2. Em **Project Settings → Database → Connection string → URI**, copie a URL.
3. No SQL Editor, rode o conteúdo de `server/schema.sql` (ou deixe o server criar as tabelas no boot).
4. Na raiz do projeto:

```bash
cp .env.example .env
```

Edite `.env` e preencha `DATABASE_URL` e `JWT_SECRET`.

```bash
npm install
npm run dev
```

Build de produção:

```bash
npm run build
npm start
```

## Fluxo

1. Adicione os nomes dos jogadores.
2. Ajuste o tamanho do time (ex.: 5).
3. Toque em **Sortear times**.
4. Confira e toque em **Começar pelada**.
5. Ao fim de cada partida, marque o vencedor: ele fica em campo, o perdedor vai pro fim da fila e o próximo sobe.
