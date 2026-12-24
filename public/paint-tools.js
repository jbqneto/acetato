// Ferramentas da aba Desenho que a página oferece ao agente via WebMCP.
import { guideFor, say } from './i18n.js';
import * as P from './paint.js';

let app, state;
export const use = (a) => { app = a; state = a.state; };
const text = (t) => ({ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t) });

export const GUIDE = `# Acetato · Desenho: como pintar
Você pinta numa tela de verdade, com camadas, e a pessoa vê cada traço nascer. Medidas em px da tela, origem no canto de cima à esquerda. Cores "#rrggbb" ou "#rrggbbaa". Tudo entra por paint_draw({ops:[...], label}): as operações rodam em ordem, cada chamada é um passo de desfazer, e se uma estiver errada nenhuma é aplicada.

## Fluxo
1. paint_get: veja o tamanho, as camadas e se há referência. A pessoa também pinta.
2. paint_project new para um desenho novo (não pinte por cima do trabalho da pessoa sem ela pedir).
3. Pinte em etapas, do fundo para a frente e do grande para o pequeno: fundo, massas de cor, sombra e luz, contornos, detalhes, brilhos. Uma camada por assunto.
4. A cada etapa, paint_look. Aproxime com region nas partes difíceis (rosto, mãos). Corrija antes de seguir. Compare com a referência: paint_look {source:"reference"}.

## Operações
Comuns a quase todas: layer (id; padrão = camada ativa), opacity 0..1, blend (${Object.keys(P.BLENDS).join(', ')}), clip (caminho SVG que limita a tinta, ou "selection"), mask (id de outra camada: só pinta onde ela tem tinta), lock:true (só pinta onde esta camada já tem tinta), erase:true (apaga em vez de pintar).
- stroke {brush, color, size, points:[x,y,x,y,...] ou [[x,y,pressão],...] | lines:[[...],[...]] | d:"caminho SVG", taper 0..0.5 ou [início,fim], smooth}. lines pinta vários traços iguais de uma vez: use para cabelo, hachura, grama. Pincéis: ${Object.entries(P.BRUSHES).map(([k, b]) => `${k} (${b.pt})`).join(', ')}. ink afina nas pontas; oil mostra as cerdas e gasta a tinta; airbrush acumula: bom para sombra.
- smudge {points|d, size, strength 0..1}: arrasta a tinta que já está na camada; use para fundir tons de pele.
- path {d, fill, stroke, strokeWidth, x, y, scale, blur}; rect {x, y, width, height, radius, fill, stroke}; ellipse {x, y = centro, width, height}; line {x, y, x2, y2, stroke, strokeWidth}; polygon {points}. blur deixa a borda macia.
- fill {fill}: a camada inteira. fill e stroke aceitam degradê: {type:"linear", from:[x,y], to:[x,y], stops:[[0,"#..."],[1,"#..."]]} ou {type:"radial", at:[x,y], r, stops}.
- bucket {x, y, color, tolerance, all}: balde. text {text, x, y = linha de base, size, color, font (Google Fonts), weight, italic, align, rotation}.
- pixels {x, y, scale, palette:{"a":"#..."}, rows:["a12b3.4"]}: grade de pixels. Letra seguida de número repete; "." é vazio. scale = px da tela por célula.
- trace {cols, x, y, width, height, palette:["#..."] ou colors:n, tone, dither 0..1, adjust:{brightness, contrast, saturate, ...}, crop:[x,y,w,h]}: recria a referência em blocos. palette troca cada bloco pela cor mais parecida. tone:true ignora a cor e usa a palette como rampa do escuro para o claro: é o jeito de mudar o clima da imagem.
- image {src: "reference" | URL | "assets/...", x, y, width, height}.
- filter {${Object.entries(P.FILTERS).map(([k, u]) => `${k}: ${u}`).join(', ')}, clip}; transform {x, y, scale, rotation, flipX, flipY, cx, cy}; clear {clip}.
- layer {id, name, opacity, blend, visible, index, active}: cria (acima da ativa, que passa a ser ela) ou altera; index 0 é o fundo. duplicate_layer {id, to}, merge_layer {id} (junta com a de baixo), delete_layer {id}. canvas {width, height, scale:true} muda o tamanho.

## Pixel art
Crie a tela no tamanho em pixels (por exemplo 128×192): a página amplia sozinha e o pincel padrão vira pixel de tamanho 1. Desenhe com pixels, rect e stroke {brush:"pixel"}. paint_read devolve a imagem como texto no formato de pixels: leia um trecho, mude e devolva. Paleta curta (8 a 24 cores), com rampas que mudam de matiz na sombra. Contorno escuro na cor da área, não preto puro.

## Recriar uma imagem ("refaça este quadro no estilo X")
1. A referência chega de três jeitos: a pessoa solta no painel Referência; paint_reference {src} com URL que permita uso externo (upload.wikimedia.org permite) ou data:; no estúdio local, copie o arquivo para a pasta assets/ e use "assets/nome.png". Se você só vê o anexo no chat e não alcança o arquivo, peça para a pessoa soltá-lo na página.
2. Monte a paleta do estilo antes. trace com essa palette dá a base fiel; sozinho ele só recolore. O estilo vem do que você redesenha por cima: roupa, fundo, objetos, luz, contorno, moldura. Faça isso em camadas próprias.
3. Sem referência, estude proporções e desenhe por massas; use paint_look muitas vezes.
Rostos: olhos ficam na metade da cabeça; meça as posições na referência com region antes de pintar por cima. Erro de 2 px num olho já muda a pessoa.

## Gosto
Uma cor dominante e um destaque. Sombra tem cor (fria se a luz é quente). Varie a espessura do traço. Deixe área calma perto do que importa. Evite #000000 e #ffffff puros em área grande.`;

