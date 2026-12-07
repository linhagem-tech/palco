# Mapa de fontes, segunda passada: hackathons brasileiros com nome, data e página

Levantamento feito em 2026-12-07, somente leitura: `curl` com `-m 12`, user-agent de navegador, no máximo 4 requisições por host e 1 s entre requisições do mesmo host; nenhuma página foi renderizada em navegador, então "sem data no HTML" significa **não legível nesta leitura**, não ausência de data.
A primeira passada (`source-map-hackathons.md`) já mediu e descartou hackathonbrasil.com.br, devsdeimpacto.imasters, Devpost com `?locations[]=Brazil`, shawee.io, hackathon.com, Sympla/Even3 (0 em 2.000 URLs), Meetup por assunto, br.allhackathons.com, superhackathon.com.br — uma linha cada, sem remedir.
Duas origens de evidência aparecem marcadas: **leitura direta** (o `curl` desta máquina baixou a página) e **snippet** (o provedor de busca leu a página; a origem não respondeu daqui). Snippet nunca sustenta data na seção A.
"Futuro" é depois de 07/12/2026.

## A. Hackathons nomeados com data nos próximos 12 meses

| evento | data | formato | inscrição aberta? | onde li |
| --- | --- | --- | --- | --- |
| **Hackathon São Paulo — Hub de Inovação Climática** | 16/12/2026, 22:00Z | presencial, São Paulo (SP) | **sim** — `registration_availability: "open"` no JSON da Luma | leitura direta: `api.lu.ma/discover/get-paginated-events?query=hackathon` (`event.url` → `luma.com/07w9tnox`) |
| **CNCF Meetup Agent-a-thon — São Paulo** | 16/01/2027 | presencial, 1 tarde, estudantes, agentes de IA sobre dados ambientais de agências públicas | **sim** — "Applications open"; patrocínios fecham 19/12/2026 | leitura direta: `programearth.org/companies/hackathons` (índice com 4 eventos datados) |
| **Hack de sustentabilidade** | 16/01/2027, 13:00 local | presencial, São Paulo (SP) | **sim** — `registration_availability: "open"` | leitura direta: `api.lu.ma` (id `tmjojkc8`) |
| **Café em Código + DevCelio — Hackathon Roblox** | 29/01/2027, 12:00 local | presencial, São Paulo (SP) | **sim** — `registration_availability: "open"` | leitura direta: `api.lu.ma` (id `98wtr0a7`) |
| **Hack The Path** | 20–21/02/2027 | presencial, Grande João Pessoa (PB); dia 1 aberto, dia 2 só 100 selecionados; 18+, gratuito | **não** — FAQ: "Quando abrem as inscrições? Em janeiro de 2027" | leitura direta: `hackthepath.com.br` |
| **Hacka Água 2027** (Sicredi + Water.org) | 12–14/03/2027 | presencial, Várzea Grande (MT), 50 h de imersão após fase de mobilização e formação de equipes; gratuita | **sim** — "As inscrições já estão abertas", via `luma.com/ht2m9x4x`; JSON da Luma: `is_free: true`, `spots_remaining: 90`, `timezone: America/Cuiaba` | leitura direta: `sicredi.com.br/coop/sudoeste-mt-pa/...` + `luma.com/ht2m9x4x` |
| **Challenge Turismo Open Lab** | imersão 02–04/04/2027, com 5 lives em março/2027 | híbrido (lives + imersão presencial); prêmios R$ 5.000 / 3.000 / 2.000 | **sim** — "Inscreva sua equipe! A inscrição é gratuita" | leitura direta: `challenge-turismo.paperform.co` (cidade não escrita no formulário; "Floripa" só no nome do challenge) |
| **Harvard HSIL Hackathon 2027 — Curitiba** (FEMPAR / In.Mack) | 16–17/04/2027 | presencial, 2 dias, equipes interprofissionais, saúde + IA; tema "Building High-Value Health Systems: Leveraging AI"; 8ª edição da rede Harvard T.H. Chan | **sim** — "INSCRIÇÕES ABERTAS… INSCREVA-SE A PARTIR DE 1º DE DEZEMBRO" | leitura direta: `mackenzie.br/fempar/graduacao/hackathon` |
| **Hackathon Smart Agro — ExpoLondrina 2027** (SRP Valley) | final 16–18/04/2027 | online nas etapas + final presencial no Parque Ney Braga, Londrina (PR); 10 equipes na final | **sim** — edital recebe inscrições até **10/01/2027** (prorrogado) | leitura direta: `srpvalley.srp.com.br/noticia/hackathon-smart-agro-2027-...` (prêmio não publicado na notícia) |
| **InovaCAR** (MGI + FBDS + Enap) | inscrições 12/11/2026 → **22/01/2027** | ciclo de inovação aberta em código aberto para o Sicar/CAR; acelera até 15 soluções; R$ 990 mil em premiação | **sim**, exclusivamente pela Plataforma Desafios | leitura direta: `desafios.enap.gov.br/desafios/` (listagem SSR com "Inscrições até") |
| **Datathon Mapa das OSCs** (Ipea) | desenvolvimento 17/12/2026 → **12/01/2027**; resultado 31/01/2027 | online, dados públicos, até 30 equipes por desafio | **não** — inscrições eram 14–16/12/2026; o que segue aberto é a submissão | leitura direta: `ipea.gov.br/portal/categorias/320-datathon/16277-...` (cronograma oficial, com o erro de digitação "16/12/226" no original) |
| **Edital Rio.IA Hub 02/2026 — IA para o SUS** | inscrições 01/12/2026 → **29/01/2027** | seleção de startups, 14 vagas (4 do RJ), R$ 135.675 por startup, 7 meses até Demo Day | **sim** | leitura direta: `editais.rio-ia.instituto.ecoa.puc-rio.br` |
| **XIV Maratona SBC Mineira de Programação** | 14–15/05/2027 | presencial, Inatel, Santa Rita do Sapucaí (MG); equipes de 3, 5 h de prova — **maratona, não hackathon** | **não ainda** — "Inscrições de escolas e equipes: em breve" | leitura direta: `mineira.sbc.org.br` |

