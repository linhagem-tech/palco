# Dívidas conhecidas

Coisas que sabemos estar erradas ou incompletas e que decidimos **não** resolver agora. Cada
entrada diz o sintoma, a evidência e o que a fecharia. Dívida documentada não é dívida
esquecida; dívida sem registro é a que volta como surpresa.

Atualizado em 2026-12-07.

## Conteúdo

### 1. Um evento pode entrar duas vezes com o nome expandido

O dedupe compara nomes normalizados, e a normalização não sabe que "TDCX" e "TDC Experience"
são a mesma marca. "TDCX Porto Alegre" e "TDC Experience Porto Alegre" ficam como eventos
distintos.

**Evidência:** `scripts/duplicate-signals.ts`, regra `looksLikeSameEdition`. O par está no
arquivo e passou pelo validador sem aviso.

**O que fecharia:** um dicionário de abreviações por marca (TDCX → TDC Experience, CPBR →
Campus Party Brasil) consultado antes da comparação. Sem dicionário, a regra de palavras em
comum volta a fundir eventos diferentes, que foi o que ela já fez uma vez.

### 2. A categoria vinda do Sympla é poluída

O Sympla publica uma categoria por evento, escolhida pelo organizador, e ela entra como sinal.
O resultado é categoria de tecnologia em evento de tecnologia e categoria genérica em evento
que não é da área.

**Evidência:** de 143 eventos com fonte Sympla, 54 continuam em `community` e 56 ficaram em
`ai` por inferência.

**O que fecharia:** tratar categoria de agregador como sinal fraco, do mesmo jeito que o host
é tratado hoje: só decide quando o nome concorda.

### 3. Dois KCDs declaram país errado

Dois eventos do KCD vêm com `addressCountry: US` publicado errado pelo próprio organizador, e
o adaptador copia o que a fonte diz.

**Evidência:** os campos `country` dos dois registros, conferidos contra a cidade brasileira no
mesmo objeto.

**O que fecharia:** uma checagem de coerência entre `country` e a UF: cidade brasileira com
`country` diferente de `BR` é contradição, não dado.

### 4. Imagens: resolvido para os novos, bônus para o acervo velho

As imagens eram hotlink, e o banner do Python Brasil 2025 já morreu uma vez, deixando o card
sem capa.

**Resolvido em 2026-12-02.** `scripts/mirror-images.ts` baixa cada imagem para
`public/img/events/`, com nome derivado do hash do conteúdo, e guarda a URL do organizador em
`image.origin`. 209 das 210 imagens existentes estão locais, em 196 arquivos, 16,9 MB no total,
contra os 65 MB que uma cópia no tamanho original custaria. O espelhamento passou a fazer parte
da escrita: `runIngest --write` espelha o que acabou de gravar e o caminho de submissão por
issue espelha antes de abrir o PR, então a dívida não se reconstrói.

**O que continua de fora, de propósito:** 1.013 eventos não têm imagem nenhuma, e achar imagem
para eles é busca por evento, não script. Decisão do operador: imagem é requisito para evento
novo e bônus para o acervo antigo. Uma imagem de 1,7 MB ficou remota por estourar o teto de
1,5 MB do script.

## Ingestão

### 5. `--since` só é respeitado pelo GDG

O `run.ts` aceita `--since YYYY-MM-DD`, mas só o adaptador do GDG filtra antes de pedir os
detalhes. Nos outros, a janela é aplicada depois, quando o custo já foi pago.

**O que fecharia:** cada adaptador que pagina detalhes ler a opção. O contrato já existe em
`AdapterOptions`.

### 6. Adaptador do guild.host perde evento presencial sem cidade

A API pública do guild.host só devolve o endereço com token OAuth, então eventos presenciais
chegam com `city: null` e o schema os recusa.

**Decisão de 2026-12-02:** "cidade a confirmar" é aceitável. Falta implementar: permitir
`city: null` em evento presencial e exibir "cidade a confirmar" na página em vez de esconder o
local.

## Operação

### 8. Os dois workflows de issue falhavam em todo push, sem job nenhum

`.github/workflows/apply-issue-edit.yml` e `apply-new-event.yml` só escutam `issues: opened`,
mas o GitHub criava uma execução **falha com zero jobs** a cada push na branch. O `Checks` passa;
essas duas apareciam vermelhas. E, por baixo, nunca rodaram de verdade: nenhuma issue real as
disparou.

