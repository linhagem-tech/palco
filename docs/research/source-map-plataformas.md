# Mapa de fontes: plataformas de eventos brasileiras e feeds legíveis por máquina

Levantamento feito em 2026-12-07 por subagente de pesquisa. Método: (1) listei os 13
adapters existentes em `scripts/ingest/adapters/` e li `docs/research/2026-sources.md`
para não repetir o que já está coberto; (2) sondei cada candidata com `curl` (máx. 12 s
por requisição, `robots.txt`, `sitemap*.xml`, raiz de API e uma página de listagem ou de
evento), sem navegador e sem `npm install` — a coluna "API/feed" só afirma o que respondeu
HTTP 200 com dados reais; (3) li os documentos de API que são HTML estático
(Sympla OpenAPI JSON, Ingresse, Meetup, dev.events); páginas que só renderizam no
navegador estão marcadas como tal em vez de adivinhadas. Nenhum outro arquivo do repo foi
tocado.

Os 13 adapters que já existem: agendatech, campusparty, cncf, codecon, devopsdays,
divulga, frontin, gdg, guild, luma, meetup, sessionize, sympla.

## Tabela

| plataforma | API/feed | auth | limites e termos | CFP | volume BR | veredito |
| --- | --- | --- | --- | --- | --- | --- |
| **Even3** | Sem API pública: `api.even3.com.br` não resolve DNS e `/api/...` responde 404. Legível: índice de sitemaps em `https://www.even3.com.br/sitemap2/sitemap/` (129 sitemaps; 6 de eventos futuros somam **5.068 URLs**) + `<script type="application/ld+json">` `@type: Event` em cada página (`Place`/`PostalAddress`, `offers.price` em BRL) | nenhuma para sitemap e JSON-LD | `robots.txt`: `Allow` geral, bloqueia `/documentos/`, `/streaming/`, `/public/`, `/evento/report`. Sem termos de reuso publicados na página pública → consumir só fatos + link, 1 req/s | Sim na plataforma (`/eventos-com-submissoes/computacao-e-tecnologias-da-informacao/`, `eventosubmissaoarea` no sitemap), mas a listagem é Angular/client-side e veio vazia no HTML — não é legível sem navegador | 5.068 eventos futuros de todas as áreas; filtro por palavra-chave no slug deu **979 candidatos** tech (6 requisições de sitemap). Amostra de 40 aleatórios: 1 tech → o corpus é dominado por aniversários, cursos e congressos acadêmicos | `adapter` (barato: 6 requests de sitemap + filtro de slug, depois JSON-LD só nos candidatos), com as ressalvas abaixo |
| **dev.events** | `https://dev.events/SA/BR` (página de país, HTML estável) + JSON-LD `@type: EducationEvent` por conferência com `startDate` ISO real, `image`, `description`, `url`. O RSS global `https://dev.events/rss.xml` (100 itens) **não** tem filtro de país: `/rss/BR.xml`, `/SA/BR/rss.xml` e `/SA/BR.ics` devolvem a home em HTML | nenhuma | `robots.txt`: `Allow: /` (bloqueia só `meta-externalagent` e `meta-webindexer`); RSS declara `copyright: All rights reserved, dev.events` → fatos + link, sem copiar descrição | Não: não há bloco de call for papers na página de conferência nem campo de deadline | **13 eventos futuros no Brasil** (Agile Trends 2027, GITEX AI LATAM 2027, Web Summit Rio, Kube Auto Day São Paulo, ElixirConf BR 2027, Tropical on Rails, DevOpsDays BH/Curitiba/Recife, AWS Student Community Day Itajaí, Trends SP/Gov 2027) | `adapter` |
| **Sympla** | Já coberto por `sympla.ts` (HTML `a.sympla-card` + `__NEXT_DATA__`). A API oficial existe e é pública: OpenAPI 3.1 em `https://developers.sympla.com.br/api-docs` (servers `https://api.sympla.com.br/public`) | header `s_token` (token gerado em Minha Conta > Integrações) | Sem rate limit documentado no `info.description` do contrato; termo de uso da API não publicado na página | Não | `/v1.6.0/events` "retorna uma lista paginada de eventos **do produtor autenticado**" → não serve como diretório | `reject` como descoberta (API é producer-scoped); o scrape atual continua sendo o único caminho |
| **Meetup** | Já coberto por `meetup.ts` (iCal por grupo + JSON-LD). A API oficial é GraphQL em `https://api.meetup.com/gql-ext` | OAuth 2 (Bearer; `secure.meetup.com/oauth2/authorize` + `/access`), token de membro | `meetup.com/robots.txt` bloqueia `/*?keywords=*`, `/*?location=*` e `/gql*` → busca por assunto/cidade não é permitida | Não | Só por grupo curado; já coberto | `reject` (coberto; OAuth de membro não dá diretório público) |
| **Luma** | Já coberto por `luma.ts`: `GET https://api.lu.ma/discover/get-paginated-events?place_slug=…` responde 200 sem auth | nenhuma | Não verificado além do probe de 200; adapter limita a 40 candidatos por execução | Não | coberto | `reject` (coberto) |
| **Sessionize** | Já coberto por `sessionize.ts`. Não há diretório público de eventos; `api/v2/<id>/view/...` exige id numérico do organizador | — | — | Sim, é a fonte de CFP mais confiável do repo (via lista curada `CURATED_CFP_URLS`) | coberto | `reject` (coberto) |
| **guild.host** | Já coberto por `guild.ts`: OpenAPI em `/api/openapi.json`, `GET /api/next/{guild}/events/upcoming?first=5` responde 200 sem auth | nenhuma (`OAuth` só para endereço completo) | `first` é truncado em 5 pelo provedor; 18 guilds BR descobertas via `sitemap-guilds.xml` | Não | 18 guilds já mapeadas | `reject` (coberto) |
| **Eventbrite Brasil** | `https://www.eventbrite.com.br/` responde 200, mas a API v3 exige token em toda requisição: `GET /v3/users/me/` → `401 {"error":"NO_AUTH"}` e `GET /v3/events/search/` → 404 (a busca pública não existe mais). Páginas `/d/…` devolvem 405 para `curl` (bloqueio de bot) | OAuth token privado por aplicativo | Páginas de docs (`/platform/docs/*`) respondem 200 mas são React client-side: rate limit e termos não foram lidos — **não verificado**. Bloqueio de bot ativo nas listagens | Não | Não contável sem navegador | `reject` |
| **Doity** | Sem API: `/api/eventos` → 302, `/eventos/tecnologia.json` → 404, payload RSC (`self.__next_f`) traz só o shell. O sitemap (`https://doity.com.br/sitemap.xml`, 1.725 URLs) tem **apenas páginas de listagem** `/eventos/<área>/<estado>`, nenhuma URL de evento | — | `robots.txt`: `Allow: /` + sitemap declarado | Não | A categoria `tecnologia` existe nas rotas, mas as listagens não entregam nenhum card em HTML (0 slugs de evento no HTML de `/eventos/tecnologia`) | `reject` (só com navegador headless) |
| **Ticket360** | Site 200; `sitemap.xml` com 6 URLs; `/eventos` → 404 | — | `robots.txt` 200 (text/plain), permissivo | Não | Shows, festivais e casas (Villa Country, Espaço Unimed): zero eventos de tecnologia | `reject` |
| **BluTicket** | `blueticket.com.br/eventos` renderiza "Loading..." (SPA); `robots.txt` devolve `text/html`; sem sitemap XML | — | Não verificável por HTTP puro | Não | Não contável | `reject` |
| **Ingresse** | Portal de dev em `developer.ingresse.com` documenta Event API / Access Control API / Guest List / Validation, mas a rota é `GET /v1/events/:event_id` em `<ACCESS_CONTROL_PROD_HOST>` (host privado) e `api.ingresse.com/search` → 403 | `Authorization: Bearer {token}` OAuth de parceiro | A doc declara 429 + `Retry-After` e 403 "sem permissão para o evento" → acesso por evento contratado, não por catálogo | Não | Nenhum: a API é por evento do parceiro | `reject` |
| **Konfhub** | `api.konfhub.com` → 403 em JSON; `docs.konfhub.com` é SPA ("Loading...") | chave de API (não documentada em HTML) | não verificável | Não verificado | `konfhub.com/brazil` → 404; plataforma focada na Índia | `reject` |
| **Ticketmaster** | Discovery API `https://app.ticketmaster.com/discovery/v2/events.json` → 401 sem `apikey` | apikey | Docs em `developers.ticketmaster.com` (200), mas as páginas de referência não têm conteúdo em HTML puro | Não | `ticketmaster.com.br` responde 200, porém o catálogo é música/teatro — nenhum sinal de evento de tecnologia | `reject` |
| **confs.tech** | JSON aberto no GitHub: `raw.githubusercontent.com/tech-conferences/conference-data/main/conferences/<ano>/<tópico>.json` (25 tópicos, campo `country`) | nenhuma | Repositório público; licença não checada nesta rodada — **não verificado** | Não | 2026+2027 somam **695 conferências e exatamente 1 no Brasil** (GITEX AI LATAM, São Paulo, 2027-03-16) | `reject` (cobertura BR ≈ 0) |
| **codamos.com.br** | Virou blog Astro (`sitemap-index.xml` só de artigos); `/eventos` e `/chamadas` → 404 | — | `robots.txt` permissivo | Era o diretório de CFPs BR — hoje não existe mais | 0 | `reject` |

