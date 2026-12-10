# Comparador de Preços de Supermercados

Este documento explica como o código funciona, na ordem em que as coisas acontecem, e quais medidas de segurança protegem cada etapa.

## Visão geral

O site compara preços de produtos anunciados por quatro supermercados. O visitante escolhe um produto (por exemplo, "Café") e vê o menor preço dele em cada supermercado. Ele também pode montar uma lista de compras, e o site mostra em qual mercado a compra inteira sai mais barata. Um painel restrito permite que o administrador cadastre, edite e esconda produtos sem mexer no código.

- **Linguagem:** JavaScript puro (ES Modules), sem frameworks e sem bibliotecas externas. A interface é criada toda pelo JavaScript; os arquivos `.html` só carregam o script e definem a política de segurança.
- **Dados:** banco PostgreSQL no Supabase, acessado pela API REST com `fetch`. Sem o banco configurado, o site usa o arquivo `dados/produtos.json`.
- **Princípio de segurança:** o código que roda no navegador pode ser lido e alterado por qualquer pessoa. Por isso, ele **nunca é a única barreira**: toda regra importante é conferida também no banco de dados.

## Estrutura

```
index.html, admin.html     Entradas do site e do painel (sem conteúdo)
css/                       Estilos
js/
  config.js                Endereço e chave pública do Supabase
  supabase.js              Comunicação com o Supabase
  dados.js                 Carregamento e validação dos dados
  comparador.js            Regras de negócio (funções puras)
  lista.js                 Lista de compras salva no navegador
  interface.js, dom.js     Criação segura dos elementos da página
  main.js                  Controle do site
  admin/                   Painel: login, telas, validação e operações no banco
supabase/schema.sql        Tabelas, regras de acesso e funções do banco
dados/produtos.json        Dados locais (mesmo conteúdo do banco)
testes/                    Testes automatizados
```

---

## Como o código funciona, etapa por etapa

### Etapa 1 — Abertura da página

**O que acontece:** o navegador abre `index.html`, que tem apenas o cabeçalho do documento. Ele carrega `css/estilo.css` e `js/main.js` como módulo, e o JavaScript cria todo o resto da página.

**Segurança:**
- **Content Security Policy (CSP)** na tag `<meta>`: só arquivos do próprio site podem ser carregados (`script-src 'self'`, `style-src 'self'`). Scripts escritos dentro do HTML (inline) e scripts de outros sites são bloqueados pelo navegador. A única conexão externa permitida é com `*.supabase.co`.
- `object-src 'none'`, `base-uri 'none'` e `form-action 'none'` impedem plugins, troca do endereço base e envio de formulários para outros sites.
- `referrer` desativado: ao clicar num link, o site não informa de onde o visitante veio.
- Nenhuma biblioteca de terceiros: não existe risco de um pacote externo comprometido.

### Etapa 2 — Busca dos dados

**O que acontece:** `carregarDados()` (em `dados.js`) verifica se `config.js` tem um projeto Supabase. Se tiver, `requisitar()` (em `supabase.js`) busca supermercados e produtos na API REST; se não, lê o arquivo local `produtos.json`.

**Segurança:**
- A chave em `config.js` é a **chave pública** do Supabase, feita para ficar no navegador. Ela só dá o acesso que as regras do banco permitem (etapa 9). O código **se recusa a funcionar** se alguém colocar ali a chave secreta.
- As requisições não enviam cookies (`credentials: 'omit'`) e não seguem redirecionamentos (`redirect: 'error'`).
- Erros do servidor são traduzidos para mensagens fixas, sem mostrar detalhes internos (nomes de tabelas, comandos SQL).
- O próprio banco só entrega produtos marcados como visíveis; o filtro no código é só uma conveniência.

### Etapa 3 — Validação dos dados

**O que acontece:** tudo o que chega, do banco ou do arquivo, passa por `validarDados()` antes de ser usado. As duas fontes são convertidas para o mesmo formato e passam pela **mesma validação**.

**Segurança:**
- Cada campo é conferido: tipo (texto, número), tamanho máximo (80 caracteres), formato dos IDs (só `a-z`, `0-9` e hífen), preço entre R$ 0,01 e R$ 100.000, supermercados existentes e itens sem repetição. Qualquer problema interrompe o carregamento e mostra uma mensagem de erro, em vez de exibir dados quebrados.
- Os preços são convertidos para **centavos inteiros**. Assim as somas da lista de compras são exatas (`0.1 + 0.2` não dá `0.3` em ponto flutuante).
- Os objetos validados são **congelados** (`Object.freeze`): nenhuma parte do código consegue alterá-los por engano.
- **Prototype pollution:** as chaves vindas de fora são lidas com `Object.keys` e guardadas em `Map` ou em objetos sem protótipo. Uma chave como `__proto__` não altera nada e é recusada por não ser um supermercado válido.

