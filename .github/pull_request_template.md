<!--
Portuguese or English, whichever the change was written in. Keep every heading.

The rule this template enforces: a reviewer must be able to judge the change
without running it. That means what to look at, what it looked like before, and
what the author could not verify — the last one is the part that gets forgotten
and the part that costs the most later.
-->

## O que muda

<!-- Uma frase. Se precisar de três, são três PRs. -->

## Por que

<!-- O problema que existia. Um leitor precisa entender a decisão, não o diff. -->

## Evidência

<!--
Obrigatório. Escolha o que se aplica e apague o resto. "Rodei os testes" não é
evidência de interface; screenshot não é evidência de regra de negócio.
-->

- **Antes/depois visual:** <!-- cole as imagens ou aponte para o artefato `review-shots` do run de Checks -->
  - `npm run review:shots -- --label <label>` gera a varredura em `reports/review/<label>/`
  - A varredura padrão cobre a agenda, as três formas, o selo e Hack Brasil. Para outra rota, acrescente `--route /rota/` (pode repetir).
- **Comandos e saída:**

  ```
  npm run typecheck     → 0
  npm run lint          → 0
  npm run test          → N passed
  npm run validate:events → 0 errors, N warnings
  npm run generate      → 0
  ```

- **Medição antes/depois:** <!-- números, com denominador: "0 → 58 eventos no feed", "623 acima de 55 cards → 55 acima de 55" -->

## O que não foi verificado

<!--
Obrigatório. Pode ser "nada" quando for verdade, mas escreva a frase.
Cron que nunca disparou, navegador real, fuso horário, acessibilidade, dado de
produção: o que você não testou é a primeira coisa que vai quebrar.
-->

## Dívida registrada

<!-- Findings abertos, ou "nenhuma". Não deixe descoberta só no comentário. -->
