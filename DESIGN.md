# DESIGN.md — Prontuário Livre

Regras de interface do Prontuário Livre. Vale para qualquer mudança de tela. Quando o código e este arquivo divergirem, siga este arquivo e atualize o código, ou proponha a mudança aqui no mesmo PR.

## 1. Para quem e para quê

- **Quem usa:** psicólogas e psicólogos em consultório, no celular durante ou logo depois da sessão, e no computador para rever o caso.
- **O que precisa ser rápido:** registrar a sessão, a menstruação ou o humor do dia em menos de 1 minuto, e ver de relance a fase de hoje, o risco e o plano da última sessão.
- **Tom visual:** sóbrio, de papel clínico. Fundo quente, uma cor de destaque, e cor forte só onde tem significado (fase, risco, alergia). Nada de gradiente, sombra decorativa, emoji como ícone ou ilustração.

## 2. Regras clínicas de interface

1. **Sinalizar, não diagnosticar.** Todo sinal aparece como "para avaliar", sem termo diagnóstico afirmativo. Escreva "Para avaliar: TDPM ou piora pré-menstrual de outro quadro", e não "Paciente tem TDPM".
2. **Estimada × prevista.** A fase de um dia que já passou, quando não há confirmação, é **estimada**. A fase de um dia futuro é **prevista**. A confirmada (registrada) não leva qualificador. Visual: confirmada em cor cheia, estimada em tom claro, prevista com contorno tracejado ou hachura.
3. **Nunca inventar número.** Sem dado suficiente, mostrar "—" ou "poucos dados", e nunca um padrão (por exemplo, a mediana de 28 dias sem ciclo válido).
4. **Fases só quando se aplicam.** Só com ciclo ativo e sem contracepção hormonal, gestação, menopausa ou "não se aplica". Fora disso, nada de fases, média por fase ou duração de ciclos.
5. **Risco sempre visível.** Um alerta de risco fixado aparece no topo da paciente, em todas as abas, com o texto "Risco:" (não só a cor), fundo `--risco-fundo` e borda esquerda em `--perigo`. Os alertas de risco vêm antes dos outros.
6. **Alergia com gravidade.** O selo do cabeçalho mostra a gravidade quando houver ("Alergia grave: Dipirona").
7. **Registro restrito separado.** O que é restrito (CFP) leva a marca "Só para você, não entra no prontuário da paciente" e fica visualmente separado da evolução.
8. **Nome social primeiro.** Exibir o nome social, com o nome civil em texto secundário. Pronomes ao lado do nome.
9. **Ações destrutivas** (excluir, encerrar acompanhamento, apagar cofre) sempre pedem confirmação, usam o verbo exato ("Excluir medicação") e ficam a pelo menos 8 px de qualquer outra ação.
10. **Gráfico nunca é a única forma.** Todo gráfico tem "Ver tabela" ou um texto equivalente, e cor nunca é o único meio de distinguir algo: use também texto, inicial, padrão ou posição.

## 3. Tokens

### Cores (modo claro / escuro)

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--fundo` | `#f6f5f2` | `#121212` | fundo da página |
| `--superficie` | `#ffffff` | `#1c1c1c` | cartões, campos |
| `--texto` | `#191919` | `#efefef` | texto principal |
| `--texto-fraco` | `#666666` (5,7:1) | `#9c9c9c` | texto secundário. Nunca mais claro que isso |
| `--borda` | `#dedbd4` | `#343434` | borda de cartão (decorativa) |
| `--borda-campo` | `#8a857c` (3,7:1) | `#757575` (3,7:1) | **novo**: contorno de input, select, textarea, checkbox |
| `--primaria` | `#2c5f8a` | `#6aa5d8` | ação principal, foco, aba ativa |
| `--perigo` | `#b42318` | `#f07167` | risco, erro, excluir |
| `--aviso` | `#8a5a00` | `#e0a440` | **novo**: avisos que não são erro (armazenamento, sync desligada) |
| `--ok` | `#006c10` | `#5bd16d` | sucesso |
| `--risco-fundo` | `#fdecea` | `#3a1d1b` | fundo de alerta e selo de risco |
| `--alergia-fundo` | `#fff3e0` | `#3a2c14` | fundo do selo de alergia |
| `--alergia-borda` | `#b86e00` | `#e0a440` | **novo**: borda do selo de alergia |

