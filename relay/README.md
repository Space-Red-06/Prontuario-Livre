# Servidor próprio de sincronização (relay)

O relay leva os dados **cifrados** de um aparelho para o outro e recebe o diário da paciente. Ele não tem a chave e não lê nada.

**Publicou na Cloudflare? Não precisa disto:** a sincronização já vem junto. Esta página é para quem quer hospedar num servidor próprio.

## Docker + Caddy (o jeito mais simples)

Precisa de um servidor sempre ligado (uma VPS, por exemplo), um domínio apontando para ele e o Docker instalado. O app e o relay ficam no mesmo endereço, com HTTPS automático.

1. Gere o app e suba o relay:

   ```bash
   git clone https://github.com/Space-Red-06/Prontuario-Livre.git prontuario-livre && cd prontuario-livre
   npm ci && npm run build                      # gera o app em dist/
   docker build -t prontuario-livre-relay relay/
   docker run -d --name prontuario-livre-relay -p 127.0.0.1:8787:8787 \
     -e ORIGEM=https://prontuario-livre.seudominio.com.br \
     -v prontuario-livre-dados:/dados --restart unless-stopped prontuario-livre-relay
   ```

2. Instale o [Caddy](https://caddyserver.com) e coloque no `Caddyfile`:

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

3. Abra `https://prontuario-livre.seudominio.com.br`, crie o cofre e confira em **Sincronização** que ela ligou sozinha.

**Para atualizar:** `git pull && npm ci && npm run build`, depois `docker build` e `docker run` de novo (os dados ficam no volume `prontuario-livre-dados`). Atualize o relay junto com o app: um relay antigo não sabe trocar a chave do cofre, e o app avisa.

**Recomendado:** ponha um limite de requisições por IP no Caddy ou no firewall. O relay não tem limite próprio.

<details>
<summary>Outras formas de rodar</summary>

**Node direto, sem Docker** (Node 22 ou mais novo, sem dependências):

```bash
PORT=8787 DADOS=./dados-relay ORIGEM=https://prontuario-livre.seudominio.com.br node relay/server.mjs
```

**Fly.io, região São Paulo:**

```bash
cd relay
fly launch --no-deploy --name prontuario-livre-relay --region gru
fly volumes create dados --region gru --size 1
# em fly.toml: [mounts] source = "dados", destination = "/dados"
fly deploy
```

**Relay num endereço separado do app.** Funciona com o programa de desktop e com o app servido sem o arquivo `public/_headers`. Informe o endereço em **Sincronização** → **Trocar ou desligar o servidor**. Se você servir o app com `public/_headers`, acrescente o endereço do relay em `connect-src`, senão o navegador bloqueia. O relay sempre precisa de HTTPS.

</details>

## Variáveis

| Variável | Padrão | Para quê |
| --- | --- | --- |
| `PORT` | `8787` | Porta HTTP |
| `DADOS` | `./dados-relay` | Pasta com um arquivo `.json` por cofre |
| `ORIGEM` | `*` | Endereço do app que pode chamar o relay pelo navegador. Defina sempre que o relay ficar na internet; o `*` é só para o primeiro teste |

O Worker da Cloudflare já restringe sozinho: responde só para o próprio endereço e para o programa de desktop.

## Para desenvolvedores

- `nucleo.mjs`: rotas, validação e autenticação, com APIs padrão da web. É o mesmo código do Worker (`worker/index.ts`).
- `caixas.mjs`: rotas do diário da paciente (`/v1/caixas`, ver [docs/DIARIO.md](../docs/DIARIO.md)).
- `server.mjs`: servidor Node sem dependências, um arquivo JSON por cofre.

<details>
<summary>API</summary>

Todas as rotas também respondem com o prefixo `/api` (é onde ficam no Worker).

- `GET /saude` responde `{ "ok": true, "servico": "prontuario-livre-relay", "versao": 1 }`. O app usa o campo `servico` para achar o relay sozinho.
- `POST /v1/cofres/:cofreId/envelopes` com `Authorization: Bearer <token>` e corpo `{ "envelopes": [...] }`. O primeiro envio registra o token do cofre; os seguintes precisam do mesmo token. Para cada `id`, fica a versão com `hlc` maior.
- `GET /v1/cofres/:cofreId/envelopes?desde=<cursor>` devolve `{ envelopes, cursor, maisDados, epoca }`, em páginas de 300. A `epoca` muda quando o cofre é apagado e registrado de novo; o app então volta o cursor a zero.
- `DELETE /v1/cofres/:cofreId` com o mesmo token apaga o cofre inteiro e responde `{ "ok": true, "existia": true|false }`. Token diferente recebe 403. Um `POST` novo registra o cofre de novo, como no primeiro envio.
- `/v1/caixas/...`: diário da paciente. Um envelope com `hlc` mais de 1 dia no futuro é recusado com 400.

`cofreId` e `token` são derivados da chave do cofre por HKDF no aparelho. O relay guarda só o SHA-256 do token e envelopes `{ id, hlc, iv, ct }`.

**Limites conhecidos:** sem limite de taxa por IP; um arquivo JSON por cofre, regravado a cada envio (suficiente para um consultório, não para milhares de usuários).

</details>
