# Mudanças feitas por iniciativa da revisão

O que entrou sem um pedido específico: o que mudou, o motivo e como desfazer. Uma linha por mudança que se nota no uso ou no projeto.

A 0.1.3 não foi publicada: tudo o que está abaixo vai na 0.1.4.

## Versão 0.1.4: revisão geral (PR 30)

| O que mudou | Motivo | Como desfazer |
|---|---|---|
| O que não foi salvo em qualquer formulário volta depois do bloqueio ou do fechamento do app. | O bloqueio de 10 minutos apagava o texto sem avisar. | Trocar `Formulario` por `<form>` na tela (`src/ui/Formulario.tsx`). |
| Selo "Texto não salvo" na lista de pacientes e atalho no Resumo e no alto da lista. | Com o app reaberto na lista, nada dizia que havia texto esperando. | Tirar `TextosEsperando` e o selo de `Pacientes.tsx` e `Resumo.tsx`. |
| Trocar de dia com o registro pela metade pergunta antes. | A seta do dia apagava o que estava preenchido. | Tirar o `confirm` de `trocarDia`, em `CicloHumor.tsx`. |
| No diário da paciente, o dia não salvo volta depois do PIN ou da troca de tela. | O PIN e o menu apagavam o dia preenchido. | Tirar `guardarRascunho` de `src/diario/nucleo.ts` e `Hoje.tsx`. |
| Aviso em Registrar, no diário, quando o termo muda. | A mudança só aparecia em Privacidade (LGPD, art. 8º, § 6º). | Tirar `mudancasPorLer` de `Hoje.tsx`. |
| Duas gravações do mesmo registro entram em fila, e vence a mais nova, também entre janelas. | Uma edição podia ser trocada pela versão antiga da sincronização. | Não desfazer: é perda de dado, com teste em `cofre.test.ts`. |
| Cofre que foi apagado do servidor é reenviado inteiro. | Um aparelho novo recebia só parte do prontuário. | Não desfazer: é perda de dado, com teste em `sincronizar.test.ts`. |
| Excluir uma paciente encerra antes o convite do diário dela. | O celular dela continuava mandando registros que ninguém lê. | Tirar `encerrarConvitesDaPaciente` de `Ficha.tsx`. |
| Paciente criada pela importação só acompanha o ciclo se as anotações trazem menstruação. | O app presumia ciclo sem ninguém ter dito. | `Importar.tsx`, `salvar`. |
| Falta cobrada fica fora do recibo de reembolso. | O recibo é de sessão feita. | `itensRecibo`, em `src/domain/financeiro.ts`. |
| O arquivo de transferência sai sem o nome da paciente. | O conteúdo é cifrado, mas o nome do arquivo aparece no e-mail e na nuvem. | `baixarTransferencia`, em `Encaminhar.tsx`. |
| Campos do prontuário com `autocomplete="off"`. | O navegador guardava e sugeria nomes e textos de outras pacientes. | Tirar `semHistorico.ts` de `main.tsx`. |
| Com texto ampliado, a barra da paciente mostra "Sessão" e "Dia". | Em duas linhas, ela tomava metade da tela do celular. | Regras `@container` de `.acao-curta`, em `estilos.css`. |
| `jsdom` entrou como dependência de desenvolvimento. | Testar os formulários com a tela inteira, sem navegador. | Remover junto com `formularios.test.ts` e `telas.test.ts`. |

## Versão 0.1.4: encerramento, cópia e troca de chave (PRs 31 e 32)

As três mudanças foram pedidas; aqui ficam as escolhas de como fazer.