## Medição depois do adapter pronto: o Even3 vale como fila de curadoria, não como descoberta

Rodado contra as 5.068 URLs futuras em 2026-12-07, com o adapter em produção:

- 106 slugs passavam pelo filtro de palavra-chave.
- Um veto de ruído (segurança do paciente, direito, pedra angular, Mobile Legends, rádio web,
  fisioterapia) cortou 13 — todos falsos positivos reais. Sobraram 93.
- Amostra de 18 dos 93: **3 eram eventos de comunidade dev** (um web realmente de frontend, um
  demoday de agente de IA, um workshop de IA na pesquisa). O resto era segurança do trabalho,
  CLP industrial, IA para pedagogia, energias renováveis, implantologia.

Conclusão: a fonte tem conteúdo, mas **densidade baixa** — não é fonte de descoberta como
Luma, Meetup, dev.events ou SBC. Fica como fila de curadoria: rodar em `--dry-run`, olhar a
lista e escolher, nunca `--write --source all` às cegas. O veto de ruído ficou no código porque
13 falsos positivos por rodada é ruído que o curador paga em toda execução.

## Recomendação (ranqueada)

1. **1º — `dev.events` (adapter).** 13 conferências brasileiras futuras que hoje não
   estão em nenhum dos 13 adapters (GITEX AI LATAM, Web Summit Rio, Kube Auto Day SP,
   ElixirConf BR, Tropical on Rails, Agile Trends, AWS Student Community Day Itajaí), com
   `startDate` ISO válido no JSON-LD, `robots.txt` `Allow: /` e uma requisição por
   conferência — é o adapter mais barato e o que mais preenche lacuna de conferências
   grandes, não de meetups.