### Cores de fase

Cada fase tem um **preenchimento** (área grande, como a barra ou a faixa do ciclo) e um **traço** (borda, faixa fina, contorno, marca de 1 a 8 px). O traço tem pelo menos 3:1 sobre o branco e sobre o fundo (WCAG 1.4.11).

| Fase | Preenchimento claro | Traço claro | Escuro (os dois) |
|---|---|---|---|
| Menstrual | `#257de0` | `#257de0` | `#338ced` |
| Folicular | `#f47230` | `#f25e13` | `#e76624` |
| Ovulatória | `#00b894` | `#00a182` | `#00a888` |
| Lútea inicial | `#f2a600` | `#bc8100` | `#d28e05` |
| Pré-menstrual | `#ee7fac` | `#e95b95` | `#e24d8b` |
| Indeterminada | `#b8b8b8` | `#8e8e8e` | `#7a7a7a` |

A ordem das cores segue a ordem do ciclo. Na simulação de Machado (2009), a menor distância entre duas fases da paleta padrão é baixa na deuteranopia (ΔE ≈ 6), por isso existem as paletas alternativas da seção 5.1; os nomes das fases sempre aparecem escritos. Não troque uma cor isolada: mude o conjunto e valide de novo. A intensidade (0 a 3) usa `--intensidade` (`#6a4ce2` / `#9887ef`) em 4 passos de luminância bem separados, conferidos nos dois modos. Não reaproveite o roxo da intensidade com outro sentido.

### Tipografia

- Família: `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`. Números em tabelas e gráficos com `font-variant-numeric: tabular-nums`.
- **Base:** `:root { font-size: 100% }`, que respeita o tamanho escolhido no navegador. Nunca use px fixo na raiz.
- Campos: `font-size: max(16px, 1rem)` (o mínimo de 16 px evita o zoom do Safari no iPhone).
- Escala (rem): 0,8125 (legenda, mínimo absoluto) · 0,875 (secundário) · 1 (corpo) · 1,125 (h3) · 1,35 (h2) · 1,6 (h1, nome da paciente).
- Texto de SVG: entre 11 e 14 px na tela. Se o SVG escala com a largura, limite a largura ou compense a fonte.
- Altura de linha: 1,45 no corpo e 1,2 nos títulos.

### Espaço, raio e elevação

- Base de 4 px: 4 · 8 · 12 · 16 · 24 · 32 · 48.
- Raios: 8 px (controles) · 12 px (cartões) · 999 px (selos e chips).
- Sem sombras, exceto no balão do gráfico e em diálogos.
- Evite cartão dentro de cartão. Abaixo de 600 px, nunca use moldura dupla.

## 4. Pontos de quebra

| Faixa | Largura | Layout |
|---|---|---|
| Compacto | 320–399 | uma coluna, abas em uma linha com rótulos curtos, chips de visão em uma linha com rolagem, topo com ícones |
| Celular | 400–599 | uma coluna, abas fixas abaixo do topo, barra de ações no rodapé |
| Tablet | 600–1199 | uma coluna larga e grades de 2 colunas nos formulários e no Resumo |
| Desktop | 1200–1799 | dentro da paciente: lista lateral de pacientes (240 px, fixa ao rolar, com busca) e o detalhe ao lado |
| Largo | ≥ 1800 | lista lateral, detalhe e, fora do Resumo, coluna de resumo clínico fixa ("Para esta sessão" e medicações em uso) |
| Baixo | altura < 500, deitado | o topo deixa de ser fixo, o nome da paciente fica menor e os selos vão numa linha com rolagem; alerta de risco continua inteiro |

