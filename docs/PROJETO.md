# Projeto do Prontuário Livre

Versão em Markdown do documento de projeto. A versão comentável, com diagramas, está no Claude Docs (link enviado na conversa do projeto).

## Resumo

Prontuário de psicologia local-first que liga as anotações de sessão a três linhas do tempo da paciente: ciclo menstrual, humor e sono/rotina. Um único app web (React + TypeScript) vira PWA instalável e programa de desktop via Tauri 2. Os aparelhos sincronizam por um relay que só vê dados cifrados.

Princípios:

- **Local-first.** Os dados vivem no aparelho; o relay recebe blocos cifrados que não consegue abrir.
- **Um código, todas as telas.** PWA para Android e Chromebook, Tauri para Windows, macOS e Linux.
- **Sinalizar, não diagnosticar.** Algoritmos apontam padrões para avaliação clínica.
- **Prontuário separado do registro restrito**, como prevê o CFP.
- **Pouco atrito:** registrar sessão, menstruação ou humor em menos de um minuto.

## Referências estudadas

| Referência | O que aproveitar | O que evitar |
| --- | --- | --- |
| [NIMH Daily Mood Chart](https://depts.washington.edu/psychres/wordpress/wp-content/uploads/2017/09/nimh_moodchart.pdf) | Humor −3 a +3 (pico e queda no mesmo dia), ansiedade e irritabilidade 0–3, sono, medicação diária, A/D para álcool e drogas | É papel: não cruza nada |
| [eMoods](https://apps.apple.com/us/app/id1184456130?l=en-us) | Quatro dimensões diárias, marca de mudança de dose, relatório para o terapeuta, dados só no aparelho | Ciclo só como marca no calendário |
| [drip](https://dripapp.org/) | Cálculos transparentes com grau de confiança, dados locais, visual sóbrio | Previsão de fertilidade |
| [ChronoRecord](https://pmc.ncbi.nlm.nih.gov/articles/PMC10484643) | Mudança de sono acima de 3 h e humor irregular antecedem episódios; adesão falha antes deles | Interface antiga |
| [Prontuários brasileiros](https://agilize.com.br/artigos/melhor-software-gestao-psicologos-2026) | Modelos de evolução, backup, assinatura digital (fase futura) | Dados na nuvem do fornecedor, IA que transcreve sessão |

## Ciclos clínicos acompanhados

| Ciclo | Evidência | Sinal no app |
| --- | --- | --- |
| Menstrual (TDPM e piora pré-menstrual) | DSM-5 exige registro diário em 2 ciclos; C-PASS concordou com especialistas em 94,3% ([PMC5205545](https://pmc.ncbi.nlm.nih.gov/articles/PMC5205545)). ~60% das mulheres com transtorno bipolar têm piora pré-menstrual ([PMC8502143](https://pmc.ncbi.nlm.nih.gov/articles/PMC8502143)) | Piora ≥ 30% da escala na semana pré-menstrual vs. pós-menstrual em ≥ 2 ciclos |
| Humor bipolar | Depressão é o estado sintomático mais comum; humor irregular antes de episódios. Ciclagem rápida = 4+ episódios em 12 meses (DSM-5) | 4 dias elevação ≥ 2 (hipomaníaco), 7 (maníaco), 14 dias depressão ≥ 2, dias mistos, contagem anual |
| Sono | Mudança > 3 h associada a virada de humor (ChronoRecord) | Queda ≥ 3 h vs. mediana das 14 noites anteriores |
| Ritmo social (IPSRT) | Regularidade na SRM-5 associada a melhora ([PMC6155452](https://pmc.ncbi.nlm.nih.gov/articles/PMC6155452)) | Fase 3 |
| Eventos reprodutivos | Recaída pós-parto de 37% no transtorno bipolar (23% com profilaxia, 66% sem) ([Wesseloo 2016](https://womensmentalhealth.org/posts/risk-of-postpartum-illness-in-women-with-histories-of-bipolar-disorder-or-postpartum-psychosis/)); estrogênio baixa lamotrigina e valproato | Situação reprodutiva com datas; avisos na fase 2 |
| Adesão | Dose irregular antes de episódios | ≥ 3 dias sem medicação em 7 |
| Sazonalidade | Especificador "com padrão sazonal"; estações invertidas no Brasil | Visão anual (fase 3) |
| Risco | TDPM associado a chance ~7× maior de tentativa ([PMC8721500](https://pmc.ncbi.nlm.nih.gov/articles/PMC8721500)) | Lembrete de reavaliação na fase de risco (fase 2) |

## Como a fase é calculada

O ciclo médio dura 28,9 dias (DP 3,4) e quem mais varia é a fase folicular ([Fehring 2006](https://pubmed.ncbi.nlm.nih.gov/16700687/)), então a ovulação é contada para trás a partir da próxima menstruação.

1. Duração típica: mediana dos últimos 6 ciclos plausíveis (18 a 60 dias); sem histórico, 28 dias.
2. Próxima menstruação prevista P = último início + duração típica. Ovulação O = P − 14.
3. Fases: menstrual (até o fim registrado ou dia 5), folicular (até O − 3), ovulatória (O − 2 a O + 1), lútea inicial (O + 2 a P − 8), pré-menstrual (P − 7 a P − 1).
4. Até 7 dias de atraso: pré-menstrual com confiança baixa; depois, indeterminada.
5. Confiança alta com ≥ 3 ciclos e desvio ≤ 3 dias; média com ≥ 1 ciclo; baixa sem histórico ou desvio > 7.
6. Ciclos fechados usam a data real da menstruação seguinte. Contracepção hormonal combinada: só o dia do ciclo, sem fases naturais.

Código: [`src/domain/ciclo.ts`](../src/domain/ciclo.ts), [`premenstrual.ts`](../src/domain/premenstrual.ts), [`humor.ts`](../src/domain/humor.ts).

## Arquitetura

- **Interface:** React 19, TypeScript, Vite, vite-plugin-pwa.
- **Armazenamento:** IndexedDB (Dexie). Cada registro é um envelope `{ id, hlc, iv, ct }` cifrado com AES-GCM 256; `id` e `hlc` entram como dados autenticados.
- **Chaves:** chave do cofre de 32 bytes aleatórios (64 depois de uma troca de chave), embrulhada por PBKDF2-SHA-256 (600 mil iterações) a partir da senha de cada aparelho. Endereço e token no relay derivados por HKDF.
- **Sincronização:** envia pendentes, recebe tudo desde o último cursor, vence o HLC maior por registro. Exclusão é uma nova versão marcada como excluída.
- **Hospedagem da sincronização:** um Worker da Cloudflare entrega o app e o relay em `/api`, no mesmo endereço; cada cofre é um Durable Object com SQLite próprio (plano gratuito). O app acha o relay sozinho no próprio site. O mesmo núcleo (`relay/nucleo.mjs`) roda em Node para quem quiser hospedar por conta própria. Descartados: WebRTC direto (exige os dois aparelhos abertos e falha em 4G sem servidor intermediário) e pasta no Google Drive/Dropbox (exige registrar app OAuth e complica o login no desktop).
- **Pareamento:** QR code com link do app; a chave e o endereço do relay vão depois do `#`, parte que o navegador não envia ao site. O QR é lido pela câmera dentro do app (jsQR), porque no iPhone o app da Tela de Início não compartilha armazenamento com o Safari.
- **Troca de chave** (`src/sync/trocaDeChave.ts`), para tirar o acesso de um aparelho perdido:
  1. No aparelho, tudo é regravado com a chave nova numa transação só. Id e HLC não mudam, então os aparelhos continuam juntando registros como antes. O segredo do cofre passa a ter 64 bytes (chave nova e chave de ids): a chave de ids fica a original, senão o mesmo dia do diário ganharia outro id.
  2. O cofre novo do relay recebe tudo. O que chegou por último ao antigo é buscado, e o antigo é aposentado: o relay responde 410 à chave antiga, que não lê, não grava e não registra o cofre de novo.
  3. Os convites ativos trocam de token de leitura. O link da paciente não muda.
  4. Os outros aparelhos recebem 410, leem o QR novo e regravam o que têm com a chave nova. Nada passa pelo servidor cifrado com a chave antiga.

  O passo 1 acontece inteiro ou não acontece; os outros ficam anotados no cofre e a sincronização os retoma. Limites: o que já estava no aparelho perdido continua lá, cifrado com a senha dele, e quem tiver o link de um diário (o aparelho perdido tinha) ainda consegue escrever nele até o convite ser trocado.
- **Desktop:** Tauri 2 com o WebView do sistema; instaladores gerados no GitHub Actions.

## Modelo de dados

| Registro | Campos principais |
| --- | --- |
| Paciente | nome, nome social, pronomes, nascimento, contatos, demanda, objetivos, acompanhar ciclo, situação reprodutiva, status, encerramento |
| Medicação | nome, dose, frequência, prescritor, início, fim (mudança de dose = novo registro) |
| Alergia | substância, reação, gravidade |
| Alerta | texto, categoria (risco, clínico, administrativo), fixado |
| Sessão | data, duração, modalidade, evolução, intervenções, plano, risco |
| Registro restrito | data, texto (fora do prontuário entregue à paciente) |
| Menstruação | início, fim, fluxo, fonte |
| Registro diário | elevado, deprimido, irritável, ansioso, energia (0–3), sono, horários, adesão, álcool, drogas, nota, fonte |

Fases e sinais nunca são gravados: são recalculados dos dados brutos.

## LGPD e CFP

- Dados de saúde são sensíveis; base legal típica é a tutela da saúde por profissional de saúde (LGPD art. 11, II, f). Termo de consentimento para o diário da paciente é boa prática.
- Resolução CFP 01/2009: registro documental obrigatório. A [Resolução CFP 5/2025](https://abmes.org.br/arquivos/legislacoes/Resolucao-cfp-005-2025-02-03.pdf) resume: prontuário eletrônico permitido com LGPD e Resoluções 10/2005 e 01/2009; acesso irrestrito da paciente ao prontuário; o que não pode ser compartilhado vai para registro à parte.
- Guarda do prontuário por no mínimo 20 anos a partir do último registro ([Lei 13.787/2018, art. 6º](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13787.htm), que inclui o eletrônico no § 5º; o [manual do CFP de 2025](https://site.cfp.org.br/wp-content/uploads/2025/11/Manual_Orientativo.pdf), p. 21 e 41, cita a lei para prontuários de saúde e deixa os 5 anos da Res. CFP 01/2009 para o registro documental). O texto usado no app fica em `src/domain/guarda.ts`. Descarte ilegível ([FAQ do CFP](https://site.cfp.org.br/faq/como-devo-fazer-guarda-e-descarte-de-documentos-utilizados-no-atendimento/)).

## Roteiro

| Fase | Entregas |
| --- | --- |
| 1 (este esqueleto) | Prontuário, ciclo com fase e confiança, registro diário e gráfico, sinais, cofre cifrado, backup, pareamento por QR, relay, PWA, instaladores de desktop |
| 2 | Diário da paciente por convite, PDF do prontuário para a paciente, escalas (PHQ-9, GAD-7, Altman, DRSP) após checar licença e SATEPSI, aviso de prazo de guarda, troca da chave do cofre (feita), código de recuperação |
| 3 | Ritmo social (SRM-5), visão anual/sazonal, LH ou temperatura para localizar ovulação, sincronização direta na rede local, APK Android testado em celular (já sai na release, em teste), assinatura digital ICP-Brasil |

## Riscos

- Fase errada em ciclo irregular: o app mostra confiança e "indeterminada".
- Senha esquecida num aparelho único: sem recuperação por desenho; backup e segundo aparelho.
- Navegador apagando dados: o app pede armazenamento persistente.
- Sinal lido como diagnóstico: todo sinal aparece como "para avaliar".
- Instaladores sem assinatura de código: aviso na primeira abertura.