const pack64 = (blob) => new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
async function look({ region, width, layer, source } = {}) {
  const { doc } = state; let src;
  if (source === 'reference') { src = doc.reference; if (!src) throw new Error(say('não há imagem de referência')); }
  else if (layer) { src = P.layerOf(doc, layer)?.canvas; if (!src) throw new Error(say`camada "${layer}" não existe`); }
  else { src = P.canvas(doc.width, doc.height); P.compose(doc, src.getContext('2d')); }
  const [x, y, w, h] = region || [0, 0, src.width, src.height];
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0)) throw new Error(say('region é [x, y, largura, altura]'));
  const crisp = source !== 'reference' && doc.pixel, max = Math.min(1400, width || (crisp || region ? 1000 : 1200)), k = Math.min(max / Math.max(w, h), crisp ? Math.max(1, Math.floor(max / Math.max(w, h))) : region ? 6 : 1);
  const out = P.canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), c = out.getContext('2d');
  c.fillStyle = '#c9cbc7'; c.fillRect(0, 0, out.width, out.height); // cinza = transparente
  c.imageSmoothingEnabled = !crisp; c.imageSmoothingQuality = 'high'; c.drawImage(src, x, y, w, h, 0, 0, out.width, out.height);
  const blob = await new Promise((ok) => out.toBlob(ok, crisp ? 'image/png' : 'image/jpeg', 0.9));
  return [text(say`${source === 'reference' ? say('Referência') : layer ? say`Camada ${layer}` : say('Desenho')}, região ${x},${y} ${w}×${h} px, ${+k.toFixed(2)}× no tamanho da imagem.`), { type: 'image', data: await pack64(blob), mimeType: blob.type }];
}
const REGION = { type: 'array', items: { type: 'number' }, description: '[x, y, largura, altura] em px' };
export const TOOLS = {
  paint_guide: ['Desenho: manual das operações de pintura, pincéis, pixel art e como recriar uma imagem em outro estilo. Leia antes do primeiro desenho.', {}, async () => [text(guideFor(GUIDE))]],
  paint_get: ['Desenho: estado atual (tamanho, camadas de baixo para cima, camada ativa, seleção da pessoa, referência e cores).', {}, async () => {
    const { doc } = state, b = doc.selection?.points, xs = b?.map((p) => p[0]), ys = b?.map((p) => p[1]);
    return [text({ name: doc.name, width: doc.width, height: doc.height, pixel: doc.pixel, active: doc.active, layers: doc.layers.map(({ canvas, ...l }) => l), selection: b ? [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].map(Math.round) : null, reference: doc.reference ? { width: doc.reference.width, height: doc.reference.height } : null, undo: state.undo.length })];
  }],
  paint_draw: ['Desenho: pinta na tela. Executa uma lista de operações (stroke, path, pixels, trace, layer, filter...) descritas em paint_guide; a pessoa vê os traços aparecerem.', {
    ops: { type: 'array', items: { type: 'object' }, description: 'Operações em ordem, cada uma com "op"' }, label: { type: 'string', description: 'O que foi pintado, em poucas palavras; aparece para a pessoa' }, instant: { type: 'boolean', description: 'true pula a animação dos traços' }, look: { type: 'boolean', description: 'true devolve a imagem depois de pintar' },
  }, async ({ ops, label, instant, look: see }) => {
    if (!Array.isArray(ops) || !ops.length) throw new Error(say('informe ops'));
    await app.run(ops, say`pintou: ${label || ops.map((o) => o?.op).slice(0, 4).join(', ')}`, { by: app.AGENT, instant });
    return [text(say`Pronto: ${ops.length} operação(ões).${ops.some((o) => o.op === 'trace') ? say` Paleta usada: ${state.doc.traced.join(' ')}` : ''}`), ...(see ? await look() : [])];
  }, ['ops']],
  paint_look: ['Desenho: mostra a tela como imagem, inteira ou uma região ampliada. Também mostra a referência ou uma camada só.', { region: REGION, source: { type: 'string', enum: ['drawing', 'reference'] }, layer: { type: 'string' }, width: { type: 'number', description: 'Lado maior da imagem, até 1400' } }, look],
  paint_read: ['Desenho: lê a tela ou a referência como texto, numa grade de cores, no mesmo formato da operação pixels. Serve para medir posições e editar pixel a pixel.', {
    source: { type: 'string', enum: ['drawing', 'reference'] }, layer: { type: 'string' }, region: REGION, cols: { type: 'number', description: 'Colunas da grade, até 160. Padrão: 1 por pixel quando couber.' }, colors: { type: 'number', description: 'Quantas cores, até 48. Padrão 16.' }, palette: { type: 'array', items: { type: 'string' }, description: 'Usar estas cores' },
  }, async ({ source, layer, region, cols, colors = 16, palette }) => {
    const { doc } = state; let src;
    if (source === 'reference') { src = doc.reference; if (!src) throw new Error(say('não há imagem de referência')); }
    else if (layer) { src = P.layerOf(doc, layer)?.canvas; if (!src) throw new Error(say`camada "${layer}" não existe`); }
    else { src = P.canvas(doc.width, doc.height); P.compose(doc, src.getContext('2d', { willReadFrequently: true })); }
    if (palette && (!palette.length || palette.length > P.KEYS.length || !palette.every(P.isColor))) throw new Error(say`palette tem de 1 a ${P.KEYS.length} cores "#rrggbb"`);
    const crop = region || [0, 0, src.width, src.height];
    if (crop.length !== 4 || !crop.every(Number.isFinite) || !(crop[2] > 0 && crop[3] > 0)) throw new Error(say('region é [x, y, largura, altura]'));
    const n = Math.max(1, Math.min(160, Math.round(cols || crop[2]))), rows = Math.max(1, Math.min(320, Math.round((n * crop[3]) / crop[2])));
    const g = P.readGrid(src, { cols: n, rows, crop, palette, colors: Math.max(2, Math.min(48, colors)) }), at = (i) => (i === 255 ? '.' : P.KEYS[i]);
    return [text({ cols: n, rows: rows, cell: +(crop[2] / n).toFixed(3), palette: Object.fromEntries(g.palette.map((c, i) => [P.KEYS[i], c])), grid: Array.from({ length: rows }, (_, y) => P.pack(Array.from(g.index.subarray(y * n, (y + 1) * n), at))) })];
  }],
  paint_reference: ['Desenho: carrega ou retira a imagem de referência que a pessoa mandou. Aceita URL que permita uso externo, data: ou assets/arquivo (estúdio local).', { src: { type: 'string', description: 'Vazio para retirar' } }, async ({ src }) => {
    const c = src ? await app.loadPicture(src) : null;
    app.setReference(c, app.AGENT);
    return c ? [text(say`Referência: ${c.width}×${c.height} px.`), ...(await look({ source: 'reference', width: 900 })).slice(1)] : [text(say('Sem referência.'))];
  }],
  paint_history: ['Desenho: desfaz ou refaz o último passo, da pessoa ou do agente.', { action: { type: 'string', enum: ['undo', 'redo'] } }, async ({ action }) => [text((action === 'redo' ? app.timeTravel('redo', 'undo', say('refez'), app.AGENT) : app.timeTravel('undo', 'redo', say('desfez'), app.AGENT)) ? say('Feito.') : say('Não há o que desfazer ou refazer.'))], ['action']],
  paint_project: ['Desenho: lista, abre ou cria desenhos. Tudo é salvo sozinho.', { action: { type: 'string', enum: ['list', 'open', 'new'] }, name: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' }, background: { type: ['string', 'null'], description: '"#rrggbb" ou null para transparente' }, pixel: { type: 'boolean', description: 'Pixel art: sem suavizar. Padrão true em telas até 256 px.' } }, async ({ action, name, ...settings }) => {
    if (action === 'open') await app.openProject(name);
    else if (action === 'new') await app.newProject({ ...settings, name });
    else return [text((await app.projects()).map((p) => p.name).join('\n') || say('Nenhum desenho salvo.'))];
    return [text(say`Desenho aberto: ${state.doc.name}, ${state.doc.width}×${state.doc.height} px${state.doc.reference ? say(', com referência') : ''}.`)];
  }, ['action']],
  paint_export: ['Desenho: baixa a imagem no navegador da pessoa.', { format: { type: 'string', enum: ['png', 'jpeg'] }, scale: { type: 'number', description: '1 a 16; use 4 ou mais em pixel art' } }, async ({ format = 'png', scale = 1 }) => [text(say`Baixado: ${await app.exportImage(format, Math.max(1, Math.min(16, Math.round(scale))))} (pasta de downloads do navegador)`)]],
};
