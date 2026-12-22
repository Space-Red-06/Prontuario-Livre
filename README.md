# Prontuário Livre

**Prontuário de psicologia que mostra as sessões junto do ciclo menstrual, do humor e do sono da paciente. Funciona sem internet, com tudo cifrado no seu aparelho.**

**[Baixar](#baixar-e-instalar)** · **[Endereço para o celular](#endereço-do-app)** · [Telas](#telas) · [Sincronizar celular e computador](#usar-em-mais-de-um-aparelho) · [Proteção de dados](#proteção-de-dados-e-lgpd)

![Aba Ciclo e humor com a paciente de exemplo](docs/img/ciclo-e-humor.png)

## O que é

Para psicólogas e psiquiatras que acompanham oscilações de humor ligadas ao ciclo (TPM, TDPM, espectro bipolar, perimenopausa). Você anota a sessão e o app desenha a linha do tempo: fase do ciclo, humor, sono e medicação. Ele aponta padrões para você avaliar. Não dá diagnóstico.

- **Grátis e livre** (AGPLv3), sem conta e sem anúncio.
- **iPhone, Android, Windows, Mac e Linux.**
- **Prontuário, agenda, pagamentos, escalas e documentos do CFP** no mesmo lugar.
- **Diário da paciente** (opcional): ela registra no celular dela e os dados chegam cifrados ao seu prontuário.

> Pronto para testar, mas ainda não usado em consultório de verdade. Comece pela **paciente de exemplo**, que já vem com 4 meses de registros fictícios.

<details>
<summary><b>Tudo o que o app faz</b></summary>

- **Prontuário:** nome social e pronomes, contato de emergência, demanda e objetivos, medicações com histórico de dose, alergias, alertas fixados, evolução das sessões, registro restrito (só seu) e encerramento.
- **Para esta sessão:** ao abrir a paciente, o risco da última sessão, o plano combinado, a próxima sessão e o que está pendente.
- **Ciclo menstrual:** fase estimada com grau de confiança, previsão da próxima menstruação e situação reprodutiva (anticoncepcional, gestação, pós-parto, perimenopausa, menopausa).
- **Humor e sono:** registro diário no formato do NIMH Life Chart e gráficos com a fase do ciclo por baixo.
- **Sinais para avaliar:** padrão pré-menstrual (C-PASS adaptado), sequências de humor elevado ou deprimido, dias mistos, queda de sono e falhas de adesão. São padrões nos registros, nunca diagnósticos.
- **Escalas:** PHQ-9 e GAD-7, com aviso quando o item 9 pontua.
- **Agenda:** horários fixos, faltas, lembrete pelo WhatsApp e exportação para o calendário.
- **Pagamentos:** sessão avulsa ou pacote, o que foi pago e o que falta, recibos e relatório para a Receita Saúde.
- **Documentos do CFP:** declaração, atestado, relatório, laudo, parecer e encaminhamento, mais a cópia completa do prontuário quando a paciente pede.
- **Aparência e acessibilidade:** tamanho do texto, fonte mais legível, tema escuro, contraste alto e cores para daltonismo.

</details>

### Telas

![Para esta sessão: risco, última sessão, próxima consulta e pendências](docs/img/resumo.png)

![Agenda da semana com horário fixo e lembrete pelo WhatsApp](docs/img/agenda.png)

![Pagamentos: a receber, recebido e sessões não pagas](docs/img/pagamentos.png)

## Baixar e instalar

| Aparelho | Como instalar |
| --- | --- |
| **Windows** | [Baixar](https://github.com/Space-Red-06/Prontuario-Livre/releases/latest) o arquivo que termina em `-setup.exe` |
| **Mac** | [Baixar](https://github.com/Space-Red-06/Prontuario-Livre/releases/latest) o arquivo `.dmg` |
| **Linux** | [Baixar](https://github.com/Space-Red-06/Prontuario-Livre/releases/latest) o `.deb` (Ubuntu, Debian, Mint), o `.rpm` (Fedora) ou o `.AppImage` (qualquer um) |
| **iPhone e iPad** | Pelo Safari, abrindo o [endereço da sua cópia do app](#endereço-do-app) |
| **Android** | Pelo Chrome, abrindo o [endereço da sua cópia do app](#endereço-do-app), ou [baixar](https://github.com/Space-Red-06/Prontuario-Livre/releases/latest) o `.apk` ([em teste](#apk-do-android-em-teste)) |

> [!IMPORTANT]
> **No celular, você precisa de um [endereço](#endereço-do-app), e não é esta página do GitHub.** É o link da **sua cópia** do app, parecido com `https://prontuario-livre.seunome.workers.dev`. Essa cópia é publicada por você, de graça, na Cloudflare, em uns 15 minutos: [veja como](#publicar-na-cloudflare-grátis-uns-15-minutos).

Não precisa de loja nem de pagar Apple ou Google.

### No computador

1. Baixe o arquivo do seu sistema na tabela acima.
2. Abra e siga o instalador.
3. Na primeira vez, o sistema avisa que o programa não tem assinatura paga. É esperado: veja abaixo como liberar.

O programa funciona sozinho, sem internet. Ele não se atualiza sozinho: quando sair versão nova, baixe e instale por cima (os dados ficam).

<details>
<summary><b>Windows:</b> apareceu o aviso azul do SmartScreen</summary>

Clique em **Mais informações** → **Executar assim mesmo**.

</details>

<details>
<summary><b>Mac:</b> o Mac bloqueou ou disse que o app está danificado</summary>

- **Bloqueou:** vá em **Ajustes do Sistema** → **Privacidade e Segurança** e clique em **Abrir Mesmo Assim**.
- **"Está danificado":** abra o **Terminal** e rode:

  ```bash
  xattr -dr com.apple.quarantine "/Applications/Prontuario Livre.app"
  ```

</details>

<details>
<summary><b>Linux:</b> instalar pelo terminal</summary>

Na pasta onde baixou:

```bash
# Ubuntu, Debian, Mint, Pop!_OS
sudo apt install ./Prontuario*_amd64.deb

# Fedora
sudo dnf install ./Prontuario*.x86_64.rpm

# Qualquer distribuição, sem instalar
chmod +x Prontuario*_amd64.AppImage
./Prontuario*_amd64.AppImage
```

Se o AppImage não abrir no Ubuntu 22.04 ou mais novo: `sudo apt install libfuse2` (no 24.04, `libfuse2t64`).

</details>

### No celular e no tablet

No celular não há arquivo para baixar (só o [APK](#apk-do-android-em-teste) do Android, ainda em teste). O app se instala pelo navegador, a partir do [endereço do app](#endereço-do-app): o link da sua cópia publicada, não esta página. Depois ele ganha ícone, abre em tela cheia e funciona sem internet.

Com o [endereço](#endereço-do-app) em mãos, mande para o seu celular (por e-mail ou WhatsApp para você) e siga os passos:

**iPhone e iPad**
1. Abra o [endereço](#endereço-do-app) no **Safari**.
2. Toque em **Compartilhar** (no iOS 26, fica no menu **•••**) → **Adicionar à Tela de Início** → **Adicionar**.
3. Abra sempre pelo ícone. O Safari guarda os dados separados do app instalado.

**Android**
1. Abra o [endereço](#endereço-do-app) no **Chrome**.
2. Toque em **⋮** → **Instalar app** (ou **Adicionar à tela inicial**).

#### APK do Android (em teste)

Funciona sem o [endereço do app](#endereço-do-app). Baixe o `.apk` em [Releases](https://github.com/Space-Red-06/Prontuario-Livre/releases/latest), abra o arquivo e permita instalar de fontes desconhecidas quando o Android pedir. Ainda não foi testado num celular de verdade. Os arquivos (backup, recibos, planilhas) são salvos pela janela "Salvar como" do Android; se isso, gerar PDF ou ler o QR de pareamento não funcionar, use o app pelo Chrome.

#### Outras formas de instalar

<details>
<summary>Instalar pelo navegador no computador (em vez do instalador)</summary>

Atualiza sozinho quando a sua cópia publicada é atualizada.

- **Chrome ou Edge:** abra o [endereço](#endereço-do-app) e clique no ícone de instalar no fim da barra de endereço (ou procure **Instalar** no menu **⋮**).
- **Safari no Mac:** **Arquivo** → **Adicionar ao Dock**.

</details>

<details>
<summary>Testar no computador sem publicar nada (precisa de terminal)</summary>

Precisa do Node 22.12 ou mais novo e do git.

```bash
git clone https://github.com/Space-Red-06/Prontuario-Livre.git prontuario-livre
cd prontuario-livre
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Abra http://127.0.0.1:4173, crie uma senha e clique em **Criar paciente de exemplo**. Só funciona neste computador: aberto pelo IP da rede, a sincronização é recusada, porque precisa de HTTPS. Para atualizar: `git pull && npm ci && npm run build` (se a tela não mudar, Ctrl+Shift+R).

**Testar o diário da paciente:** rode `npm run relay` num terminal e `npm run dev -- --host 127.0.0.1` em outro. Abra http://127.0.0.1:5173, crie a paciente de exemplo e, em **Ciclo e humor** → **Diário da paciente** → **Convidar** → **Copiar link**, abra o link numa janela anônima (ela faz o papel do celular da paciente).

</details>

## Endereço do app

O **endereço do app** é o link da **sua cópia** do Prontuário Livre na internet, parecido com `https://prontuario-livre.seunome.workers.dev`. É por ele que o app se instala no iPhone e no Android, e é ele que deixa o celular e o computador com os mesmos dados.

- **Não é esta página do GitHub**, nem a página de downloads (Releases). O GitHub guarda o código e não abre o app no celular.
- **Não existe um site oficial.** Cada profissional publica a própria cópia, de graça, na Cloudflare, com o passo a passo abaixo. Assim os dados sincronizados ficam na conta de quem atende, e não na de outra pessoa.
- **Publicou e esqueceu o endereço?** Entre em [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **prontuario-livre**. O endereço é o que termina em `.workers.dev`.
- **Alguém publicou para você?** Peça o endereço a essa pessoa e leia a parte de [proteção de dados](#proteção-de-dados-e-lgpd).
- **Só vai usar o programa no computador?** Não precisa de endereço: pode pular esta parte.

### Publicar na Cloudflare (grátis, uns 15 minutos)

Faça uma vez só, de preferência no computador. Não precisa saber programar nem abrir terminal.

Você vai criar duas contas grátis, **no seu nome** (de quem atende, veja [proteção de dados](#proteção-de-dados-e-lgpd)): o **GitHub** guarda a sua cópia do código e a **Cloudflare** põe essa cópia no ar.

1. **Conta no GitHub:** crie em [github.com/signup](https://github.com/signup) e entre nela.
2. **Sua cópia do código:** volte a esta página e clique em **Fork** (no alto, à direita) → **Create fork**. Pronto: agora existe um `github.com/seu-usuario/Prontuario-Livre`, que é seu.
3. **Conta na Cloudflare:** crie em [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) e ative a verificação em duas etapas. Se ela pedir um subdomínio `workers.dev`, escolha um nome curto: ele vai aparecer no endereço.
4. **Pôr a cópia no ar:** no painel da Cloudflare, abra **Workers & Pages** → **Create application** → **Import a repository** (pode aparecer só **GitHub**). Autorize o GitHub, escolha o seu **Prontuario-Livre**, deixe o nome **prontuario-livre** e clique em **Deploy** (ou **Save and Deploy**). Não mude mais nada: o resto já vem configurado.
5. **Espere alguns minutos.** Quando terminar, o endereço aparece na página do projeto, parecido com `https://prontuario-livre.seunome.workers.dev`. Abra para conferir: tem que aparecer a tela do Prontuário Livre com o botão **Criar cofre novo**.
6. **Leve o endereço para o celular** (por e-mail ou WhatsApp para você) e instale como em [No celular e no tablet](#no-celular-e-no-tablet). Para ter os mesmos dados no computador, veja [Parear o celular e o computador](#parear-o-celular-e-o-computador).

**Deu erro no passo 4?** A Cloudflare mostra o motivo na lista de deploys do projeto. Confira primeiro o nome: ele tem que ser exatamente `prontuario-livre`, igual ao do código; com outro nome, a publicação falha.

**Para atualizar:** no seu fork no GitHub, **Sync fork** → **Update branch**. A Cloudflare publica sozinha, e o app no celular pega a versão nova quando abrir com internet (com o cofre aberto, aparece **Atualizar agora**).

<details>
<summary>Limites do plano grátis e ajustes opcionais</summary>

- **Limites** (documentação da Cloudflare, consultada em 10/12/2026): 100 mil requisições por dia, 5 GB de armazenamento e 100 mil gravações por dia. Um consultório usa uma fração disso. Se passar, a sincronização para até 00:00 UTC e os dados continuam nos aparelhos.
- **Limite de taxa:** em **Security** → **WAF** → **Rate limiting rules**, crie uma regra para `/api/`, se o seu plano tiver. Impede que alguém de fora gaste a sua cota.
- **Programa de desktop achando o servidor sozinho:** no fork, **Settings** → **Secrets and variables** → **Actions** → **Variables**, crie `ENDERECO_APP` com o endereço do app. Sem isso, o programa pega o endereço no pareamento.
- Os nomes dos botões da Cloudflare mudam às vezes. Se não achar um, procure a opção de criar um Worker a partir de um repositório do GitHub.

</details>

<details>
<summary>Outras formas: servidor próprio (Docker) ou computador de casa</summary>

**Servidor próprio.** Para quem tem uma VPS e um domínio. O app e o relay precisam ficar no mesmo endereço, com HTTPS. O [Caddy](https://caddyserver.com) resolve os dois:

```bash
git clone https://github.com/Space-Red-06/Prontuario-Livre.git prontuario-livre && cd prontuario-livre
npm ci && npm run build                      # gera o app em dist/
docker build -t prontuario-livre-relay relay/
docker run -d --name prontuario-livre-relay -p 127.0.0.1:8787:8787 \
  -e ORIGEM=https://prontuario-livre.seudominio.com.br \
  -v prontuario-livre-dados:/dados --restart unless-stopped prontuario-livre-relay
```

```
prontuario-livre.seudominio.com.br {
  handle /api/* {
    reverse_proxy 127.0.0.1:8787
  }
  handle {
    root * /caminho/para/prontuario-livre/dist
    try_files {path} {path}/index.html /index.html
    file_server
  }
}
```

Mais detalhes (Fly.io, Node direto, variáveis): [relay/README.md](relay/README.md).

**Computador de casa.** O mesmo par app + relay num computador sempre ligado, acessado de fora por Cloudflare Tunnel ou Tailscale Funnel (ambos grátis). Funciona, mas é mais técnico.

| Forma | Custo | Dificuldade |
| --- | --- | --- |
| Cloudflare | Grátis | Fácil |
| Servidor próprio | Servidor e domínio | Média |
| Computador de casa + túnel | Grátis | Difícil |

</details>

## Usar em mais de um aparelho

Com o [endereço do app](#endereço-do-app) publicado, o **celular e o computador ficam com os mesmos dados** e dá para usar o **diário da paciente**.

Quem usa só o programa no computador pode pular esta parte.

O serviço que liga os aparelhos (o **relay**) só repassa blocos cifrados: não tem a chave e não lê nada.

### Parear o celular e o computador

1. Abra o app pelo seu [endereço](#endereço-do-app) e crie o cofre. A sincronização liga sozinha.
2. Em **Sincronização**, digite a senha e toque em **Mostrar QR code**.
3. No outro aparelho, toque em **Parear com outro aparelho** → **Ler QR code com a câmera**.

O QR leva a chave do cofre: mostre só para o seu aparelho e leia pelo app, não pela câmera do sistema. Sem internet, use **Baixar backup** num aparelho e **Importar backup** no outro.

### Perdeu ou vendeu um aparelho?

Num aparelho que está com você, abra **Sincronização** → **Tirar o acesso de um aparelho perdido** → **Trocar a chave do cofre**. Precisa de internet.

1. O aparelho perdido para de receber e de mandar dados. O que já estava nele continua lá, cifrado com a senha dele.
2. Mostre o QR code novo em **Parear outro aparelho** e leia em cada um dos seus outros aparelhos (**Sincronização** → **Ler QR code com a câmera**). O que você escreveu neles sem internet não se perde.
3. Baixe um backup novo. Os antigos continuam abrindo com a senha que valia quando foram feitos.

O diário das pacientes continua pelo mesmo link.

### Convidar a paciente para o diário

1. Na paciente, aba **Ciclo e humor** → **Diário da paciente** → **Convidar**. Escolha o que ela registra e toque em **Gerar convite**.
2. Mande o link só para ela (quem tiver o link consegue escrever no diário), ou mostre o QR.
3. O que ela registra aparece nos gráficos e nos sinais. Para parar: **Gerenciar** → **Encerrar convite**.

Como funciona por dentro: [docs/DIARIO.md](docs/DIARIO.md).

## Para desenvolvedores

```bash
npm ci
npm run dev          # app em http://localhost:5173 (manda /api para o relay local)
npm run relay        # relay em Node na porta 8787
npm test             # testes
npm run typecheck
npm run build        # app instalável em dist/
npm run site:dev     # app + relay como na Cloudflare, em http://localhost:8787
npm run desktop:dev  # programa de desktop (precisa do Rust e, no Linux, do WebKitGTK)
```

<details>
<summary>Estrutura das pastas e como gerar os instaladores</summary>

| Pasta | Conteúdo |
| --- | --- |
| `src/domain` | Regras clínicas puras: fase do ciclo, análise pré-menstrual, sinais de humor, sono e adesão |
| `src/cofre` | Criptografia, relógio lógico híbrido, armazenamento IndexedDB, cofre |
| `src/sync` | Cliente do relay, sincronização, pareamento e caixas do diário |
| `src/diario` | App da paciente (diário) |
| `src/ui` | Telas em React e gráficos em SVG |
| `relay` | Núcleo do relay (comum ao Worker e ao Node) e versão em Node com Dockerfile |
| `worker` | Worker da Cloudflare: entrega o app e o relay em `/api` (Durable Objects) |
| `src-tauri` | Programa de desktop (Tauri 2) |

**Gerar instaladores:** suba a versão em `package.json`, `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml` e crie a tag igual (ex.: `git tag v0.1.1 && git push origin v0.1.1`). O GitHub Actions gera os instaladores de Windows, Linux, macOS e o APK do Android num rascunho em *Releases*. Teste rápido: *Actions* → *Desktop* → *Run workflow*. Só o APK, sem refazer o desktop: marque **somente_android** e escreva a tag em **tag_release** (ex.: `v0.1.1`) para anexar ao rascunho dela.

**Chave do APK (uma vez por repositório, inclusive em forks):** o Android só instala APK assinado, e só aceita atualização assinada com a mesma chave.

1. Fora da pasta do projeto, gere a chave (o `keytool` vem com o Java; no Arch, `sudo pacman -S jdk-openjdk`). Ele pede uma senha: guarde-a.

   ```bash
   keytool -genkeypair -keystore prontuario-livre.jks -storetype PKCS12 -alias prontuario-livre \
     -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Prontuario Livre"
   ```

2. Copie a chave em base64 direto para a área de transferência (copiar do terminal costuma levar quebras de linha ou o `%` do zsh):

   ```bash
   base64 -w0 prontuario-livre.jks | wl-copy                      # Linux com Wayland (pacote wl-clipboard)
   base64 -w0 prontuario-livre.jks | xclip -selection clipboard   # Linux com X11
   base64 -i prontuario-livre.jks | pbcopy                        # Mac
   ```

3. No GitHub: *Settings* → *Secrets and variables* → *Actions* → *New repository secret*. Crie `ANDROID_KEYSTORE_BASE64` colando o que copiou e `ANDROID_KEYSTORE_SENHA` com a senha. Para corrigir um segredo, clique no lápis ao lado dele.
4. Guarde o `prontuario-livre.jks` e a senha fora do computador (pendrive, gerenciador de senhas). Nunca faça commit deles: o `.gitignore` já ignora `*.jks`.

</details>

- Projeto completo (referências, algoritmos, modelo de dados, LGPD e CFP): [docs/PROJETO.md](docs/PROJETO.md).
- Regras de interface: [DESIGN.md](DESIGN.md). Regras para quem contribui: [CLAUDE.md](CLAUDE.md). Falhas de segurança: [SECURITY.md](SECURITY.md).

## Proteção de dados e LGPD

- **Tudo fica cifrado no aparelho** (AES-GCM 256, chave protegida pela senha com PBKDF2 de 600 mil iterações). Sem a senha, ninguém lê, nem com o aparelho ou o backup na mão.
- **Não existe recuperação de senha.** Anote a senha num lugar seguro, faça backups ou mantenha um segundo aparelho pareado.
- **O que você exporta sai sem cifra:** relatórios, documentos, recibos, planilhas e calendário. Trate como prontuário.
- **O servidor de sincronização** vê só blocos cifrados, tamanhos, horários e o IP de quem conecta. Nunca vê nomes, anotações nem a chave.

<details>
<summary>LGPD em linguagem simples (não é parecer jurídico)</summary>

- Dados de saúde são **dados sensíveis**, e quem atende é a **controladora**.
- Se o servidor fica na conta de outra pessoa, ela passa a tratar metadados das suas pacientes (IP e horários). O mais limpo é **cada profissional publicar na própria conta** ([como publicar](#publicar-na-cloudflare-grátis-uns-15-minutos)).
- Ative a verificação em duas etapas na Cloudflare e no GitHub.
- O prontuário deve ser guardado por no mínimo 20 anos a partir do último registro ([Lei 13.787/2018, art. 6º](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13787.htm)): encerrar uma paciente não apaga nada.
- Ao parar de sincronizar: **Sincronização** → **Apagar os dados deste cofre no servidor**.
- Dúvidas de contrato ou transferência internacional: procure um advogado ou o seu CRP.
- O app tranca sozinho depois de 10 minutos sem uso. O que estava pela metade em qualquer formulário fica cifrado neste aparelho e volta depois da senha.

</details>

Este software organiza registros clínicos e não substitui avaliação profissional, orientação jurídica nem a do CRP.

## Licença

Software livre sob a [GNU AGPL v3](https://www.gnu.org/licenses/agpl-3.0.html) ou posterior (`AGPL-3.0-or-later`). Texto completo em [`LICENSE`](LICENSE). Copyright © 2026 Space-Red-06 e colaboradores.

Em resumo: pode usar, estudar, modificar e redistribuir, de graça ou cobrando. Quem distribuir ou oferecer uma versão modificada pela internet precisa liberar o código dela sob a mesma licença. Vem **sem nenhuma garantia**.