### Etapa 4 — Tela inicial ("Escolha um produto")

**O que acontece:** `agruparPorTipo()` junta os produtos pelo campo `tipo` (o nome genérico, como "Café"), e `agruparPorCategoria()` separa esses tipos por categoria. `interface.js` desenha a lista, com o menor preço de cada tipo. A busca (`filtrarTipos()`) procura pelo tipo ou pelo nome dos produtos, ignorando acentos.

**Segurança:**
- Todos os elementos são criados pela função `el()` (em `dom.js`), que usa `document.createElement` e insere texto **somente com `textContent`**. O projeto não usa `innerHTML`, `eval` nem `document.write`. Assim, mesmo que um nome de produto contenha código (`<script>`), ele aparece como texto e nunca é executado (proteção contra **XSS**).
- A função `el()` também recusa atributos de evento (`onclick`, etc.), `style` e `srcdoc`.
- O texto da busca é limitado a 60 caracteres e só é usado para filtrar; nunca é inserido como HTML.

### Etapa 5 — Tela de comparação

**O que acontece:** ao escolher um tipo, o endereço muda para `#nome-do-tipo` (ex.: `#cafe`). O evento `hashchange` desenha a comparação:
- `rankingPorMercado()` escolhe a opção mais barata de cada supermercado e os ordena; mercados sem oferta ficam no fim.
- `lerMedida()` lê o tamanho da embalagem ("250 g" vira 0,25 kg). Se as opções têm tamanhos diferentes, `modoDeComparacao()` faz a comparação pelo **preço por quilo ou por litro**. Exemplo: um café de 40 g por R$ 4,99 custa R$ 124,75/kg, e um de 250 g por R$ 11,48 custa R$ 45,92/kg; o segundo é o mais barato.
- Usar o endereço permite que o botão "voltar" do navegador funcione.

**Segurança:**
- O valor depois do `#` pode ser alterado por qualquer pessoa. Por isso, ele só é aceito se for **exatamente** um tipo existente (consulta num `Map`). Qualquer outro valor, inclusive código, simplesmente mostra a tela inicial. O valor do endereço nunca é inserido na página.

### Etapa 6 — Lista de compras

**O que acontece:** o visitante adiciona opções à lista. `calcularTotais()` soma a lista em cada supermercado, mostrando primeiro os que vendem todos os itens e, entre eles, o de menor total. A lista fica salva no `localStorage` do navegador.

**Segurança:**
- O conteúdo do `localStorage` pode ser editado pelo usuário, então é tratado como **não confiável**: ao ler, só ficam IDs de produtos que existem e quantidades inteiras de 1 a 99; o resto é descartado.
- Se o armazenamento estiver bloqueado ou corrompido (por exemplo, em navegação privada), a lista funciona só naquela visita, sem quebrar o site.

### Etapa 7 — Login do administrador

**O que acontece:** `admin.html` carrega `js/admin/main.js`. A função `entrar()` (em `sessao.js`) envia e-mail e senha ao Supabase Auth, que devolve um token de acesso válido por cerca de uma hora. Em seguida, `souAdmin()` confere se o usuário está na tabela `admins`; se não estiver, a sessão é encerrada.

**Segurança:**
- As senhas são verificadas pelo Supabase Auth (armazenadas com hash e com limite de tentativas no servidor). O código do site nunca vê nem guarda a senha.
- A mensagem de erro é sempre "E-mail ou senha incorretos", sem revelar se o e-mail existe.
- O token fica no `sessionStorage`, que é apagado ao fechar a aba. Ele é renovado automaticamente antes de expirar, e o botão "Sair" invalida a sessão também no servidor.
- O cadastro de novas contas fica desativado no Supabase: só existem os usuários criados pelo responsável.
- A página do painel tem a mesma CSP do site e a marcação `noindex`, para não aparecer em buscadores.

### Etapa 8 — Alterações feitas pelo painel

