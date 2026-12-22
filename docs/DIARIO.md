# Diário da paciente

A paciente registra humor, sono e ciclo no celular dela, em cerca de 30 segundos por dia. Os registros chegam cifrados ao seu prontuário. Ela não vê nada do prontuário.

Serve para o registro diário prospectivo que o TDPM pede (pelo menos dois ciclos, DSM-5) e para o gráfico de humor no estilo NIMH, sem depender da memória da sessão.

**Precisa:** o app publicado num endereço com sincronização (ver [README](../README.md#usar-em-mais-de-um-aparelho)).

## Convidar (você)

1. Na paciente, aba **Ciclo e humor** → **Diário da paciente** → **Convidar**.
2. Escolha o que ela registra, confirme que explicou o termo (e que o responsável autorizou, se for menor de 18) e toque em **Gerar convite**.
3. Mostre o QR ou mande o link **só para ela**, numa conversa individual. Quem tiver o link consegue escrever no diário (não ler).

## O que a paciente faz

1. Abre o link no celular, lê o termo e aceita.
2. Cria um PIN de 6 a 8 números (opcional, recomendado) e põe o diário na tela inicial.
3. Registra o dia. Dá para completar até 7 dias para trás. Sem internet, o registro espera e sai depois.

## Acompanhar e encerrar

- O que ela registra aparece na faixa do diário, no **Registro do dia** (selo "Relato da paciente"), nos gráficos e nos sinais.
- **Link vazou?** **Gerenciar** → **Encerrar convite** e gere outro. Os dias já recebidos ficam no prontuário.
- **Encerrou o acompanhamento?** O convite é encerrado junto, na data do encerramento. Sem internet nessa hora, o app avisa no Resumo, na Ficha e em Ciclo e humor, e encerra na próxima vez que conectar. Para usar o diário de novo, reabra o acompanhamento na Ficha e gere outro convite.
- **Trocou de celular?** Ela abre o link de novo. O histórico antigo fica no prontuário, não no celular novo.
- **iPhone:** o diário instalado na Tela de Início não enxerga o do Safari. Ela precisa abrir o link (ou ler o QR) de dentro do app instalado.

## Por dentro

### Decisões

| Tema | Decisão |
|---|---|
| Onde mora | Mesmo repositório, segunda entrada do Vite: `diario/index.html`, servido em `<site>/diario/`. PWA próprio (manifesto com escopo `/diario/`), banco próprio (`prontuario-livre-diario`). O programa de desktop não usa. |
| Sentido dos dados | Só da paciente para a psicóloga. A paciente não lê nada do prontuário e não recebe nada de volta. |
| Convite | Link (ou QR) por paciente, gerado na aba Ciclo e humor. Leva, depois do `#` (que o navegador não manda ao servidor), o segredo da caixa, a chave pública da psicóloga, o endereço do relay, os módulos ligados e o nome que a paciente vai ver. |
| Cifra | Cada registro é cifrado para a chave pública da psicóloga: ECDH P-256 com chave efêmera por envelope, HKDF-SHA-256 e AES-GCM 256 (WebCrypto, sem bibliotecas). Quem pegar o link consegue escrever na caixa, mas não consegue ler nada do que já foi enviado. |
| Chave privada | Uma por convite, guardada no registro `convite` dentro do cofre (cifrado e sincronizado). Todos os aparelhos pareados da psicóloga leem a caixa. |
| Relay | Rotas novas de "caixa de entrada" no mesmo Worker (Durable Object `CaixaRelay`) e no relay Node. Dois tokens: escrita (paciente) e leitura (psicóloga). O relay guarda só `{ id, hlc, iv, ct }`. |
| Retenção no relay | A psicóloga apaga da caixa o que já importou, depois que o cofre sincronizou. Encerrar o convite apaga a caixa inteira. |
| No prontuário | Cada dia vira um `RegistroDiario` com `fonte: 'paciente'` e `origem`. Os dias com sangramento viram registros de `menstruacao` com `fonte: 'diario'`, recalculados a cada importação. |
| Ids opacos | Os relays veem os ids dos envelopes em claro. No cofre, o dia importado e a menstruação derivada usam `Cofre.idDeterministico`: HMAC-SHA-256 de `diario\|dia\|paciente\|data` (ou `diario\|menstruacao\|…`) com chave derivada da chave do cofre (HKDF, info `prontuario-livre/cofre/ids`), no formato de UUID v4. Todos os aparelhos pareados chegam ao mesmo id, sem combinar, e o relay não distingue esses registros dos outros. A marca de derivada fica dentro dos dados (`derivadaDoDiario`). Na caixa: `d-` + HMAC da data com chave derivada do segredo do convite (HKDF, info `prontuario-livre/caixa/ids`). |
| Conflito com o registro da sessão | Os dois ficam guardados. Nos gráficos, por dia, vale o da paciente e o da sessão preenche o que faltar. Uma menstruação registrada na sessão com início até 3 dias de distância vence a derivada do diário (não duplica). |
| Aparelho da paciente | Registros guardados cifrados no aparelho, inclusive o dia preenchido e ainda não salvo. PIN opcional (recomendado), de 6 a 8 dígitos (PBKDF2, 600 mil iterações). O PIN protege de quem pega o celular por pouco tempo; com o banco do navegador copiado, as 10^6 tentativas caem em minutos ou horas numa placa de vídeo, e o termo diz isso. Sem PIN, a chave fica no próprio navegador. Cada envelope leva, cifrado, um id aleatório do aparelho; o prontuário avisa quando um convite recebe de mais de um, ou quando chega registro sem esse id. |

### Fluxo

1. Psicóloga, na faixa "Diário da paciente" no topo da aba Ciclo e humor: "Convidar". Escolhe os módulos (humor sempre; sono, menstruação, medicação e álcool/drogas opcionais; sintomas do ciclo desligado por padrão, para investigar TDPM; menstruação e sintomas só com a ficha acompanhando o ciclo), confirma que explicou o termo (e que o responsável autorizou, se menor de 18) e gera o convite. O app cria a caixa no relay e mostra QR, "Copiar link" e, onde o aparelho tem menu de compartilhar, "Compartilhar…" (o link não passa por wa.me, que levaria o segredo do # para a query string). Depois do aceite, o QR e o link ficam escondidos ("Mostrar QR de novo" pede confirmação).
2. Paciente abre o link no celular: vê quem convidou, o que vai ser compartilhado e o termo. Aceita, cria um PIN se quiser e instala na tela inicial. No iPhone, o app instalado tem armazenamento separado do Safari, então ele lê o QR ou aceita o link colado dentro dele.
3. Registro do dia (cerca de 30 segundos; 1 minuto com os sintomas do ciclo, que têm "Nenhum desses sintomas hoje" num toque): humor (4 dimensões de 0 a 3), sono, menstruação do dia, sintomas do ciclo, medicação, álcool e outras drogas, nota opcional (avisando que a psicóloga lê). Pode completar até 7 dias para trás; o envelope leva a hora real do preenchimento.
4. O app da paciente cifra, guarda na fila e envia quando houver internet. Mostra "Enviado" ou "Aguardando internet".
5. O app da psicóloga busca as caixas ativas ao abrir, ao abrir a aba e a cada 5 minutos com o app visível (uma busca por vez), importa e mostra na faixa "ativo desde 10/12 · 6 dias nos últimos 30 · último registro hoje, 08:12". No "Registro do dia", o dia da paciente aparece só para leitura (selo "Relato da paciente"); o relato da sessão é outro registro. Os sintomas do ciclo entram numa comparação pré × pós-menstrual igual à do C-PASS adaptado.
6. Encerrar: a psicóloga encerra o convite (a caixa é apagada e o app da paciente passa a dizer que o convite acabou) ou a paciente sai pelo próprio app (o aviso de saída chega ao prontuário). Os registros já importados ficam no prontuário.

### Relay: rotas da caixa

| Método e rota | Token | Efeito |
|---|---|---|
| `PUT /v1/caixas/{id}` `{ escrita }` | leitura | Cria a caixa (o primeiro uso registra o hash do token de leitura) e grava o hash do token de escrita. |
| `POST /v1/caixas/{id}/envelopes` | escrita | Grava envelopes (vence o HLC maior por id). 410 se a caixa não existe. 400 se algum `hlc` tiver horário mais de 1 dia no futuro. |
| `GET /v1/caixas/{id}/envelopes?desde=N` | leitura | Página de envelopes depois do cursor. |
| `DELETE /v1/caixas/{id}/envelopes?ate=N` | leitura | Apaga os envelopes com sequência até N (já importados). |
| `PUT /v1/caixas/{id}/leitura` | leitura | Troca o token de leitura (o corpo leva o hash do novo). Usado na troca da chave do cofre, para um aparelho perdido parar de ler a caixa. |
| `DELETE /v1/caixas/{id}` | leitura | Encerra o convite: apaga a caixa. |

Limites mais apertados que os do cofre, porque o token de escrita sai do aparelho da psicóloga: até 2.000 envelopes por caixa, 90 mil caracteres de `ct` por envelope e 200 envelopes por envio.

### LGPD e CFP

- Base legal: tutela da saúde por profissional de saúde (LGPD art. 11, II, f). Mesmo assim, o diário pede consentimento específico e destacado (art. 11, I), porque a coleta é feita pela própria paciente, fora da sessão. O app registra a versão do termo e a data e hora do aceite, e esse registro chega ao prontuário (art. 8º, § 2º: o ônus da prova do consentimento é de quem coleta). Quando o termo muda, quem aceitou uma versão anterior vê a mudança em **Privacidade e envio** (art. 8º, § 6º), com um aviso em **Registrar** até abrir, e o prontuário continua com a versão aceita.
- O termo diz: finalidade (acompanhamento clínico), quais dados, quem lê (só a psicóloga), como são guardados (cifrados; o servidor da Cloudflare pode ficar fora do Brasil, art. 33), por quanto tempo (o que entra no prontuário segue a guarda mínima de 20 anos da Lei 13.787/2018, art. 6º), e os direitos da paciente (art. 18): ver e exportar o que registrou, parar a qualquer momento, pedir correção.
- Revogar o consentimento para a coleta nova; o que já entrou no prontuário segue a obrigação de guarda.
- Menores de 18: o convite pede a confirmação de que o responsável autorizou (art. 14).
- O diário não é teste psicológico nem instrumento do SATEPSI. Os sintomas do ciclo são itens próprios, escritos a partir dos critérios do DSM-5 para TDPM, e não a DRSP. Tudo aparece como "para avaliar".

### Limites conhecidos

- Quem tiver o link consegue escrever registros falsos na caixa (não consegue ler). Para limitar o estrago, o relay e o prontuário recusam registro com horário mais de 1 dia no futuro (ele venceria para sempre a versão verdadeira do dia), o prontuário descarta campos de módulos que o convite não ligou e avisa quando chegam registros de mais de um celular ou sem a identificação do celular; se o link vazar, a psicóloga encerra o convite e gera outro. O link não é de uso único porque no iPhone o diário da Tela de Início não enxerga o do Safari e precisa do link de novo.
- Criar caixa não pede autenticação (como criar cofre): alguém poderia ocupar espaço na conta da Cloudflare. A proteção prevista é limite de requisições por IP na Cloudflare, comum ao cofre e à caixa.
- Um aparelho por paciente. Trocar de celular: abrir o link de novo; o histórico antigo fica no prontuário, não no celular novo.
- Sem lembrete por notificação push nesta fase. O app oferece um evento diário no calendário do celular (arquivo .ics).
- Safari real não foi testado (só Chromium no ambiente de testes).

### Código

- `src/convite/`: tipos, link do convite, cifra ECDH, cliente da caixa e termo de consentimento (comum aos dois apps).
- `src/diario/`: app da paciente.
- `src/domain/diarioPaciente.ts`: importação para o prontuário, menstruações derivadas, união por dia e sintomas do ciclo pré × pós-menstrual (usa `compararSemanas` de `premenstrual.ts`).
- `src/sync/caixas.ts`, `src/ui/DiarioPaciente.tsx` e `src/ui/SintomasCiclo.tsx`: lado da psicóloga.
- `relay/caixas.mjs`, `worker/index.ts` (`CaixaRelay`) e `relay/server.mjs`: caixa de entrada no relay.
