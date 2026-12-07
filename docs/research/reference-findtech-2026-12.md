# findtech.dev como referência

- **Lido em:** 2026-12-07
- **O que é:** https://www.findtech.dev — agenda de eventos de tecnologia no Brasil,
  Next.js (App Router) na Vercel, autenticação Clerk.

Números que a própria home anuncia: 361 eventos, 142 organizações, 31 cidades em 12 estados.
Serve para comparar produto, não para copiar código.

## O que o site faz

- **Home** com busca e atalhos: `Explorar no mapa`, `Perto de mim`, `Todos os eventos`,
  `Online`, `Presenciais`, `Esta semana`. Depois, categorias (`ia`, `devops`, `cloud`,
  `programação`, `startups`, `dados`, `inovação`, `networking`) e um bloco "Em destaque".
- **Explorar** é a listagem com filtros; **Calendário** é uma página navegável dia a dia com
  URL própria por dia (`/calendario?date=2026-12-09`), que dá para compartilhar.
- **Página de evento**: data escrita por extenso com dia da semana ("Sábado, 26 de setembro de
  2026 às 11:00"), endereço com link `Mapa`, "Investimento: Pago", organizador, `Agenda`,
  `Inscrições` e `Compartilhar`.
- **Submissão** ("Envie seu evento") é um Google Forms externo.
- Sem feed: `/calendar.ics`, `/rss.xml` e `/feed.xml` respondem 404. O calendário deles não é
  assinável.

## Para que serve o login

É Clerk (`x-clerk-auth-status: signed-out` no HTML servido). A única coisa atrás dele é
**`/favoritos` — "Seus salvos"**: uma lista de eventos guardada por conta.

Não há submissão por conta, comentário, review nem painel de organizador em nenhuma rota
pública. Ou seja: o login existe para sincronizar favoritos entre dispositivos, e por enquanto
é só isso.

## O que vale trazer

| Ideia | Custo aqui | Comentário |
|---|---|---|
| `/calendario?data=AAAA-MM-DD` | baixo | Hoje o calendário só tem mês/semana/dia no estado da página; um dia deixa de ser linkável. É o item mais barato da lista. |
| Filtro "esta semana" | baixo | Já temos o filtro de CFP e de grátis; o parâmetro é uma janela de datas. |
| Data com dia da semana por extenso | baixo | `formatDateRange` já produz "11 a 13 de junho de 2025"; falta o dia da semana na página do evento. |
| Mapa e "perto de mim" | alto | Exige coordenadas: nosso schema tem cidade/UF/país, não lat/long. O conjunto de cidades é pequeno e fechado, então é um geocode estático, não um serviço. |
| Organizações com página própria | alto | Pede campo novo no schema, uma coleção e páginas por org. É a maior diferença de produto entre os dois sites. |

## O que não vale

- **Login para favoritos.** ADR 001 escolheu host estático e sem backend; um Clerk traria um
  vendor, um cadastro e um servidor de sessão para reproduzir o que `localStorage` faz sem
  conta. Favorito é preferência local até existir motivo forte para sincronizar.
- **Google Forms para submissão.** Já temos formulário de issue, validação de schema e PR
  gerado — o que falta ali não é a forma, é exercitar o caminho de ponta a ponta (dívida 8).
- **Calendário sem feed.** É a nossa vantagem competitiva declarada: `.ics` por evento, por
  cidade, por tema e o feed geral.

## Conclusão

O findtech.dev é uma boa referência de **navegação** — mapa, proximidade, dia linkável — e uma
referência fraca de **distribuição**, que é onde o palco é mais forte. O login deles resolve
exatamente um problema (favoritos entre dispositivos) e não é o nosso.