**O que acontece:** o administrador pode esconder ou mostrar produtos, editar nome, tipo, categoria e preços, criar e excluir produtos, e gerenciar supermercados. Cada ação envia o token junto com a requisição (`api.js`). Salvar um produto chama a função do banco `salvar_produto()`, que grava o produto e todos os seus preços numa **única transação**: ou tudo é salvo, ou nada é.

**Segurança:**
- **Validação dupla:** o formulário é conferido no navegador (`formulario.js`), para dar mensagens claras, e de novo no banco, que é quem decide.
- O banco confere a permissão de **cada** operação (etapa 9). Esconder um botão no navegador não daria acesso a nada: sem ser administrador, a operação é recusada pelo servidor.
- Com as regras do banco, uma alteração sem permissão não dá erro: ela apenas não altera nenhuma linha. A função `exigirAlteracao()` transforma isso num erro visível, para o administrador nunca achar que salvou algo que não foi salvo.
- A exclusão pede um segundo clique de confirmação.

### Etapa 9 — Banco de dados (onde a segurança é garantida)

**O que acontece:** `supabase/schema.sql` cria quatro tabelas: `supermercados`, `produtos`, `precos` (preço de cada produto em cada mercado, em centavos) e `admins`.

**Segurança:**
- **Row Level Security (RLS)** ativado em todas as tabelas:
  - visitantes anônimos podem **apenas ler** supermercados, produtos visíveis e os preços deles;
  - **alterar** exige usuário logado **e** presente na tabela `admins` (função `eh_admin()`);
  - a tabela `admins` não pode ser alterada pela API, apenas direto no painel do Supabase. Um usuário comum não consegue se promover.
- **Defesa em profundidade:** além das regras, as permissões de escrita foram removidas do papel anônimo (`revoke`).
- **Restrições `check`** repetem as validações do JavaScript (formato dos IDs, tamanho dos textos, faixa de preço). Mesmo requisições feitas fora do site são recusadas se os dados forem inválidos.
- **Chaves estrangeiras** com `on delete cascade`: ao excluir um produto ou mercado, os preços ligados a ele também são removidos, sem deixar registros órfãos.
- A função `salvar_produto()` roda com as permissões de quem a chamou (`security invoker`), então as regras de acesso continuam valendo dentro dela. Visitantes anônimos não podem executá-la.
- Todas as funções usam `set search_path = ''`, o que impede que um objeto com o mesmo nome em outro esquema seja usado no lugar do correto.

---

## Resumo das camadas de segurança

| Ameaça | Onde é bloqueada |
|---|---|
| Injeção de código na página (XSS) | CSP (etapa 1) e inserção de texto só por `textContent` (etapa 4) |
| Scripts ou pacotes de terceiros | CSP e ausência de bibliotecas (etapa 1) |
| Dados inválidos ou adulterados | Validação no navegador (etapa 3) e restrições do banco (etapa 9) |
| Prototype pollution | Leitura com `Object.keys`, `Map` e objetos sem protótipo (etapa 3) |
| Endereço (`#`) manipulado | Aceito só se for um tipo existente (etapa 5) |
| `localStorage` adulterado | Revalidado a cada leitura (etapa 6) |
| Visitante ou usuário comum alterando dados | Row Level Security e `eh_admin()` no banco (etapa 9) |
| Senha exposta ou adivinhada | Supabase Auth, mensagem genérica, sessão curta (etapa 7) |
| Vazamento de detalhes internos | Mensagens de erro fixas (etapa 2) |

**Limitações conhecidas:**
- O GitHub Pages não permite configurar cabeçalhos HTTP. Por isso a CSP está numa tag `<meta>`, que não suporta a diretiva `frame-ancestors` (proteção contra o site ser exibido dentro de outro). Em uma hospedagem com cabeçalhos configuráveis, a CSP iria para o cabeçalho.
- A chave pública do Supabase fica visível no código. Isso é esperado: ela não dá nenhum poder além do que as regras do banco permitem.

## Testes

São 36 testes automatizados com o executor nativo do Node.js (`node:test`), rodados com `npm test`. Eles cobrem a validação dos dados (inclusive entradas maliciosas, como `<script>` em IDs e `__proto__`), o agrupamento por tipo, a busca, a leitura das embalagens, a comparação por preço por quilo, os totais da lista de compras e a validação dos formulários do painel.

As regras do banco também foram testadas num PostgreSQL, simulando visitante anônimo, usuário comum e administrador: os dois primeiros não conseguiram inserir, alterar, se promover a administrador nem ver produtos escondidos; o administrador conseguiu todas as operações; e valores inválidos foram recusados pelo banco.