2. **2º — `Even3` (adapter, com filtro de slug).** É a plataforma onde os eventos
   acadêmicos e corporativos de computação do país publicam inscrição e submissão; 6
   requisições de sitemap dão 5.068 eventos futuros e o slug carrega o nome, então o
   filtro de palavra-chave roda offline e só os ~979 candidatos (muito menos após revisão
   manual de falsos positivos como "devocional") pagam uma requisição de detalhe.
3. **Ressalvas que entram no desenho do adapter Even3:** `startDate` vem truncado em
   parte das páginas (`"2026-12-23T :00.000-03:00"`), `addressLocality` vem nulo em
   muitos casos e `addressRegion` aparece como nome do estado ("Amazonas"), não como UF —
   logo, só a data sem hora é confiável e a cidade precisa cair em `null`, como já
   acontece em `guild.ts`.
4. **Descartar Eventbrite, Doity, BluTicket, Ticket360, Ingresse, Konfhub e
   Ticketmaster:** nenhum expõe catálogo público legível — Eventbrite e Ticketmaster
   exigem token, Ingresse é por evento contratado, Doity/BluTicket/Konfhub só renderizam
   no navegador e Ticket360 não tem tecnologia no catálogo.
5. **A API oficial da Sympla não substitui o scrape:** o contrato público
   (`/v1.6.0/events`) é "eventos do produtor autenticado", então `sympla.ts` continua
   sendo o caminho — vale reavaliar só se a Sympla publicar um endpoint de catálogo.
6. **CFP continua sendo o buraco:** nenhuma fonte nova da lista entrega deadline de call
   for papers de forma legível (a listagem de submissões do Even3 é Angular, a de
   `sessionize.ts` depende de lista curada). Antes de um terceiro adapter, o ganho maior é
   ampliar `CURATED_CFP_URLS` com as conferências que os dois adapters acima passarem a
   descobrir.
