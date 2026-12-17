# ca-diff

O `ca-diff` mostra o que o Chromatic acusaria numa mudança, sem abrir um build no Chromatic e sem gastar snapshots. Ele roda o E2E de um app em duas versões do código, transforma os snapshots do Chromatic em JPEGs e compara pixel a pixel. Serve para:

- conferir, antes do push, se uma mudança altera algum snapshot;
- separar uma mudança real de ruído (animação, loading, fonte);
- mostrar a um revisor o que mudou, com imagens.

Funciona com apps cujo E2E em Cypress tira snapshots com a [integração do Chromatic com o Cypress](https://www.chromatic.com/docs/cypress/), que grava arquivos que o `build-archive-storybook` transforma num Storybook.

In English: [README.md](README.md).

## Como funciona

```mermaid
flowchart LR
  WT["checkouts<br/>(local, ou um worktree por ref,<br/>preparados um de cada vez)"]
  WT --> OB
  WT --> NB
  WT -.->|"ref sem mudança:<br/>reaproveita a última rodada"| OR
  subgraph OLD["versão antiga, na sua porta"]
    direction LR
    OB["build"] --> OE["E2E<br/>(arquivos do Chromatic)"] --> OR["renderização<br/>(1 JPEG por snapshot)"]
  end
  subgraph NEW["versão nova, na sua porta"]
    direction LR
    NB["build"] --> NE["E2E<br/>(arquivos do Chromatic)"] --> NR["renderização<br/>(1 JPEG por snapshot)"]
  end
  OR --> CMP["comparação<br/>pixel a pixel"]
  NR --> CMP
  CMP --> REP["report.html<br/>(aberto no navegador)"]
```

As duas versões rodam uma depois da outra ou, com `--parallel`, ao mesmo tempo.

1. Cada snapshot que o E2E tira é gravado como um arquivo do Chromatic em `cypress/downloads/chromatic-archives`, dentro do app. Esses arquivos são JSON (o DOM da página), não imagens. O `ca-diff` guarda essa pasta como uma rodada.
2. Ele transforma cada rodada num Storybook estático com o `build-archive-storybook`, o mesmo que o Chromatic usa. Cada snapshot vira uma história.
3. Abre cada história no Chrome headless, com movimento reduzido, e salva um JPEG em `<rodada>/images/`. Também guarda uma cópia sem perda em `<rodada>/.png/` para a comparação, então cada rodada é renderizada uma vez só.
4. Compara as duas rodadas pixel a pixel, escreve o `report.html` e abre o relatório.

A versão antiga e a nova rodam, cada uma, num checkout próprio:
- **`local`** é o checkout do repo como está, incluindo as mudanças não commitadas e os arquivos não rastreados.
- **Uma ref** (branch, tag ou commit) roda num worktree do git, `<prefixo>-old` ou `<prefixo>-new`. Uma branch é lida do `origin` depois de um fetch: `main` quer dizer `origin/main`. O worktree é criado pelo script de worktree do próprio repo, se você configurar um, ou por `git worktree add` e uma instalação.

Cada versão serve o build numa porta própria: a do worktree ou, para o `local`, a do app (ou uma livre, com o `CA_DIFF_PORT_SET`, quando um dev server ocupa a dele). É isso que permite rodar as duas em paralelo. Uma ref cujo commit, comandos, env, spec e tag não mudaram desde a última rodada pula o preparo, o build e até o E2E (`CA_DIFF_CACHE`). O `local` sempre roda, porque o git não enxerga as mudanças dele.

## Por que não gera custo

O Chromatic cobra por cada snapshot que renderiza. O `ca-diff` nunca manda nada para o Chromatic: ele faz localmente a parte que o Chromatic faz na nuvem.

Os dois começam igual: o E2E roda e, a cada snapshot, o plugin do Chromatic para o Cypress grava um arquivo no disco (o DOM e os estilos da página, em JSON). Essa parte é de graça: é só o Cypress gravando arquivos. Depois disso, eles se separam:

| | Chromatic (por exemplo, um job de CI rodando `npx chromatic --cypress`) | `ca-diff` |
| --- | --- | --- |
| Envio | Manda os arquivos para a nuvem do Chromatic, com o token do projeto | Nada sai da máquina; sem token |
| Renderização | Os navegadores do Chromatic tiram o screenshot de cada snapshot | O seu Chrome local, pelo Playwright |
| Comparação | Contra a baseline guardada no Chromatic (a última aceita na branch principal) | Contra outra rodada local (`old-main` e `new-local`) |
| Custo | Por snapshot renderizado | Só o tempo e a CPU da sua máquina |

O custo está em renderizar e guardar os snapshots na nuvem. O `ca-diff` para antes do envio e faz as duas coisas sozinho, então não gasta nada.

O que ele não substitui:

- **Baseline compartilhada.** No Chromatic, aceitar uma mudança atualiza a referência para todo mundo. No `ca-diff`, cada pessoa compara as próprias rodadas.
- **Aprovação no pull request.** O check do Chromatic e o fluxo de aceitar ou recusar mudanças só existem lá.
- **Renderização idêntica.** Fonte, navegador e tamanho de janela podem diferir um pouco dos do Chromatic.

Então o `ca-diff` diz **antes** de um build do Chromatic se e onde algo mudou, e evita builds que não achariam nada ou que teriam de ser refeitos. A verificação final continua sendo o build do Chromatic, quando a mudança está pronta para o merge.

## Instalação

1. Clone o repo e crie o comando `ca-diff` (o `npm link` coloca ele no seu `PATH`):

   ```sh
   git clone https://github.com/carloshrabelo/ca-diff.git
   cd ca-diff && npm link
   ```

   Não há nada para instalar: o `npm link` só cria o comando. Um `git pull` atualiza. Sem npm, crie o link à mão: `ln -s "$PWD/ca-diff" ~/.local/bin/ca-diff`.

2. Crie o seu arquivo de configuração e defina pelo menos `CA_DIFF_REPO` e `CA_DIFF_APP`, e depois os comandos e as chaves de env que o seu app usa:

   ```sh
   ca-diff config init                  # a partir do .env.sample, ou: ca-diff config init <arquivo do time>
   ca-diff config set REPO ~/code/meu-app
   ca-diff config set APP web
   ca-diff config edit                  # o resto, no $EDITOR
   ```

3. Confira o resultado com `ca-diff config`.
4. Opcional: `ca-diff skill install`, para o Claude Code rodar por você (veja [Com o Claude Code](#com-o-claude-code)).

Você precisa de:
- macOS, zsh, Node.js 18 ou mais novo e git;
- dependências do repo instaladas: o Playwright (`playwright-core`) e o `chromatic` (`build-archive-storybook`) vêm do `node_modules` dele;
- Google Chrome, no caminho do `CA_DIFF_CHROME`;
- a porta em que o E2E serve o build (`CA_DIFF_PORT_VAR` no env do app, ou `CA_DIFF_PORT`) livre, ou o `CA_DIFF_PORT_SET` definido. Com algo escutando nela, o E2E testaria esse servidor, e não o build: o `ca-diff` move o app para uma porta livre quando o `CA_DIFF_PORT_SET` diz como, e senão para antes de qualquer captura.

## Configuração

Cada configuração é uma variável `CA_DIFF_*`. Cada uma vem, nesta ordem:

1. do parâmetro da linha de comando;
2. de uma variável já definida no shell: `export CA_DIFF_OLD=feature/header`, ou `CA_DIFF_OLD=… ca-diff`;
3. do arquivo de configuração;
4. do valor padrão.

O arquivo de configuração é o passado com `--env-file` (ou `CA_DIFF_ENV_FILE`); senão, `~/.config/ca-diff/.env`; senão, o `.env` ao lado do `ca-diff` num clone. O de `~/.config` continua entre instalações e atualizações via npm, e deixa as variáveis fora do seu shell.

| Comando | O que faz |
| --- | --- |
| `ca-diff config` | Mostra o arquivo de configuração e os valores resolvidos |
| `ca-diff config set <CHAVE> <valor>` | Grava um valor no arquivo de configuração. A chave pode ser `OLD` ou `CA_DIFF_OLD`; um valor que começa com `-` vai depois de `--` |
| `ca-diff config unset <CHAVE>` | Remove um valor do arquivo de configuração |
| `ca-diff config init [arquivo]` | Cria o arquivo de configuração a partir do `.env.sample`, ou de um arquivo que o seu time compartilha |
| `ca-diff config edit` | Abre o arquivo de configuração no `$EDITOR` |
| `ca-diff config path` | Mostra o caminho do arquivo de configuração |

O `.env.sample` descreve todas as chaves.

### Repo e app

| Variável | Parâmetro | O que é | Padrão |
| --- | --- | --- | --- |
| `CA_DIFF_REPO` | `--repo` | Repo a testar | o checkout git de onde for chamado |
| `CA_DIFF_APP` | `--app` | App cujo E2E tira os snapshots | obrigatório |
| `CA_DIFF_APP_DIR` | | Pasta do app no repo | `apps/<app>` |
| `CA_DIFF_APP_ENV` | | Arquivo de env do app, a partir da pasta dele, editado em cada rodada | `.env` |
| `CA_DIFF_ARCHIVES_DIR` | | Onde o E2E grava os arquivos, a partir da pasta do app | `cypress/downloads/chromatic-archives` |
| `CA_DIFF_SCREENSHOTS_DIR` | | Screenshots do Cypress, apagados depois de cada rodada | `cypress/screenshots` |
| `CA_DIFF_BUILD_CMD` | | Comando de build, rodado no checkout. `{app}` e `{app_dir}` são substituídos | `npm run build --prefix {app_dir}` |
| `CA_DIFF_E2E_CMD` | | Comando do E2E, rodado no checkout | `npm run e2e --prefix {app_dir}` |
| `CA_DIFF_SPEC_VAR` | | Chave do env do app que recebe o spec | `CYPRESS_SPEC` |
| `CA_DIFF_TAG_VAR` | | Chave do env do app que recebe a tag | `CUCUMBER_TAG` |
| `CA_DIFF_ENV_SET` | | Pares `CHAVE=valor` extras para a rodada, separados por espaço | |
| `CA_DIFF_ENV_COPY` | | Pares `arquivo:CHAVE` extras: a CHAVE recebe o valor que tem em outro arquivo de env do app | |
| `CA_DIFF_PORT_VAR` | | Chave do env do app com a porta em que o E2E serve o build | `PREVIEW_PORT` |
| `CA_DIFF_PORT` | | Essa porta quando a chave não está definida | `3000` |
| `CA_DIFF_PORT_SET` | | Com essa porta ocupada, os pares do env do app que movem o app para uma porta livre; `{port}` é a porta livre. Exemplo: `"PREVIEW_PORT={port} BASE_URL=http://localhost:{port}/"`. Vazio: o `ca-diff` para | |

### Versões e rodadas

| Variável | Parâmetro | O que é | Padrão |
| --- | --- | --- | --- |
| `CA_DIFF_OLD` | `--old` | Versão antiga: `local` ou uma ref | `main` |
| `CA_DIFF_NEW` | `--new` | Versão nova: `local` ou uma ref | `local` |
| `CA_DIFF_SPEC` | `--spec`, 1º argumento | Spec do E2E: um glob ou caminhos separados por vírgula, a partir da pasta do app | todos os specs |
| `CA_DIFF_TAG` | `--tag`, 2º argumento | Tag do E2E. Vazia mantém a do próprio app | |
| `CA_DIFF_OUT` | `--out` | Rodadas, imagens e relatórios | `out/` ao lado do `ca-diff`; instalado via npm, `~/.local/share/ca-diff/out` |
| `CA_DIFF_MAX_AGE_DAYS` | `--max-age` | No início do `compare` e do `capture`, remove as rodadas e comparações em `CA_DIFF_OUT` criadas há mais desse número de dias, com os logs delas, para as imagens não se acumularem. 0 mantém todas | `7` |
| `CA_DIFF_KEEP` | `--no-keep` define 0 | 1 mantém os worktrees para a próxima rodada, que só faz um `reset`; 0 remove no fim | `1` |
| `CA_DIFF_REUSE_OLD` | `--reuse-old` define 1 | 1 reaproveita uma rodada antiga que já está em `CA_DIFF_OUT`, sem capturar de novo. Só com o mesmo spec e a mesma tag | `0` |
| `CA_DIFF_SKIP_BUILD` | `--skip-build` define 1 | 1 pula o build, quando só os cenários ou os passos mudaram | `0` |
| `CA_DIFF_CACHE` | `--fresh` define 0 | Para uma ref, cujo commit diz tudo: 1 pula o preparo do worktree, o build e até o E2E quando nada de que eles dependem mudou desde a última rodada (commit, comandos, env, spec e tag). O lado local sempre roda. 0 refaz tudo | `1` |
| `CA_DIFF_PARALLEL` | `--parallel` define 1, `--no-parallel` 0 | 1 captura as duas versões ao mesmo tempo, cada uma na sua porta. Mais rápido, mas dois builds e dois E2E dividem a máquina | `0` |
| `CA_DIFF_OPEN` | `--open <modo>`, `--no-open` define 0 | No fim (macOS): `report` abre o relatório no navegador padrão, `file` abre a pasta no Finder, `0` não abre nada | `report` |
| `CA_DIFF_WORKTREE_DIR` | | Pasta dos worktrees, relativa ao repo ou absoluta | `worktrees/` ao lado do `ca-diff`; instalado via npm, `~/.local/share/ca-diff/worktrees` |
| `CA_DIFF_WORKTREE_PREFIX` | | Nome dos worktrees e branches: `<prefixo>-old`, `<prefixo>-new` | `ca-diff` |
| `CA_DIFF_WORKTREE_SCRIPT` | | Um script do repo, chamado como `<script> new <branch>` e `<script> remove --force <branch>`, que cria os worktrees em `CA_DIFF_WORKTREE_DIR` | |
| `CA_DIFF_WORKTREE_SETUP` | | Sem script: a instalação rodada num worktree novo | `pnpm i --frozen-lockfile --prefer-offline` |
| `CA_DIFF_ENV_FILE` | `--env-file` | Arquivo de configuração | `~/.config/ca-diff/.env`; senão, `.env` ao lado do `ca-diff` |

### Renderização

| Variável | O que é | Padrão |
| --- | --- | --- |
| `CA_DIFF_CHROME` | Executável do Chrome | `/Applications/Google Chrome.app/…` |
| `CA_DIFF_VIEWPORT` | Tamanho do screenshot | `1920x1080` |
| `CA_DIFF_JPEG_QUALITY` | Qualidade do JPEG, de 1 a 100 | `90` |
| `CA_DIFF_SETTLE_MS` | Espera depois de o snapshot carregar, antes do screenshot | `1000` |
| `CA_DIFF_TOLERANCE` | Ruído: quanto os canais de um pixel podem diferir, 0–255, e ainda contar como iguais | `0` |
| `CA_DIFF_MIN_PIXELS` | Ruído: um snapshot com menos pixels mudados conta como igual (o terminal mostra quantos) | `0` |
| `CA_DIFF_REPORT_CSS` | Uma folha de estilo para o `report.html`, aplicada depois da dele: um arquivo (embutido, para o relatório continuar um arquivo só) ou uma URL (linkada). As cores, a fonte e os tamanhos do relatório são variáveis CSS (`--bg`, `--surface`, `--surface-muted`, `--selected`, `--border`, `--fg`, `--fg-muted`, `--heading`, `--brand`, `--brand-ink`, `--focus`, `--changed`, `--new`, `--radius`, `--gap`, `--font`, `--font-display`), em `lib/report/report.css` | |
| `CA_DIFF_THEME` | O tema com que o `report.html` abre: `mochi`, ou o nome de um arquivo CSS em `lib/report/themes/` (`uniform`, `neo-retro`, `retro`). O botão de tema no relatório troca, e o navegador lembra essa escolha | `mochi` |
| `CA_DIFF_PALETTE` | As cores com que o `report.html` abre: o nome de um arquivo CSS em `lib/report/palettes/` (`blue`, `pink`, `purple`, `yellow`). O dropdown Colours no menu de tema do relatório troca, e o navegador lembra essa escolha | `blue` |
| `CA_DIFF_COLORS` | Cor ANSI por papel, `old=36:new=33:skip=90`. Papéis: `old`, `new`, `ok`, `warn`, `fail`, `skip`, `step`, `tag` | |

## Uso

### Comparar duas versões

`compare` é o comando padrão: captura a versão antiga e a nova, renderiza as duas e compara.

```sh
# O checkout atual (com as mudanças não commitadas) contra a main
ca-diff "cypress/features/settings/*.feature"

# Só as mudanças não commitadas: o último commit contra o checkout
ca-diff --old HEAD "cypress/features/settings/*.feature"

# Quaisquer duas branches, seja qual for a do checkout: a branch de uma MR contra o alvo dela
ca-diff --old main --new feature/new-header "cypress/features/settings/*.feature"

# Duas branches de feature, ou uma branch contra uma tag ou um commit
ca-diff --old feature/a --new feature/b "cypress/features/settings/*.feature"
ca-diff --old v1.4.0 --new main "cypress/features/settings/*.feature"

# O mesmo, com variáveis do shell
CA_DIFF_OLD=main CA_DIFF_NEW=feature/new-header ca-diff

# As duas versões ao mesmo tempo, cada uma na sua porta
ca-diff --parallel "cypress/features/settings/*.feature"

# Mantém a captura antiga mesmo que a main tenha andado
ca-diff --reuse-old "cypress/features/settings/*.feature"

# Prepara, builda e captura as refs de novo, mesmo sem mudança
ca-diff --fresh "cypress/features/settings/*.feature"
```

O `--old` e o `--new` aceitam uma branch, uma tag, um commit ou `local`. A branch é lida do `origin` depois de um fetch, então não precisa de checkout e a sua cópia de trabalho fica como está: cada ref roda no seu próprio worktree.

Uma `main` sem mudança não é preparada, buildada nem capturada de novo (veja `CA_DIFF_CACHE`), então uma segunda rodada com o mesmo spec só refaz o lado local.

A saída lista cada snapshot como `same` ou com o número de pixels diferentes, e termina com links para o relatório e a pasta dele:

```
Settings_page: same
Settings_page_Edit_dialog: 5321 pixels differ
...
1 of 7 differ.
Report: file:///caminho/do/ca-diff/out/old-main-vs-new-local/report.html
Folder: file:///caminho/do/ca-diff/out/old-main-vs-new-local/
```

O relatório abre no navegador no fim (`CA_DIFF_OPEN`; `--no-open` para não abrir). Para cada snapshot que mudou, ele mostra o lado velho como **Baseline** (A) e o novo como **Latest** (B), cada um num chip com a ref ao lado. Enquanto um card rola, o título dele fica preso sob o cabeçalho do relatório. Os controles no topo, da esquerda para a direita (Focus e Party saem deslizando do Diff quando ele liga): **Focus** (com o diff à mostra) deixa B cinza e escuro sob os pixels mudados e, sobre as imagens, transforma o ponteiro numa lupa (perto do divisor do swipe ele continua ponteiro, para arrastar); **Party** (com o diff à mostra) leva os pixels mudados à cor oposta e de volta, esmaecendo um pouco (uma cor parada com movimento reduzido); **Diff** marca os pixels mudados sobre B em duas cópias, uma branca e brilhante embaixo e outra verde por cima; e **Side by side** / **Swipe** / **Onion** mostra A e B um ao lado do outro, numa imagem só cortada por um divisor, A antes dele e B depois, ou em onion skin, A transparente por cima de B (o controle dentro do **Onion** diz quanto de A aparece; mexer nele ativa o onion skin). O botão de ícone dentro do **Swipe** gira o divisor: de cima a baixo (A à esquerda, B à direita) ou atravessado (A em cima, B embaixo); clicado com outra visão à mostra, ele só ativa o swipe. Cada card é um acordeão: o botão à direita do cabeçalho abre ou fecha, e **Approve** e **Reject** dão um veredito, que fecha o card e colore a borda (clicado de novo, o card volta para revisão). O veredito fica no navegador até os pixels mudados do snapshot mudarem. Embaixo dos controles, uma barra filtra os cards pelo nome, ordena (por nome, mais ou menos mudado), mostra ou esconde por status com uma tag cada (**To review**, **Approved**, **Rejected**, com as contagens) e conta os revisados. Teclas: `j` / `k` (ou `n` / `p`) card seguinte e anterior, `a` aprova e `x` rejeita, e vão para o próximo, `o` abre ou fecha, `d` Diff, `f` Focus, `v` a próxima visão, `/` o filtro. Arraste o divisor (ou clique onde ele deve ficar); com ele em foco, as setas o movem 2%, 10% com Shift, e Home e End o levam às pontas. Um botão redondo no canto inferior direito troca o tema do relatório: **uniform** (`uniform`, a partir dos componentes do design system uniform), primeiro da lista, **mochi**, o visual base do `lib/report/report.css`, e mais um por arquivo CSS em `lib/report/themes/` (hoje **Neo Retro** (`neo-retro`) e **Retro** (`retro`)), cada um aplicado por cima do `lib/report/report.css`; para criar um tema, ponha um arquivo lá. Embaixo dos temas, um dropdown **Colours** escolhe a paleta com que todos os temas pintam: uma por arquivo CSS em `lib/report/palettes/` (hoje **Blue**, as cores do design system, **Pink**, **Purple** e **Yellow**), que só define as cores `--p-*`, cada uma como `light-dark(clara, escura)`; para criar uma, copie um arquivo lá. Entre eles, **Auto** / **Light** / **Dark** escolhe o modo: Auto segue o tema claro ou escuro do sistema, os outros forçam um. `CA_DIFF_THEME` e `CA_DIFF_PALETTE` escolhem o tema e as cores com que o relatório abre. O navegador lembra o Diff, a visão, a direção do divisor, o tema, o modo e as cores para o próximo relatório. Um snapshot que só uma versão tem aparece sozinho, centralizado, marcado como **added** ou **removed**. O cabeçalho também diz quando o relatório foi gerado. O relatório é um arquivo só e funciona offline: a interface (Preact, htm e Preact Signals, licenças MIT e Apache 2.0, em `lib/report/vendor/`; os módulos do próprio relatório em `lib/report/ui/`, entregues à página por um import map), a folha de estilo, as fontes (Nunito, Fredoka, Space Grotesk, Pixelify Sans e Open Sans, sob a SIL Open Font License, em `lib/report/fonts/`) e os ícones (Phosphor Icons, Pixelarticons no tema Retro, e Heroicons e Sidekick Icons no uniform, MIT License, em `lib/report/icons.mjs`) vão dentro dele, e ele segue o tema claro ou escuro do sistema. A pasta de cada snapshot que mudou também tem o `diff.jpg`, só com os pixels mudados, em verde sobre branco; o `marks.png`, os mesmos pixels num fundo transparente, que o relatório põe sobre B; e o `with_diff.jpg`, o B em cinza clareado com os pixels mudados em vermelho, a imagem para pôr numa merge request (cada card tem um link para ela).

### Outros comandos

| Comando | O que faz |
| --- | --- |
| `ca-diff capture <nome> [ref]` | Captura uma versão (padrão: `local`) como a rodada `<nome>`, com os JPEGs |
| `ca-diff render <rodada>` | Gera os JPEGs dos arquivos de uma rodada |
| `ca-diff diff <A> <B> [filtro]` | Compara duas rodadas já capturadas; o filtro mantém os snapshots cujo nome o contém |
| `ca-diff open [nome]` | Abre uma comparação (sem nome, a mais recente) como o `CA_DIFF_OPEN` diz, ou a pasta de uma rodada. O relatório e a pasta mostrados no fim também são links `file://`: Cmd-clique neles no Terminal ou no iTerm |
| `ca-diff status` | A etapa de cada versão na rodada em andamento (ou na última), com o tempo e a porta. Útil de outro terminal |
| `ca-diff prune [dias]` | Remove as rodadas e comparações com mais de `[dias]` (padrão: `CA_DIFF_MAX_AGE_DAYS`), com os logs delas. O `compare` e o `capture` já fazem isso no início |
| `ca-diff skill install` / `uninstall` | Adiciona ou remove a skill do Claude Code: veja [Com o Claude Code](#com-o-claude-code) |
| `ca-diff remove-worktrees` | Remove os worktrees `<prefixo>-old` e `<prefixo>-new` e as branches deles |
| `ca-diff config …` | Veja [Configuração](#configuração) |

Uma rodada é um nome em `CA_DIFF_OUT` ou um caminho. O `compare` nomeia as rodadas `old-<ref>` e `new-<ref>`.

No terminal, a saída é colorida: o lado velho em azul, o novo em magenta, as falhas em vermelho e os passos pulados esmaecidos. São as 16 cores ANSI do terminal, então seguem o tema dele, como o prompt do zsh. O `CA_DIFF_COLORS` escolhe outra cor para um papel, em códigos ANSI: `ca-diff config set COLORS "old=36:new=33:skip=90"` (papéis: `old`, `new`, `ok`, `warn`, `fail`, `skip`, `step`, `tag`). `NO_COLOR=1` desliga as cores.

## O que fica em `out/`

```
out/
  old-main/
    archive/            arquivos do Chromatic (JSON) gerados pelo E2E
    images/*.jpg        uma imagem por snapshot
    .png/               cópias sem perda, lidas pela comparação
  new-local/            o mesmo para a outra rodada
  old-main-vs-new-local/
    report.html
    <snapshot>/a.jpg, b.jpg, diff.jpg, marks.png, with_diff.jpg
    <snapshot>/b.jpg    só o b.jpg num snapshot novo, só o a.jpg num removido
  <rodada>-build.log, <rodada>-e2e.log, worktree-<lado>.log
  .lock                 a rodada em andamento (uma por vez)
  .status/              a etapa de cada versão, para o ca-diff status
  .env-backup/          envs do app das capturas em andamento, até elas terminarem
```

Cada pasta de rodada e de comparação guarda o `.ca-diff-created`, com quando foi criada (`<segundos epoch> <hora UTC>`). O `compare` e o `capture` removem as pastas com mais de `CA_DIFF_MAX_AGE_DAYS` dias (7 por padrão), com os logs delas; uma pasta criada antes desse registro vale pela data de modificação. Uma rodada capturada de uma ref também guarda o `.ca-diff-key`, com o que ela foi capturada, para uma ref sem mudança reaproveitá-la. Instalado via npm, a `out/` fica em `~/.local/share/ca-diff/out`.

## O que ele muda no repo

- Durante a captura, o arquivo de env do app recebe o spec e a tag da rodada, o `CA_DIFF_ENV_SET`, o `CA_DIFF_ENV_COPY` e, quando a porta muda, o `CA_DIFF_PORT_SET`. O original volta no fim, mesmo depois de erro, Ctrl-C ou de fechar o terminal. Se uma captura for interrompida à força, a `out/.env-backup/` guarda o original até a próxima rodada devolvê-lo.
- Uma captura por vez em cada `CA_DIFF_OUT`: uma segunda para e mostra qual rodada está em andamento, porque as duas dividiriam os worktrees e os backups de env.
- Os screenshots do Cypress são apagados depois de cada captura.
- Para refs, os worktrees `<prefixo>-old` e `<prefixo>-new` e as branches com o mesmo nome. Eles ficam por padrão; o `ca-diff remove-worktrees` remove.

## Rodar só alguns cenários

Uma rodada completa demora. Para olhar poucos cenários:

1. Adicione uma tag, como `@focus`, aos cenários, sem tirar as que já existem.
2. Rode com essa tag e os specs:

   ```sh
   ca-diff --tag @focus "cypress/features/settings/*.feature"
   ```

3. Tire as tags no fim.

As tags precisam estar nas duas versões. Para uma ref antiga, isso exige um commit que as tenha; por isso, com tags, normalmente se compara `--old HEAD` com `local`.

## Separar mudança de ruído

Uma diferença pode ser ruído de renderização: um frame de animação, um skeleton ou uma fonte que ainda não carregou. Para saber:

1. Capture a mesma versão duas vezes: `ca-diff capture a` e `ca-diff capture b`.
2. Compare com `ca-diff diff a b`. O que aparecer ali é ruído.
3. Uma diferença entre a versão antiga e a nova que não aparece entre `a` e `b` vem da mudança.

Poucos pixels espalhados costumam ser antialiasing. Uma área inteira em verde no mapa costuma ser mudança real ou um estado diferente (loading, animação). Um `CA_DIFF_SETTLE_MS` maior dá mais tempo para estados lentos. Para deixar o antialiasing de fora, aumente o `CA_DIFF_TOLERANCE` (por exemplo 16) ou o `CA_DIFF_MIN_PIXELS` (por exemplo 50).

## Com o Claude Code

O `ca-diff` vem com uma skill do [Claude Code](https://claude.com/claude-code). Instale uma vez:

```sh
ca-diff skill install     # cria o link de skills/ca-diff em ~/.claude/skills
```

Depois, em qualquer sessão do Claude Code (no repo do app, por exemplo), peça coisas como "compara as minhas mudanças com a main", "o que a MR 123 muda visualmente?" ou "como está a comparação?". O Claude monta o comando (a branch da MR contra o alvo, só com os specs que ela toca), roda em segundo plano, informa cada etapa com o `ca-diff status` e, no fim, diz quais snapshots mudaram, quais cenários falharam e onde estão o `a.jpg`, o `b.jpg` e o `diff.jpg` para anexar numa MR. Como é um link, um `git pull` também atualiza a skill; o `ca-diff skill uninstall` remove.

## Limitações

- O screenshot é tirado do Storybook do arquivo, e não pelo Chromatic. Fonte, tamanho de janela e navegador podem diferir um pouco do que o Chromatic mostra. Use o `ca-diff` para saber **se** e **onde** algo mudou; o seu build do Chromatic continua sendo a verificação final.
- Cobre um app por vez.
- Cenários que falham não gravam snapshot. O `ca-diff` avisa quando o E2E termina com falhas: confira o log antes de confiar na comparação.
- A primeira rodada com uma ref instala as dependências no worktree dela, o que leva alguns minutos; as seguintes reaproveitam.
- O `--parallel` roda dois builds e dois E2E ao mesmo tempo: numa máquina ocupada, estados lentos podem estourar o tempo. Sem ele, os lados rodam um depois do outro.
- Usa `sed -i ''` e `lsof`, então roda no macOS.
