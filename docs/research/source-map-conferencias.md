# Mapa de fontes: os 17 sites de conferência do findtech que o palco não tem

**Medido em:** 2026-12-07. Sonda por domínio, um por vez: `curl` com UA de navegador,
`-m 12`, no máximo um redirecionamento, uma requisição para `/`, outra para `/sitemap.xml`
e uma terceira — só quando valia — para a página do evento; ≥1 s entre requisições ao mesmo
host, e nunca mais de 3 por domínio.

**O que conta como sinal estruturado:** JSON-LD `Event` (ou subclasse, como `BusinessEvent`),
`sitemap.xml` com URL por evento, `.ics` ou RSS/Atom. Contagem e contexto de texto, sem
despejar HTML — nenhum domínio foi baixado inteiro.

**Como o veredito é decidido:** `thin adapter` só quando existe fonte machine-readable estável
e vale o parser; `manual curation` quando data e local estão em texto estável de uma página;
`ignore` quando a edição passou sem anúncio da próxima, a página sumiu ou o domínio bloqueia.

| evento | domínio | próxima edição | sinal estruturado | onde ficam data/local | veredito | custo |
|---|---|---|---|---|---|---|
| ADV 6.0 Experience | advexperience.raphaelcardosoadv.com.br | não — 18 e 19/11/2026 já passou, zero menção a 2027 | nenhum: 0 blocos JSON-LD, `/sitemap.xml` 404, sem `.ics` ou RSS | hero com contador: "18 e 19 · Novembro · 2026 — Alphaville, São Paulo", repetido num badge | `ignore` (edição encerrada, sem sinal da 7.0) | baixo, quando voltar |
| AI Summit Brasil | aisummit.ia.br | não — "Nenhuma etapa aberta ainda", 2026 todo concluído | `/sitemap.xml` com 92 URLs, todas de site (nenhuma por etapa); JSON-LD só `FAQPage`/`Organization`; sem `.ics` e sem RSS | data não existe no HTML servido: só no payload RSC de cada etapa | `ignore` até anunciarem etapa | médio (site em Next, sem URL por edição) |
| BAR 2026 / BAR 2027 | barcongress.com.br | **sim** — 31/05 a 03/06/2027 | nenhum: sitemap 404, sem JSON-LD, sem RSS | uma linha no hero: "31 de maio, 1, 2 e 3 de junho de 2027 · Universidade Feevale" | `manual curation` | baixo |
| ELAS TITAM 2026 (2 edições) | elastitam.com.br | só o genérico: seção "Atividades 2027", "de janeiro a dezembro 2027" | nenhum: sitemap 404, sem JSON-LD, sem RSS | cards da seção "Atividades": título + "de janeiro a dezembro 2027" + horário + "Local: SENAC Lapa Tito", sem data por edição | `manual curation` | alto (as datas de cada edição não são publicadas) |
| 7º Congresso de IA da PUC-SP | eventos.pucsp.br | não — o congresso não está na lista White Label; o único evento de 2027 é outro (online, 20/03/2027) | literal JS `{data, dataFim, cidade, estado, passou}` embutido no HTML, sob `EventosWhiteLabelCtrl`; resto vem de API Even3 não documentada | datas no objeto JS inline; cidade/estado em `cidade`/`estado` | `manual curation` (adaptador só se o endpoint Even3 for mapeado) | médio |
| KubeDay Brasil | events.linuxfoundation.org | não — `/kubeday-brazil/` responde 404 e o sitemap (8.814 URLs) não tem nenhuma URL do Brasil; as 8 de 2027 são de outros países | sitemap com URL por evento (sim), um bloco JSON-LD sem `Event`, sem `.ics` | nas páginas `/kubeday-*/`, quando existem; a de 2026 foi apagada | `ignore` (fonte morta para o Brasil) | médio |
| #fswk26 / #fswk27 (Fisweek) | fis.org.br | **sim**, indireto: `/events` traz "Rio Health Forum 2027, 10 a 12 de novembro, 2027" e o menu aponta `tickets.fis.org.br/fswk27` com inscrições abertas | sitemap com 545 URLs (nenhuma por evento), sem JSON-LD, sem `.ics` | cards de `/events`: `calendar_today` + "10 a 12 de novembro, 2027" e `location_on` + "Marina da Glória, Rio de Janeiro"; a data do #fswk27 não está na listagem | `manual curation` | baixo (2 eventos por ano, texto estável) |
| Festival Futuros Possíveis | futurospossiveis.casafirjan.com.br | não — 22 e 23/10/2026 encerrado; as menções a 2027 são do "Estudo Macrotendências 2027-2028" | nenhum: sitemap 404, sem JSON-LD, sem RSS | hero + bloco de passaportes; a data aparece só na prosa ("22 e 23 de outubro") | `ignore` até anunciarem 2027 | baixo |
| INOVA IA | inova.ia.br | não há 2027 — e a edição de 2026 é esta semana: 09 e 10 de dezembro | WordPress: `wp-sitemap` com 1 post, RSS de posts, sem JSON-LD `Event` | hero: "SEMINÁRIO INOVA IA 2026 - DIAS 09 E 10 DE DEZEMBRO" + "ESPM - GLÓRIA - RIO DE JANEIRO-RJ" | `manual curation` agora | baixo |
| BlockchainGov | redeblockchainbrasil.org | não existe mais: o domínio hoje é o site institucional da Rede Blockchain Brasil | nenhum: sitemap 404, sem JSON-LD, sem RSS | não há — a página do evento foi removida | `ignore` (a fonte morreu) | — |
| Databricks Meetup Rio — Data & AI | usergroups.databricks.com | por capítulo (`/rio-de-janeiro-databricks-…`), não na home | **sim**: API DRF `/api/event/` (`count: 484`, `chapter.city/state/country`) e índice de sitemaps por capítulo | no JSON: `start_date`, `end_date`, `url`, `chapter.city`; a home só tem a lista de países | `thin adapter` (é o mesmo Bevy do `gdg.ts`) | baixo-médio (trocar a constante de capítulos) |
| Vetor Norte Summit | vetornortesummit.com.br | **sim** — 12 e 13/11/2027 | **sim**: JSON-LD `BusinessEvent` (subclasse de `Event`) com `startDate`/`endDate`/`location`/`Place`/`address`; sitemap de 18 URLs | no JSON-LD e no `<title>`: "12 e 13 de Novembro · Vetor Norte de BH"; local ainda "a confirmar" | `thin adapter` | baixo |
| Dados In Rio: Dia das Bruxas | www.komuniverse.com | não — só a edição de 31/10/2026, zero menção a 2027 | lista SSR + página de evento com export "Apple Calendar (.ics)"; sitemap de 5 URLs (SPA) | linha da lista: "Dados In Rio: Dia das Bruxas \| 31 de out. de 2026 · 09:00 · Rio de Janeiro"; o detalhe usa um `<dl>` | `manual curation` (adaptador só se o volume subir) | médio |
| Oracle CloudWorld Tour SP | www.oracle.com | não verificado: `/br/` é shell JS e `/br/cloudworld/tour/` e `/cloudworld/tour/` deram 404 | nenhum observado nas 3 requisições; sitemap não consultado (orçamento estourado) | não localizado | `ignore` até existir URL | médio |
| Tech Day (Sesc) | www.sesc.com.br | não — o portal nacional só publica notícia: "Tech Day 2026" é um `post` | WordPress REST aberto, mas de `post`; sitemap index de post/page/licitações, nada de agenda | data e local não existem no portal nacional; ficam nos portais regionais | `ignore` (a fonte certa é o Sesc regional) | médio |
| Snowflake World Tour SP | www.snowflake.com | desconhecido | nenhum: 403 Cloudflare ("Just a moment...") na home, `/sitemap.xml` 404 | ilegível | `ignore` (bloqueia bot) | — |
| Explorando as possibilidades da IA | www.youtube.com | não se aplica — é um vídeo | `/watch` publica `VideoObject`, nunca `Event`; a home não tem JSON-LD; o domínio não tem sitemap de eventos | não se aplica | `ignore` | — |

