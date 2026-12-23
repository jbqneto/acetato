# Acetato: como operar

Para criar ou editar animações, use as ferramentas MCP `acetato` (`…-guide`, `…-set_scene`, `…-edit_scene`, `…-look`…). Se elas não aparecerem, a página não está aberta: abra http://localhost:4123. Sem o MCP na sessão, use `node cli.mjs list` e `node cli.mjs call <ferramenta> @arquivo.json`.

- Leia `guide` antes da primeira criação e `get_scene` antes de editar: o usuário também mexe na cena, e "esta camada" é a que está em `ui.selected`.
- Edições pequenas vão por `edit_scene`, não por `set_scene`.
- Depois de editar, olhe com `look`, inclusive no meio das transições, e corrija antes de responder.
- Não edite `projects/*.json` com a página aberta: ela sobrescreve o arquivo.