Use `min-width` (mobile first). O topo alinha com o mesmo contêiner do conteúdo. Nenhum elemento pode passar da largura da tela: tabela e gráfico rolam dentro do próprio contêiner, com foco pelo teclado e rótulos fixos fora da área que rola. O que rola para o lado mostra uma sombra na borda que tem mais conteúdo (`.tabela-rolagem`, `.abas`, `.seletor-visoes`). No celular, a coluna que a pessoa veio ver (valor, recibo) cabe sem rolar. As colunas de uma tabela mudam pela largura do cartão em `rem` (`@container`), nunca pela da janela, para a regra valer também com o texto ampliado. Em Recebimentos, a forma, a data e por fim o valor vão para junto da descrição (`financeiro.css`).

## 4.1 Navegação

- **Seções de primeiro nível:** Pacientes, Agenda e Financeiro, numa lista só (`src/ui/NavegacaoPrincipal.tsx`). Seção nova só entra com o ok do Space; no máximo 5.
- **Abaixo de 600 px:** barra inferior com ícone e rótulo (56 px mais `env(safe-area-inset-bottom)`), `aria-current="page"` no item ativo, só nas telas de primeiro nível. A Agenda mostra quantas sessões passadas (90 dias) estão sem registro.
- **Uma barra fixa por vez:** dentro da paciente a barra inferior some e a barra de ações ocupa o lugar. Com um campo de texto em foco (teclado aberto) e com diálogo ou folha aberta, nenhuma barra fixa aparece.
- **A partir de 600 px:** links de texto no topo (Pacientes · Agenda · Financeiro), com o ativo sublinhado. Ficam no topo também a partir de 1200 px: a lista lateral só existe dentro da paciente, então não serve de casa para eles.
- **Topo:** marca "Prontuário Livre", só "Prontuário" abaixo de 600 px (volta a Pacientes), estado da sincronização com rótulo e o cadeado de bloquear.
- **Abas da paciente:** no máximo 5, nesta ordem: Resumo, Sessões, Ciclo e humor (curto "Ciclo"), Pagamentos (curto "R$", lido como "R$ Pagamentos") e Ficha. Recurso novo entra numa aba existente: diário da paciente e escalas em Ciclo e humor (as escalas como visão "Escalas (PHQ-9, GAD-7)"), documentos do CFP na Ficha.
- **Seletor de visões abaixo de 400 px:** uma linha com rolagem horizontal dentro do seletor e sombra na borda que tem mais chips; o chip ativo fica visível ao abrir. Nunca 3 linhas de chips.
- **Abas da paciente com texto ampliado:** uma linha, com rolagem e sombra na borda; a aba ativa fica visível ao abrir. A barra de ações encurta os rótulos ("Sessão", "Dia", com o nome inteiro no `aria-label`) para continuar em uma linha; só quebra em duas se nem assim couber.
- **Resumo:** abre com "Para esta sessão" (última avaliação de risco, plano ou resumo da última sessão, próxima na agenda e pendências), antes dos gráficos e listas. Só mostra o que está nos registros.
- **Acompanhamento encerrado:** o alto do Resumo diz a data ("encerra" se ainda vai chegar) e, se o convite do diário não pôde ser encerrado, avisa. A faixa do diário repete o aviso no lugar do QR code e do link.
- **Medicação:** mudança de dose por "Ajustar dose": a linha atual termina na véspera e uma nova começa na data, para o histórico e o ◆ do gráfico de humor ficarem certos. Linha encerrada por ajuste não conta como suspensão nos alertas.

## 5. Toque, teclado e leitores de tela

- **Alvo mínimo de 44×44 px** em `@media (pointer: coarse)`: botões, links de ação, summary, rótulos de checkbox e rádio, chips e células de calendário. Checkbox com `inline-size: 1.25rem` e a linha inteira do rótulo clicável.
- **Foco visível:** `outline: 2px solid var(--primaria); outline-offset: 2px`. Nunca use `outline: none` sem substituto.
- **Um `h1` por tela:** "Pacientes" na lista e o nome da paciente no detalhe. A marca do topo não é `h1`.
- Regiões que rolam: `tabindex="0"`, `role="region"` e `aria-label`.
- Abas que trocam a rota: `aria-current="page"`, ou o padrão completo tablist/tab/tabpanel com as setas do teclado.
- Estado da sincronização com texto ou `aria-label`, nunca só com a cor do ponto. O que pede ação ("QR novo", "Erro") fica escrito em qualquer largura.