## Resumo

1. **As três que eu curaria primeiro:** INOVA IA 2026 (acontece 09–10/12, sai do radar em duas semanas), BAR 2027 (31/05–03/06/2027, gratuito, uma linha no hero) e Vetor Norte Summit 2027 (JSON-LD `BusinessEvent` completo, custo quase zero).
2. **Só duas pagam adaptador:** `vetornortesummit.com.br`, o único do lote com schema.org de verdade, e `usergroups.databricks.com`, que roda no mesmo Bevy do `gdg.ts` e já responde `application/json` em `/api/event/` com o objeto `chapter` aninhado.
3. **Quatro são `ignore` porque a fonte sumiu, não porque o evento sumiu:** KubeDay Brasil (página de 2026 apagada, sitemap sem Brasil), BlockchainGov (domínio virou institucional), Festival Futuros Possíveis e ADV 6.0 (edição encerrada, nada de 2027).
4. **Três não responderam de forma útil e pedem nova sonda:** `www.snowflake.com` (403 Cloudflare), `www.oracle.com` (a URL do tour não existe em 3 tentativas) e `www.sesc.com.br` (REST só de notícias); nenhum dos três foi marcado por conteúdo, e sim pela falta dele.
5. **O resto é curadoria manual barata:** FIS (`/events`, dois eventos por ano, e a data do #fswk27 mora em `tickets.fis.org.br`), PUC-SP (literal JS da Even3) e Komuniverse (lista SSR com export `.ics`) — dos três, só o FIS tem data de 2027 publicada.
