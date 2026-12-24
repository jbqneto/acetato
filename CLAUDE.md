# Acetato: como operar

Para criar ou editar animações, use as ferramentas MCP `acetato` (`…-guide`, `…-set_scene`, `…-edit_scene`, `…-look`…). Se elas não aparecerem, a página não está aberta: abra http://localhost:4123. Sem o MCP na sessão, use `node cli.mjs list` e `node cli.mjs call <ferramenta> @arquivo.json`.

Há duas abas com ferramentas próprias: Animação (as acima) e Desenho (`paint_*`). A lista é a mesma nas duas; chamar uma ferramenta da outra aba troca a página e pede para repetir a chamada.

- Para desenhar, leia `paint_guide`, pinte por etapas com `paint_draw` e confira com `paint_look`. Imagem anexada no chat: copie o arquivo para `assets/` e use `paint_reference {src:"assets/nome.png"}`.
- Leia `guide` antes da primeira criação e `get_scene` antes de editar: o usuário também mexe na cena, e "esta camada" é a que está em `ui.selected`.
- Edições pequenas vão por `edit_scene`, não por `set_scene`.
- Depois de editar, olhe com `look`, inclusive no meio das transições, e corrija antes de responder.
- Não edite `projects/*.json` nem `drawings/*.json` com a página aberta: ela sobrescreve o arquivo.
