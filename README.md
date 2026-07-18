# Pelada

App pra organizar racha/pelada:

- cadastrar participantes
- definir quantos jogadores por time
- sortear times
- marcar quem ganhou
- subir o próximo time da fila automaticamente (vencedor fica)

## Como rodar

```bash
npm install
npm run dev
```

Build de produção:

```bash
npm run build
npm run preview
```

## Fluxo

1. Adicione os nomes dos jogadores.
2. Ajuste o tamanho do time (ex.: 5).
3. Toque em **Sortear times**.
4. Confira e toque em **Começar pelada**.
5. Ao fim de cada partida, marque o vencedor: ele fica em campo, o perdedor vai pro fim da fila e o próximo sobe.