| O que mudou | Motivo | Como desfazer |
|---|---|---|
| Encerramento com data futura só encerra o diário nessa data. | Até lá, o acompanhamento continua e a paciente ainda registra. | A condição `data <= hoje`, em `Ficha.tsx`. |
| Sem internet, o acompanhamento encerra na hora e o convite do diário depois, sozinho. | Um servidor fora do ar não pode impedir o encerramento. | `encerrarComAPaciente`, em `src/sync/caixas.ts`. |
| A cópia para a paciente deixa de fora o registro restrito, os pagamentos e as observações administrativas, e a tela diz isso antes. | O registro restrito não faz parte do prontuário (Res. CFP 01/2009, art. 1º). | `PARTES_SO_DA_PACIENTE`, em `src/domain/relatorio.ts`. |
| Os botões de gerar o documento aparecem antes e depois da prévia. | Na cópia de um prontuário longo, o botão de PDF ficava depois de mais de cem telas no celular. | Tirar `botoes('antes')` de `Encaminhar.tsx`. |
| A prévia é montada um instante depois da tecla, e os botões esperam por ela. | Com a cópia longa, cada letra digitada travava o campo. | Tirar `useDeferredValue` de `Encaminhar.tsx`. |
| No Financeiro, a coluna vira "Sessões e faltas" quando há falta cobrada no período. | A falta entrava na conta com o nome de sessão. | `rotuloSessoes`, em `PaginaFinanceiro.tsx`. |
| No diário da paciente, trocar de tela volta ao alto da página. | O aviso de texto recuperado ficava fora da vista. | Tirar o `scrollTo` de `src/diario/App.tsx`. |
| Com um servidor antigo, o app recusa a troca da chave antes de mudar qualquer coisa. | O servidor antigo não sabe barrar o aparelho perdido, e a troca pareceria feita. | `VERSAO_RELAY_MINIMA`, em `src/sync/trocaDeChave.ts`. |
| Depois da troca, o link do diário da paciente continua o mesmo. | Refazer cada convite levaria todas as pacientes a instalar de novo. | A troca do token de leitura, em `src/sync/trocaDeChave.ts`, pode criar convites novos no lugar. |
| Backup feito antes da troca continua abrindo, com a senha da época. | Sem isso, trocar a chave inutilizaria as cópias guardadas. | Não desfazer: é perda de dado, com teste em `trocaDeChave.test.ts`. |
| Outra janela com a chave antiga não consegue gravar. | Ela regravaria registros que a chave nova não abre. | Não desfazer: é perda de dado, com teste em `trocaDeChave.test.ts`. |
| Tocar no indicador de sincronização no meio da escrita não pergunta nem apaga: o texto espera na tela de origem. | O aviso vermelho chama o toque, e responder "sim" apagava o texto. | Trocar `irGuardando` por `irComAviso` em `App.tsx`. |
| Nas outras saídas, a pergunta diz que o texto é apagado. | "Sair mesmo assim?" não dizia o que acontecia. | `PERGUNTA`, em `src/ui/textoNaoSalvo.ts`. |
| Bloquear com texto pela metade não pergunta mais. | O texto volta depois da senha, e a pergunta fazia parecer que não. | Tirar `guardarAbertos()` do botão, em `App.tsx`. |
| Desbloquear espera a gravação que ficou em andamento. | Quem abrisse logo em seguida podia não ver a última frase. | Não desfazer: é perda de dado, com teste em `cofre.test.ts`. |

## Versão 0.1.4: coluna Recibo com texto ampliado (PR 34)

O conserto foi pedido; aqui ficam as escolhas de como fazer.

| O que mudou | Motivo | Como desfazer |
|---|---|---|
| Em Recebimentos, com o cartão muito estreito, o valor fica numa linha embaixo da descrição. | Com o texto a 125% ou mais, descrição, valor e recibo lado a lado não cabem no celular. | Tirar o bloco `@container (max-width: 16.5rem)` de `financeiro.css`. |
| Em celulares de até uns 375 px, a data de Recebimentos fica acima da descrição já no tamanho normal. | Com um total alto, a coluna da descrição partia palavras. | Voltar o limite de `20.5rem` para `17.5rem`, em `financeiro.css`. |
| Em Por paciente, a contagem de sessões some pela largura do cartão, e não da janela. | A mesma causa cortava o valor no celular deitado com texto ampliado. | Voltar para `@media (max-width: 599px)`, em `financeiro.css`. |

## Depois da 0.1.4: montagem do APK no GitHub (PR 36)

| O que mudou | Motivo | Como desfazer |
|---|---|---|
| O APK baixa as bibliotecas do espelho do Maven Central no Google antes do próprio Maven Central. | O Maven Central limita os pedidos por IP e recusou (429) as três tentativas da v0.1.4: os runners do GitHub dividem IPs. | Tirar o passo "Espelho do Maven Central" de `desktop.yml` e apagar `.github/espelho-maven.init.gradle`. |
| Cancelar a execução do Desktop para também o APK. | Na v0.1.4, o APK começou depois do cancelamento. | Trocar `!cancelled()` por `always()`, em `desktop.yml`. |