**Causa, encontrada em 2026-12-07:** o job declarava `WORK: ${{ runner.temp }}` no `env` do job,
mas o contexto `runner` não existe ali — só dentro de um passo. O GitHub recusa o arquivo
inteiro na validação, e a recusa vira aquela execução falha sem job. `actionlint` 1.7.7 (agora
instalado nesta máquina) não pega esse caso: ele valida expressão, não disponibilidade de
contexto por chave.

**Evidência:** a anotação da execução `47032218773` —
*Invalid workflow file: .github/workflows/apply-new-event.yml#L1 (Line: 56, Col: 13): Unrecognized
named-value: 'runner'. Located at position 1 within expression: runner.temp*. Corrigido em
`331dea6` (`fix(ci): the workflows GitHub was silently refusing`), que trocou `$WORK` por
`$RUNNER_TEMP`. Nenhum push em `main` desde então gerou execução fantasma.

**O que continua aberto:** os dois nunca processaram uma issue de verdade. O caminho —
permissão, validação, branch, PR — é código não exercitado. Abrir uma issue de teste com a label
`event` e ver o PR nascer é o único jeito de fechar isso, e ele suja o repositório público, então
é decisão do operador.


### 7. A passada semanal de verificação não tem histórico

`verify.yml` roda toda semana e falha quando a página do organizador discorda do arquivo, mas o
resultado só existe no log da execução. Não há série temporal: não dá para ver que um evento
mudou de data três vezes, nem que uma página morreu há um mês.

**O que fecharia:** commitar o relatório em `docs/review/verification-<data>.md` a cada rodada,
como já é feito à mão, ou guardar o histórico como artefato com retenção explícita.

**Agravante, 2026-12-07:** a rotina nunca rodou. `gh api .../workflows/verify.yml/runs` devolve
`total_count: 0`, e o cron é segunda às 09:10 UTC — a primeira segunda depois do merge, hoje,
passou sem execução. Enquanto isso não for explicado, "semanal" é uma promessa, não um fato.

### 9. "Hoje" no calendário é o dia UTC, não o dia de quem lê

`app/pages/calendario.vue` monta `todayIso` com `now.toISOString()`, que é o dia em UTC. Das 21h
à meia-noite em São Paulo o calendário destaca o dia seguinte como "hoje".

**O que fecharia:** derivar o dia local do leitor para o destaque, mantendo o mesmo dia nas duas
pontas do render (o HTML pré-renderizado usa o fuso do runner) para não quebrar a hidratação.

### 10. Janela de CFP ou de ingressos com uma data só nunca está aberta

`isWindowActive` exige `startDate` e `endDate`; o comentário logo acima dela promete que
"`c4p.endDate` sozinho significa até". Conteúdo atual sempre manda as duas datas, então o caso
está latente: a primeira submissão com só prazo final publica um evento cujo CFP nunca aparece
como aberto.

**O que fecharia:** tratar ponta ausente como aberta (`-Infinity` / `+Infinity`) e testar as duas
pontas.

### 11. zod 3 não tem patch, e a correção espera @nuxt/content 4

O alerta de severidade alta no zod ("exhaust memory while validating oversized constrained
collections") só tem correção em **4.6.6**. `@nuxt/content` 3.17 depende de `zod ^3.25.76`, e
3.25.76 é a última 3.25 — não existe 3.x corrigido. Qualquer caminho de upgrade que o npm
calcula aqui **rebaixa** `@nuxt/content` de 3.17 para 2.13, e é por isso que o job de update do
Dependabot falhava.

**Exposição real:** o site é estático e o zod roda no build, sobre os nossos próprios arquivos.
O único caminho com entrada externa é o workflow de issue, que só age para autor com permissão
de escrita — quem já pode alterar o repositório.

**O que fecharia:** `@nuxt/content` 4 (ou um patch 3.x). Até lá o alerta fica dispensado com
motivo registrado, e os outros quatro do mesmo lote (`ws`, `tar`, `minimatch`,
`postcss-selector-parser`) foram fechados com `overrides` no `package.json`, porque também não
tinham caminho sem rebaixar dependência.
