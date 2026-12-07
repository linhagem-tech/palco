# Mapa de fontes: os sites de conferência que o findtech lista e nós não

- **Medido em:** 2026-12-07
- **De onde veio:** as 274 páginas `/eventos/*` do sitemap do findtech.dev, os links
  externos de cada uma, e uma sonda por domínio (`/`, `/sitemap.xml`, JSON-LD, `.ics`).
- **Por que:** descobrir se o que falta ao palco é *fonte* ou *colheita*.

## O número que resume tudo

| | palco | findtech |
|---|---|---|
| arquivo total | 1223 eventos | — |
| agenda futura | **34** | **274 páginas** (361 anunciados) |
| casamento por nome com a nossa agenda futura | — | **6 de 274** |

O casamento é aproximado (nome normalizado, sem acento e pontuação) e parte das páginas
deles é de evento passado; serve como ordem de grandeza, não como censo.

## Não faltam fontes. Falta colheita.

Os domínios externos das páginas deles, contados:

| host | páginas | adaptador aqui |
|---|---|---|
| luma.com | 115 | `scripts/ingest/adapters/luma.ts` |
| meetup.com | 58 | `adapters/meetup.ts` |
| sympla.com.br | 37 | `adapters/sympla.ts` |
| eventos.codecon.dev | 12 | `adapters/codecon.ts` |
| gdg.community.dev | 6 | `adapters/gdg.ts` |
| devopsdays.org | 3 | `adapters/devopsdays.ts` |
| community2.cncf.io | 1 | `adapters/cncf.ts` |

São 13 adaptadores em `scripts/ingest/adapters/` e **nenhum workflow que os rode**. Não existe
`npm run ingest`, e `.github/workflows/` tem cinco arquivos: `checks`, `deploy`, `verify`, e os
dois de issue. Colher hoje é rodar à mão:

```
jiti scripts/ingest/run.ts --source all --dry-run
```

O ADR 003 já decidiu o desenho — rodada idempotente que abre PR de revisão —, mas o workflow que
fecha o ciclo nunca foi escrito. É a explicação mais provável para 34 futuros contra 274.
Somam-se a isso a dívida 5 (`--since` só é respeitado pelo GDG) e os filtros de curadoria.

## Os sites de conferência que eles têm e nós não

38 páginas deles apontam para o site oficial do evento; **21 já temos**, **17 não**. Sinal
estruturado = o que dá para ler sem escrever parser sob medida.

| evento sem registro aqui | domínio | sinal | custo |
|---|---|---|---|
| ADV 6.0 Experience | advexperience.raphaelcardosoadv.com.br | nenhum | manual |
| AI Summit Brasil 2026 | aisummit.ia.br | sitemap | manual |
| BAR 2026 - Congresso de IA | barcongress.com.br | nenhum | manual |
| ELAS TITAM 2026 (2 edições) | elastitam.com.br | nenhum | manual |
| 7º Congresso de IA da PUC-SP | eventos.pucsp.br | nenhum | manual |
| KubeDay Brasil 2026 | events.linuxfoundation.org | sitemap | manual (LF tem API paga) |
| #fswk26 (Fisweek 2026) | fis.org.br | sitemap | manual |
| Festiva Futuros Possíveis 2026 | futurospossiveis.casafirjan.com.br | nenhum | manual |
| INOVA IA 2026 | inova.ia.br | nenhum | manual |
| BlockchainGov 2026 | redeblockchainbrasil.org | nenhum | manual |
| Databricks Meetup Rio — Data & AI | usergroups.databricks.com | sitemap | manual |
| Vetor Norte Summit 2026 | vetornortesummit.com.br | sitemap | manual |
| Dados In Rio: Dia das Bruxas | www.komuniverse.com | sitemap | manual |
| Oracle CloudWorld Tour SP 2026 | www.oracle.com | sitemap | manual |
| Tech Day (Sesc) | www.sesc.com.br | sitemap | manual |
| Snowflake World Tour SP 2026 | www.snowflake.com | bloqueia bot | manual |
| Explorando as possibilidades da IA | www.youtube.com | vídeo, não evento | ignorar |

Dos 21 que já temos, só 4 publicam JSON-LD `Event` (`cybersecuritysummit.com.br`,
`dssbr.com.br`, `experience2026.aibrasil.ai`, `www.futurecom.com.br`). Ou seja: site oficial de
conferência, aqui, é quase sempre **curadoria manual**, não adaptador. Adaptador vale para
agregador (Luma, Meetup, Sympla, Codecon, GDG, CNCF, devopsdays) e para quem publica CFP em
Sessionize.

## Mapas que continuam este documento

Este arquivo mede o que o findtech lista. Três levantamentos fecharam o mapa das fontes:

- `source-map-conferencias.md` — as 17 conferências delas que não temos, com próxima edição,
  sinal estruturado e veredito; só duas pagam adaptador (`vetornortesummit.com.br` e o
  `usergroups.databricks.com`, que é o mesmo Bevy do `gdg.ts`).
- `source-map-plataformas.md` — API ou feed de 16 plataformas; recomenda `dev.events`
  (JSON-LD `EducationEvent`, 13 conferências BR futuras) e `Even3` (5.068 eventos futuros via
  sitemap, 979 candidatos tech, JSON-LD por página); descarta Eventbrite, Doity, BluTicket,
  Ticket360, Ingresse, Konfhub e Ticketmaster por não exporem catálogo legível.
- `source-map-calendarios.md` — sites e calendários comunitários; `feed` para dev.events,
  devopsdays (YAML com offset), SBC (API do The Events Calendar, 15 eventos de 2027) e
  Meetup por grupo (`.ics`); o resto é watchlist de curadoria.

O que nenhum deles tem: `.ics` por evento com fuso e `LOCATION` completo, RSS recortado por
país, e um vocabulário comum de status/taxonomia. É onde o palco é melhor que todas as fontes
que ele consome.

## O que fazer com isto

1. **Workflow de colheita semanal que abre PR** (`run.ts --source all --write` numa branch,
   PR para `main`). É o item que transforma 13 adaptadores em cobertura, e o único que mexe no
   número de 34 futuros.
2. **Cobertura por fonte, não por volume:** rodar cada adaptador em `--dry-run` e comparar o que
   ele vê com o que entra. Luma e Meetup são 173 das 240 páginas ausentes.
3. **Lista de conferências para curadoria manual:** as 16 acima entram por issue/PR; nenhuma
   delas pagaria o custo de um parser próprio.
4. **Não** copiar o modelo deles de listar tudo: a nossa vantagem declarada é o filtro e a
   proveniência, e 274 páginas sem `.ics` nem fonte citada não é para onde ir.