Treze eventos nomeados e datados, nove deles hackathons de fato (os quatro últimos são datathon, desafio de inovação aberta e maratona de programação — entram na agenda, mas não na prateleira "hackathon").
Três padrões que só aparecem quando se olha evento a evento: (1) **o hackathon quase nunca mora na home da empresa** — mora numa landing de edição (SRP Valley, Turismo Open Lab) ou num evento da Luma; (2) **a inscrição abre semanas antes da data** e é o único prazo publicado (10/01, 22/01, 29/01); (3) **a data que importa é a da final presencial**, não a do início das submissões — Smart Agro "acontece" em abril e "inscreve" em janeiro.

## B. Plataformas internacionais que carregam hackathon brasileiro

| plataforma | hackathons BR | formato legível | veredito |
| --- | --- | --- | --- |
| **Devpost** | 0 BR futuros (já medido: `locations[]=Brazil` quebra a query; `search=brasil` só devolve passados) | JSON não documentado `/api/hackathons` (5.387 itens, 9 por página) + JSON-LD `ItemList` de `Event`+`Hackathon` na página | **reject** como fonte BR — sem recorte por país no servidor |
| **Major League Hacking** — `mlh.io/seasons/2027/events` | **0** — a temporada 2027 abre com Toronto, London (ON), Hamilton, Isla Vista; **nenhuma ocorrência de "Brazil"** na página | HTML SSR com data (`JAN 08 - 10`) e cidade; `api.mlh.com/v4/events?season=2027` → **401 Unauthorized** | **reject** hoje — só serve se um evento BR entrar na temporada |
| **lablab.ai** | 0 na leitura; vitrine global de IA | `lablab.ai/api/events` devolve **HTML**, não JSON; listagem sem JSON-LD de evento | **reject** |
| **TAIKAI** | 0 — plataforma PT-PT, sem menção a Brasil/Latam na listagem | JSON-LD `ItemList` de hackathons **sem datas**; filtros por tema (Web3, AI, Health…) no cliente | **reject** para BR |
| **DoraHacks** | 0 visível — a página de hackathons é shell (1.030 caracteres de texto) | `/api/hackathon/list?page=1` → **404**; sem `.ics`/RSS; exploração só com JS | **reject** — não enumerável sem navegador |
| **Devfolio** | 0 na primeira página (100% Índia), mas é a **única API JSON limpa** do grupo: `api.devfolio.co/api/hackathons?page=1` → 200, `count: 2071`, `pages: 104`, 20 por página, campos `name`, `starts_at`, `ends_at`, `city`, `country`, `is_online`, `prizes`, `themes`, `status` | **JSON público, sem auth** — mas `?country=Brazil` **é ignorado** (resposta byte a byte igual); o recorte BR exigiria varrer 104 páginas | **watchlist** — formato excelente, filtro inexistente |
| **HackerEarth** | 0 — "Compete" é shell de 480 caracteres, filtros por ano/status montados no cliente | sem JSON-LD, sem API aberta | **reject** |
| **AngelHack** | 0 — site institucional (serviços, quests, bounty); nenhuma listagem datada | 1 JSON-LD de `Organization` | **reject** — vende hackathon, não publica agenda |
| **devsafar.app/hackathons/2027** (agregador) | 0 — "528 hackathons em 2027", **nenhuma ocorrência de "Brazil"** | HTML SSR com data e prêmio, agregando Unstop/Devpost/MLH | **reject** para BR — útil só como termômetro de volume global |

