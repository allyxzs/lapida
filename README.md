<div align="center">
  <img src="assets/logo.svg" alt="Logo do Lápida" width="310" />
  <h3>O estúdio onde dados bagunçados ganham forma.</h3>
  <p>CSV entra. Receita acontece. Clareza sai.</p>
  <p><img src="https://img.shields.io/badge/versão-0.1.0-C8F35C?style=flat-square" alt="versão 0.1.0" /> <img src="https://img.shields.io/badge/Python-FastAPI-1A1C17?style=flat-square" alt="Python FastAPI" /> <img src="https://img.shields.io/badge/React-TypeScript-1A1C17?style=flat-square" alt="React TypeScript" /> <img src="https://img.shields.io/badge/CSV-DuckDB-1A1C17?style=flat-square" alt="CSV DuckDB" /></p>
</div>

---

## Seu CSV, sem ruído

O **Lápida** é uma aplicação local para limpar e padronizar arquivos CSV. Você escolhe as ações, vê uma prévia do resultado e guarda as etapas em uma receita JSON para repetir o trabalho em outro arquivo. Nada é enviado a um serviço de terceiros: a API roda na sua máquina e os arquivos são mantidos em memória durante a sessão.

<div align="center"><img src="assets/demo.gif" alt="Demonstração ilustrada: importar CSV, aplicar transformações e exportar" width="850" /></div>

### A bancada

<div align="center"><img src="assets/studio.png" alt="Prévia ilustrada da interface do estúdio Lápida" width="900" /></div>

| Etapa | O que você faz |
|:--|:--|
| **01 · Importe** | Arraste um `.csv` ou carregue o arquivo de exemplo. |
| **02 · Transforme** | Remova espaços e duplicatas, padronize maiúsculas, substitua/preencha valores, filtre linhas e renomeie colunas. |
| **03 · Confira** | Alterne entre antes e depois; veja quantas linhas e células foram afetadas em cada etapa. |
| **04 · Reutilize** | Baixe o CSV limpo e a receita JSON; importe a receita em outro arquivo compatível. |

<div align="center"><img src="assets/recipe.png" alt="Prévia ilustrada de uma receita de limpeza com auditoria de mudanças" width="900" /></div>

> As imagens e a animação ilustram o fluxo e o visual do produto. Para conferir o resultado exato com seus dados, execute a aplicação localmente.

## Experimente em sua máquina

**Requisitos:** Python 3.11+ e Node.js 20+.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e .
uvicorn lapida.api:app --reload
```

Em outro terminal:

```bash
cd web
npm ci
npm run dev
```

Abra **http://localhost:5173** e clique em **Testar com exemplo**. O backend usa `http://localhost:8000`; se necessário, ajuste `VITE_API_URL` no ambiente do Vite. No Windows, ative o ambiente com `.venv\Scripts\activate`.

## Uma receita que se repete

O arquivo [`examples/receita.json`](examples/receita.json) demonstra o formato:

```json
{
  "version": 1,
  "steps": [
    { "op": "trim", "column": "nome" },
    { "op": "fill", "column": "email", "value": "não informado" },
    { "op": "drop_duplicates" }
  ]
}
```

As etapas são aplicadas **na ordem mostrada**. A prévia não altera o CSV original; você pode ajustar a receita e repetir. O download do CSV inclui BOM UTF-8 para facilitar abertura em planilhas.

## Como funciona

```mermaid
flowchart LR
    A[CSV] --> B[Leitura e prévia]
    B --> C[Receita JSON]
    C --> D[Transformações em memória]
    D --> E[CSV limpo]
    D --> F[Resumo por etapa]
```

- **Backend:** FastAPI recebe o arquivo; DuckDB detecta o formato e lê o CSV. Transformações determinísticas são aplicadas em Python.
- **Frontend:** React e TypeScript organizam a bancada, a prévia, os controles e os downloads.
- **Limites da v0.1:** CSV UTF-8 de até 20 MB e 50.000 linhas; até 30 ações por receita; as primeiras 10 linhas aparecem na prévia. Sessões em memória expiram em 1 hora e reiniciar o backend remove os arquivos carregados. Não há conta nem sincronização na nuvem.

### API

| Rota | Uso |
|:--|:--|
| `GET /api/health` | Estado da aplicação |
| `POST /api/datasets` | Upload multipart com campo `file` |
| `POST /api/datasets/{id}/preview` | Prévia e auditoria com receita JSON |
| `POST /api/datasets/{id}/export` | Download do CSV transformado |

## Testes

```bash
pip install -e '.[test]'
pytest -q
cd web && npm ci && npm run build
```

<div align="center"><sub>Feito por <a href="https://github.com/allyxzs">allyxzs</a> · Licença MIT · v0.1.0</sub></div>