## 5.1 Aparência e acessibilidade

Tela **Aparência e acessibilidade** (rodapé, rota `/aparencia`, `src/ui/preferenciasAparencia.ts` e `src/ui/aparencia.css`). As escolhas ficam no `localStorage` do aparelho, fora do cofre (não é dado clínico e precisa valer antes do desbloqueio), e são aplicadas como atributos `data-*` no `<html>` antes do primeiro desenho.

- **Tamanho do texto:** 100%, 112,5%, 125%, 137,5% ou 150% na raiz. Como tudo usa `rem`, a interface inteira acompanha. A matriz de 200% continua valendo.
- **Fonte:** padrão do sistema, "mais legível" (Verdana/DejaVu Sans) ou serifada (Georgia). **Espaço amplo:** entrelinha 1,7, `letter-spacing: 0.02em`, `word-spacing: 0.08em`.
- **Tema:** igual ao aparelho, claro ou escuro. O bloco escuro existe duas vezes (`prefers-color-scheme` em `estilos.css` e `[data-tema='escuro']` em `aparencia.css`); `aparencia.test.ts` confere que são iguais. CSS de módulo não usa `prefers-color-scheme`: use os tokens.
- **Cor principal:** azul (padrão), verde, roxo ou grafite, com tons claros no escuro (texto da primária por cima com 4,5:1).
- **Contraste alto:** `--texto-fraco`, bordas, grade e eixo misturados com `--texto` (`color-mix`), nos dois temas.
- **Paletas para daltonismo:** "vermelho e verde" (protanopia e deuteranopia: `#aa3377`, `#66ccee`, `#228833`, `#f0e442`, `#785ef0`, menor ΔE ≈ 38) e "azul e amarelo" (tritanopia: `#fe6100`, `#f0e442`, `#66ccee`, `#785ef0`, `#aa4499`, menor ΔE ≈ 43), escolhidas entre Okabe-Ito e Paul Tol pela maior distância mínima na simulação. Nelas, `--ok` fica azul fixo (`#2c5f8a` / `#6aa5d8`), a intensidade vira cinza (`#555` / `#989898`), os traços são a própria cor misturada a 50% com `--texto` e as faixas e amostras de fase ganham contorno (amarelo e ciano quase somem sobre o branco).
- A tela abre também antes do desbloqueio (link abaixo da entrada). `public/aparencia-inicial.js` aplica os atributos antes do primeiro desenho (arquivo à parte por causa da CSP) e o `theme-color` segue a cor principal.
- Limite conhecido: os rótulos dentro dos gráficos SVG ficam em px e não acompanham o tamanho do texto.

## 6. Componentes