Nenhuma das nove tem hackathon brasileiro. O padrão é o mesmo da primeira passada: **a plataforma global indexa quem se cadastrou nela**, e o organizador brasileiro cadastra no Instagram, na Luma e na landing da edição.

## C. Fontes recorrentes que valem vigiar mesmo sem nada aberto hoje

- **`bancobrasileiro.ia.br/desafios`** — o achado da rodada: 177 desafios públicos mapeados, 147 "com dados lidos na fonte", filtros por status (*inscrições abertas* 1, *em andamento* 11), por tipo (**Hackathon 20**, **Datathon 2**, CPSI 24, prêmio 6) e por UF; cada linha traz prazo, prêmio e link para a origem, e o site marca quando o vínculo é "deduzido pelo nome". SSR, paginado em 5 páginas, sem JSON.
- **`desafios.enap.gov.br/desafios/`** — a Plataforma Desafios da Enap (Wagtail): lista os desafios de órgãos públicos com "Inscrições até DD/MM/AAAA" já no cartão. É a origem do InovaCAR. `/api/v2/` → 404: não há API pública.
- **`programearth.org/companies/hackathons`** — índice de uma série própria (São Paulo 16/01/2027, NYC 20/02/2027, DC 24/04/2027, SF Bay maio/2027), cada linha com cidade, data e "applications open". É onde o hackathon de SP aparece datado.
- **`editais.rio-ia.instituto.ecoa.puc-rio.br`** — portal de editais do Rio.IA Hub (PUC-Rio/Ecoa): inscrições com data de abertura e fechamento, vagas e valor por startup.
- **`app.portodigital.org/publico/portodigital/cadastrar/eventos`** — "Editais e chamadas" do Porto Digital, com status *Aberto* e prazo de submissão. O HackCidades Inteligentes é anunciado no site institucional (`portodigital.org/noticia/...`), não aqui.
- **`boranatech.com.br/eventos`** — 291 eventos, **31 na aba Hackathons**, com data, modalidade, UF e link "Google Calendar" (montado no cliente); conteúdo global, não só BR. O filtro `?tipo=Hackathon` não filtra no servidor.
- **`luma.com`** — continua sendo onde o hackathon BR é publicado *e* onde a inscrição acontece (Hacka Água usa `luma.com/ht2m9x4x`). Ressalva medida: **o discover não cobre tudo** — a busca `query=hackathon` devolveu 50 entradas (5 BR, 3 hackathons) e o Hacka Água, com inscrição aberta, **não estava entre elas**.
- **`sicredi.com.br`** (páginas de cooperativa regional) — publica o Hacka Água com data e link de inscrição; a notícia sai na regional, não na home nacional.
- **`srpvalley.srp.com.br`** — blog do SRP Valley: edital e prazos do Hackathon Smart Agro, por edição.
- **`hackthepath.com.br`** — landing de edição única, mas com FAQ que diz quando a inscrição abre; vale reabrir em janeiro.
- **`showrural.com.br/noticias`** — o Hackathon Show Rural Digital Coopavel é anual e a feira 2027 é 01–05/02/2027, mas a notícia lida é de 20/01/2026 e **não publica a data do hackathon de 2027**.
- **`convergechallenge.cin.ufpe.br`** — hackathon de AI Agents do CIn-UFPE/Porto Digital; a edição 2026 (07–08/11, Recife) está encerrada e a página diz "até a próxima edição".
- **`hackathonusp.xyz`** — página da 9ª edição com contador zerado (edição passada) e sem data da próxima; **HTTP 000 nesta leitura**.
- **`hackapagbank.gupy.io`** — landing do Hacka PagBank em SPA: 2.044 caracteres de texto, sem data nem status no HTML. A 9ª edição foi em setembro/2026 (snippet); nada legível sobre 2027.
- **`tokennation.com.br/hackanation`** — HackaNation, 5ª edição: **HTTP 520 nas duas leituras** (Cloudflare). "10 e 11 jun" apareceu em snippet, não na origem — por isso não está na seção A.
- **`aicommunitydays.ai/hackathon/brazil`** — devolve uma página órfã da Oracle Cloud (WAF/hospedagem), não o hackathon; a janela "01/12/2026–05/01/2027" veio de snippet. Bloqueio registrado.
- **`itau.com.br`** — **HTTP 403** na home. O hackathon do banco (Batalha de Agentes, setembro/2026) só apareceu em imprensa (`itforum.com.br`, `sejatrainee.com.br`): o site do banco não é fonte legível daqui.
- **`ibracon.com.br`** — home devolve **70 bytes** (redirecionamento vazio); a 5ª edição do Hackathon IBRACON (2027) foi anunciada em post de LinkedIn, sem data legível na origem.
- **`alertaeditais.com.br`** — agregador de editais com prazo, categoria e abrangência (usado aqui para confirmar que o Hackathon SUS encerrou em 10/06/2026). Vigiar como segunda opinião de prazo.
- **`github.com/jchahoud/BRConferences`** — README com conferências por ano (chega a 2026): 13 menções a "hack" e **todas de 2016** (Hackathon Globo, AngelHack SP, MasterCard SHIFT). Não cobre hackathon recente.
- **`eventos.lhc.net.br`** — agenda do Laboratório Hacker de Campinas: hackerspace, não hackathon (Tosconf[7] 20/03/2027, CryptoRave 2027 07–08/05/2027). Vale pelo formato, na seção D.

