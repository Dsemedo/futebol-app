# Checklist App Store — Meu Racha

Meta: submissão até o próximo mês. Stack atual: web/PWA (Vite + React). Caminho: **Capacitor iOS** + API na Vercel.

## Semana 1 — Fundação (agora)

- [x] Checklist e plano documentados
- [x] Exclusão de conta in-app (`DELETE /api/me` + UI)
- [x] Política de privacidade pública (`/privacidade.html`)
- [x] Base Capacitor + pasta `ios/` + `VITE_API_BASE_URL` para build nativo
- [ ] Conta **Apple Developer Program** ativa (US$ 99/ano) — *você*
- [ ] Definir Bundle ID final (ex.: `app.meuracha`) e e-mail de suporte — *você*
- [ ] Criar conta **demo** aprovada para o revisor Apple (login + senha nas Review Notes)

## Semana 2 — Pacote iOS

- [ ] Mac ou CI iOS (Codemagic / GitHub Actions macos / Mac compartilhado)
- [ ] `npm run build && npx cap sync ios`
- [ ] Ícone 1024×1024 + splash nativos (`npx cap sync` / Asset Catalog)
- [ ] Testar no simulador e em iPhone real: login, sync, cronômetro, áudio, deep link `?racha=`
- [ ] Desligar service worker em build nativo (já previsto no código)
- [ ] App Store Connect: app criado, categoria Sports/Utilities, idade

## Semana 3 — Compliance e ficha

- [ ] App Privacy (nutrition labels): e-mail, nome, conteúdo do usuário
- [ ] Export compliance (HTTPS padrão / exempt, se aplicável)
- [ ] Screenshots: iPhone 6.7" e 6.1" (mínimo exigido pelo Connect)
- [ ] Descrição, subtítulo, keywords, URL de suporte + privacidade
- [ ] Review Notes: fluxo de aprovação manual + credenciais demo
- [ ] TestFlight interno (você + 1–2 testers)

## Semana 4 — Submissão e buffer

- [ ] Archive + upload (Xcode / Transporter)
- [ ] Enviar para review
- [ ] Buffer para rejeição (Guideline **4.2** ou conta): corrigir e reenviar
- [ ] Após aprovação: link da loja + monitorar crashes

## Notas de review (rascunho)

Cole no App Store Connect → App Review Information:

```
O Meu Racha organiza rachas de futebol (times, fila, placar, cronômetro) com sync ao vivo.

Contas novas ficam pendentes até o dono do app aprovar. Use a conta demo abaixo
(já aprovada) para criar e editar rachas.

Demo:
- E-mail: [PREENCHER]
- Senha: [PREENCHER]

Visitantes podem abrir um racha só com o código compartilhado (aba Código na landing),
sem login.
```

## Riscos

| Risco | Mitigação |
|-------|-----------|
| Guideline 4.2 (wrapper web) | Bundle `dist` local (não só WebView da URL); valor claro de app de campo |
| Sem Mac | CI cloud com certificados Apple |
| Review demora / rejeição | Conta demo + buffer de 1–2 semanas |

## Comandos úteis

```bash
npm run build
npx cap sync ios
npx cap open ios   # requer macOS + Xcode
```

Build de produção Capacitor precisa de `VITE_API_BASE_URL=https://seu-dominio.vercel.app` (e as `VITE_SUPABASE_*` / `VITE_PUBLIC_WEB_URL`).