- **Botões:** primário (um por tela ou seção), secundário, link de ação e perigo. Rótulo com verbo e objeto ("Salvar sessão", "Excluir medicação"). Sem `white-space: nowrap` no celular.
- **Selos:** fase (borda com o traço da fase e o texto "Lútea inicial · dia 22"), risco, alergia e encerrada.
- **Alerta fixado:** risco, clínico ou administrativo, cada um com o seu estilo. O de risco segue a regra clínica 5.
- **Barra de ações da paciente:** Nova sessão (primária), Registrar humor e Menstruação. No celular, fica fixa no rodapé com a área segura.
- **Formulário de adicionar** (medicação, alergia, observação): recolhido atrás de "+ Adicionar …" quando a lista já tem itens.
- **Seletor de nível 0 a 3:** 4 botões de largura igual e no mínimo 44 px, com rótulos Nada, Leve, Moderado e Grave. Quando os rótulos não cabem, dois e dois, nunca três e um. No computador, a grade usa menos colunas antes de partir a linha dos quatro.
- **Resultado de uma ação:** "Salvo" ou erro aparece junto do botão que a pediu, com `role="status"` ou `role="alert"`, nunca só no topo da tela. Use `Resultado` (`src/ui/comum.tsx`): ele rola até a mensagem quando ela nasce fora da vista ou atrás das barras. Quando a ação troca a data ou o item em edição, a tela volta até onde isso se vê.
- **Prévia de documento:** os botões de gerar vêm antes e depois dela, porque a cópia de um prontuário longo passa de cem telas no celular. O resultado sai junto do grupo tocado.
- **Linha que abre (`summary`):** mantém a seta. `display: flex` no `summary` tira a seta: use `list-item`.
- **Valor em reais:** nunca quebra no meio; encolhe até caber.
- **Chips de visão de gráfico:** rótulos curtos; abaixo de 400 px, uma linha com rolagem (seção 4.1).
- **Aviso discreto** (`.aviso-discreto`, `.aviso-atualizacao`): uma linha em cinza com borda fina, sem cor de alerta, para lembrete de backup e versão nova do app. Nunca bloqueia a tela; sempre tem uma saída ("Lembrar daqui a 30 dias"). Também marca o texto recuperado de um bloqueio (`AvisoRascunho`), no topo do formulário; a tela rola até ele.
- **Formulário:** todo `<form>` do prontuário é um `Formulario` (`src/ui/Formulario.tsx`), com a chave do rascunho e `name` em cada campo: o que não foi salvo volta depois do bloqueio ou do fechamento do app. Formulário que abre com um botão já abre se houver rascunho. Na lista, a paciente leva o selo "Texto não salvo", e o Resumo dá o atalho. Senha nunca entra no rascunho.
- **Sair com texto não salvo:** a pergunta diz que o texto é apagado (`irComAviso`). Desvio que o próprio app chama no meio da escrita, como o indicador de sincronização, vai sem perguntar e guarda o texto (`irGuardando`). Bloquear também guarda.
- **Avisos sobre os dados:** curtos, em `.nota txt-fraco`, perto da ação de risco (QR de pareamento, convite do diário, exportações sem cifra, criação da senha). A lista completa fica em Sobre → Seus dados.
- **Datas:** dd/mm dentro do ano corrente e dd/mm/aaaa fora dele. Intervalos como "10/10 a 13/10". Números com vírgula decimal.

## 7. Texto

- Português do Brasil, direto, sem jargão técnico de software. Termos clínicos são bem-vindos.
- Plural de verdade, nunca "dia(s)" ou "alteração(ões)".
- Verbos padronizados: Salvar, Cancelar, Excluir (nunca "Remover" para a mesma ação), Encerrar, Registrar.
- Estado vazio: diga o que falta e qual é o próximo passo ("Nenhuma sessão ainda. Toque em Nova sessão para registrar a primeira.").
- Erro: diga o que aconteceu e o que fazer, perto do campo.
- Avisos que não são erro usam `--aviso`, nunca `--perigo`.

## 8. Gráficos

- A legenda explica toda marca usada, incluindo o ◆ de mudança de medicação e o tom estimado ou previsto.
- Os nomes das faixas e as escalas ficam sempre visíveis, mesmo quando a área das barras rola.
- No celular, a linha do tempo abre no fim (hoje).
- Escala explícita ("de 0 a 3", "horas por noite").
- Associação não é causa: o texto do gráfico sono × humor diz isso.

## 9. Matriz de telas obrigatória

Toda mudança de interface é conferida, com captura, nestes tamanhos: 320x568, 375x667, 390x844, 430x932, 360x800, 412x915, 344x882 (dobrável fechado), 690x829 (dobrável aberto), 768x1024, 820x1180, as mesmas em paisagem, 1366x768, 1440x900, 1920x1080, 2560x1080 e 3440x1440. Mais o modo escuro em 390 e 1440, e o texto a 200% em 390.

Critérios de aceite:
- `document.documentElement.scrollWidth <= clientWidth` em todos os tamanhos.
- Nenhum alvo de toque abaixo de 44 px nos tamanhos de toque.
- axe-core sem violação séria ou crítica.
- Texto a 200% em 390 sem estouro.
- Olhar as capturas, e não só os números.