## D. `.ics`, RSS, JSON e JSON-LD `Event` para hackathon

- **`.ics` real, de agenda de comunidade hacker**: `eventos.lhc.net.br/feed/ics` → `text/calendar`, **7 VEVENTs** com `DTSTART` em UTC, `LOCATION` preenchido (endereço do LHC em Campinas) e `SUMMARY` do evento; irmão `eventos.lhc.net.br/feed/rss`. Único `.ics` novo desta rodada — e nenhum dos 7 é hackathon.
- **JSON sem contrato, com data e estado de inscrição**: `api.lu.ma/discover/get-paginated-events?query=hackathon` (`start_at` com `timezone`, `geo_address_info.country_code`, `is_free`, `registration_availability`, `spots_remaining`) e a página do evento da Luma, que embute os mesmos campos (`"start_at":"2027-03-12T23:00:00.000Z"`, `"spots_remaining":90`).
- **JSON público com data de início e fim**: `api.devfolio.co/api/hackathons?page=N` — 104 páginas, `starts_at`/`ends_at` em ISO UTC, `country`, `is_online`, `prizes`.
- **JSON-LD `Event` por página**: `hackbrasil.com` continua sendo o único hackathon brasileiro com `Event` completo (offset, `Place` com UF/país, `offers` em BRL); JSON-LD de listagem existe em `taikai.network` (`ItemList` sem datas) e nas páginas do `desafios.enap.gov.br` não há JSON-LD de evento.
- **Nada além disso**: nenhum `.ics` de hackathon, nenhum RSS de hackathon, nenhum JSON em `bancobrasileiro.ia.br` (só HTML paginado), `desafios.enap.gov.br/api/v2/` → 404, `api.mlh.com` → 401, `dorahacks.io/api/*` → 404, `lablab.ai/api/events` → HTML. O calendário de hackathon do site continua sendo o único feed "Brasil + futuro + categoria" que existe.

## Conclusão

Treze eventos nomeados com data futura — nove hackathons — e nenhum deles veio de plataforma: vieram de landing de edição, de blog de organizador e de um agregador cívico.
Abrir toda semana, nesta ordem: **1)** `bancobrasileiro.ia.br/desafios` (filtro Hackathon/Datathon, com prazo e prêmio declarados) — é o único lugar que junta o setor público inteiro numa página; **2)** `desafios.enap.gov.br/desafios/` (o "Inscrições até" no cartão, origem dos editais federais); **3)** `luma.com` — a busca `query=hackathon`, **mais** as páginas das orgs, porque o discover comprovadamente perde evento com inscrição aberta.
Depois disso, em rodízio mensal: `programearth.org` (hackathons datados em SP), `boranatech.com.br/eventos` (aba Hackathons) e as landings que abrem inscrição com 2–3 meses de antecedência — `srpvalley`, `sicredi`, `hackthepath`, `mackenzie/fempar`.
Não verificado: as datas de HackaNation (520), AICD Brazil (WAF), IBRACON (site vazio) e Show Rural 2027 (notícia de 2026); e nenhuma das 9 plataformas internacionais tem hackathon brasileiro — o que sustenta a decisão da primeira passada de não escrever adapter de listagem para hackathon.
