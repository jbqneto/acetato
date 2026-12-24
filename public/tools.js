// Ferramentas que a página oferece ao agente via WebMCP.
import { guideFor, lang, say } from './i18n.js';
import * as E from './engine.js';
import { SFX } from './sounds.js';

let app, state;
export const use = (a) => { app = a; state = a.state; };

const text = (t) => ({ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t) });
const r1 = (n) => Math.round(n * 10) / 10;

export const GUIDE = `# Acetato: formato da cena
cena = {name, width, height, fps, duration, background, layers:[...]}. background: "#hex", degradê ou null (transparente). layers[0] fica atrás; a última fica na frente. lang: "pt" ou "en", separador dos números em {value}. Tempo em segundos, ângulo em graus, medidas em px da cena.

## Camada
{id, type, name?, start, end, x, y, ...props}
type: ${E.TYPES.join(' | ')}. "null" é invisível: use como parent para mover um grupo ou fazer câmera.
x,y = centro da forma. Em texto: y = centro do bloco; x = centro, borda esquerda ou direita, conforme align. Em path: origem do desenho d.
Comuns: scale, scaleX, scaleY, rotation, skewX, opacity, blur, originX/originY (pivô 0..1, padrão .5), wipe (0..1) + wipeDir (right|left|down|up), blend (multiply, screen...), shadow {x,y,blur,color}, hidden.
text: text (\\n quebra linha), font (qualquer família do Google Fonts), size, weight, italic, align, tracking (px), lineHeight, maxWidth. Contador: text "R$ {value}" + value animado + decimals.
rect: width, height, radius. ellipse: width, height. polygon: width, height, sides, inner (<1 vira estrela). path: d (SVG). image: src, width, height, radius, fit (cover|contain). Arquivos enviados ficam em assets/. 3d: ver a seção 3D.
Pintura: fill, stroke, strokeWidth. Cor "#hex" ou {type:"linear"|"radial", angle, stops:[[0,"#.."],[1,"#.."]]}. Traço: trimStart, trimEnd, trimOffset (0..1), cap, dash.
parent: id (herda posição, rotação, escala e opacidade; x,y passam a ser relativos ao pai).
matte: id (a camada só aparece onde a outra tem tinta; matteInvert inverte; a camada usada como matte costuma ter hidden:true).

## Animação
keys: {prop: [{t, v, ease}]}. t é RELATIVO ao start da camada; ease é a curva de CHEGADA nesse keyframe. Animáveis: ${Object.keys(E.PROPS).filter((p) => E.PROPS[p].anim).join(', ')}. Cores, degradês e paths de mesma estrutura também se interpolam.
ease: ${Object.keys(E.EASES).join(', ')} ou [x1,y1,x2,y2].
in / out: {preset, by, duration, stagger, order, ease, delay, from:{...}}. Presets: ${Object.keys(E.PRESETS).join(', ')} (draw pede stroke).
  by (texto): char | word | line. Em camada com repeat, o stagger vale por cópia. order: ${E.ORDERS.join(' | ')}.
  from ajusta ou substitui o preset: x, y, scale, scaleX, scaleY, rotation, opacity, blur, wipe, trim, fill (cor), clip.
  out termina em end. Coloque end no instante em que a camada deve ter sumido.
loop: [{prop, amp, period, wave: sine|noise|drift, phase, spread}]. drift soma amp a cada period (giro contínuo). spread defasa as cópias. Em texto, by: char|word|line aplica o loop a cada unidade (x, y, rotation, scale, opacity) e spread defasa as letras.
squash: (0 = desligado; 1 = normal) estica na direção do movimento e achata na batida, sozinho, a partir do x,y da própria camada. Com originY:1 a camada fica apoiada no chão.
lag: segundos de atraso em relação ao parent (inércia; em corrente, soma). parallax: quanto do deslocamento do parent a camada acompanha (0 parada, 1 junto, >1 mais perto da câmera).
repeat: {count, x, y} linha · {count, cols, x, y} grade · {count, radius, arc, angle, orient} círculo. Extras: rotation, scale, opacity (acumulam), delay (atrasa os keyframes de cada cópia), centered:false.

## Receitas: o nome que a pessoa usa e como fazer
A apresentação da página ("Ver a apresentação", no menu de projetos) mostra cada um com o nome.
fade in / fade out: preset fade. slide: in.from {x:-1500}, outExpo; sai com inExpo. pop: preset pop + outBack. blur / foco: in.from {blur:60, opacity:0}. mask / reveal: preset reveal; por trás de outra forma, matte.
stagger / cascata: by + stagger .03 a .09 (em repeat, por cópia). typewriter: preset fade, by char, stagger .05, duration .01. wave: loop [{prop:"y", by:"char", amp:40, period:.9, spread:-.16}].
bounce / quicar: queda com ease outBounce; ou parábolas: keys.y sobe com [.3333,.6667,.6667,1] e desce com [.3333,0,.6667,.3333], cada salto mais baixo e mais curto; segure ~.05 s no chão. Some squash:1.
squash & stretch: squash; à mão, scaleX = 1/scaleY para manter o volume.
anticipation: ease inBack ou inOutBack; ou um keyframe curto no sentido contrário antes da ação.
overshoot / mola: outBack (leve), spring (médio), outElastic (forte).
follow through / inércia: filhos em corrente com lag .04 a .08; o pai para e eles chegam depois.
easing: linear = máquina; out = chega e pousa; in = parte e some; inOut = vai de um ponto a outro.
float: loop y sine, amp 10 a 50, period 2 a 4. wiggle / tremor: loop noise em x, y e rotation, period .1 (nervoso) a 1 (orgânico). giro contínuo: loop rotation drift amp 360.
parallax: null "camera" com keys.x; cenário com parent:"camera" e parallax .1 ao fundo, .5 no meio, 1.4 na frente.
morph: keys.d entre paths com os mesmos comandos; amostre as formas com o mesmo número de pontos, começando no mesmo ângulo.
trim path: keys.trimEnd 0→1 desenha; depois trimStart 0→1 apaga. rastro: repeat com delay e opacity. contador: "{value}".

## 3D (three.js)
Camada {type:"3d", x, y, width, height, ...}: o objeto é enquadrado na caixa width x height e vira uma imagem na pilha, então keys, in/out, loop, repeat, parent, matte, blur, shadow e blend valem como nas outras. Pode passar da caixa sem cortar. Uma camada 3d não atravessa outra: o que precisa se encobrir ou se tocar vai na MESMA camada, em parts.
Objeto único: shape ${E.SOLIDS.join(' | ')}. depth = profundidade em proporção à altura (padrão .3; cubo = 1; em torus é a grossura). bevel 0..1 arredonda as quinas de box, text e path. text: text, font, weight, italic. path: d (SVG, com furos). src: "assets/x.glb" (modelo pronto; fill tinge; clip escolhe a animação dele pelo nome) ou uma imagem, colada na frente de box ou em volta de sphere e cylinder.
Giro: rotateY gira como num prato (positivo mostra o lado esquerdo do objeto), rotateX tomba (positivo mostra o topo), rotation gira no plano da tela. Vale em keys, loop e in/out.from. Preset turn: entra girando.
Câmera e luz: fov (30 padrão; 10 quase sem perspectiva; 60 dramático), light (1), floor 0..1 (sombra num chão, sob o objeto; pede rotateX > 0). Material: fill (só cor lisa), metalness 0..1, roughness 0..1 (.1 espelha, .4 plástico, .9 fosco).
parts: [{name, shape, size:[larg, alt, prof], pos:[x,y,z], rot:[graus], scale, color, opacity, metalness, roughness, bevel, radius, explode:[x,y,z], text, font, d, src, keys}]. Unidade livre (mm, por exemplo): o conjunto é enquadrado montado. Aqui y sobe, z vem para a câmera, e pos é o centro da peça. radius arredonda os cantos da chapa vista de frente. Cilindro fica em pé; rot [90,0,0] o deita para a câmera. keys da peça: pos, rot, scale, color, opacity.
Vista desmontada: cada peça tem explode (quanto se afasta) e a camada anima explode 0→1. Sem explode na peça, ela se afasta do centro.
Receitas 3D: logo ou título: shape text ou path, bevel .2, balanço de rotateY entre -35 e 25. produto: parts em medidas reais, 5 a 9 peças, monta, gira, desmonta devagar e segura 1,5 s. giro contínuo: loop rotateY drift amp 360 period 8. card que vira: box com src, depth .04, rotateY -180→0. órbita: keys.pos da peça em 4 ou mais pontos do círculo, linear.
Direção 3D: ângulo de 3/4 (rotateX 12 a 28, rotateY -25 a -45) lê melhor que de frente. O objeto ocupa 60 a 70% do quadro. Uma cor de destaque, para a peça que está em ação. Metal grande com roughness de .3 para cima. Peça clara em fundo claro some: escureça um dos dois. Algo sempre em movimento lento. Cada camada 3d custa mais que uma 2D; prefira poucas.

## Som
Camada {id, type:"sound", sfx, start, volume (0..4, padrão 1), pitch (semitons), pan (-1..1), fadeIn, fadeOut, repeat:{count, delay}}. end é opcional: sem ele vale a duração natural; com ele o efeito estica. Arquivo próprio: src no lugar de sfx (música, gravação).
O efeito começa em start, mas o ponto forte vem depois. Para bater com a imagem: start = instante do evento - pico. sfx (duração; pico em s): ${Object.entries(SFX).map(([k, x]) => `${k} (${x.dur}; ${+(x.dur * x.peak).toFixed(2)})`).join(', ')}.
Use: whoosh/swish em entradas, saídas e câmera; pop/boing em elementos que crescem ou quicam; thud/impact em pousos e títulos; type/tick com repeat no mesmo ritmo do stagger de letras ou contador; riser termina no clímax; ding/sparkle na assinatura. Poucos e baixos (volume .2 a .7) soam melhor que um em cada movimento.

## Direção
Um quadro bem composto vem antes do movimento: hierarquia (o que se lê primeiro), contraste, espaço vazio e repetição de fontes e cores.
Animação com peso: antecipação, ação, follow through; depois uma ação secundária discreta (sombra, rastro, som) que reforce a principal. Varie a duração das cenas: tempo igual em tudo não conta história.
Planeje os tempos antes. Entradas de 0,4 a 0,9 s com out/outExpo; saídas mais curtas com in/inExpo. Sobreponha as ações em 0,1 a 0,2 s. Deixe ~0,3 s por palavra para leitura. Varie os presets: tudo em fade no centro parece genérico.
Depois de editar, SEMPRE use look nos momentos-chave (inclusive no meio das transições) e corrija o que estiver cortado, sobreposto ou ilegível.`;

async function look({ times, width } = {}) {
  await E.preload(state.scene);
  const s = state.scene, last = s.duration - 1 / s.fps;
  const ts = (times?.length ? times : Array.from({ length: 6 }, (_, i) => ((i + 0.5) / 6) * s.duration)).slice(0, 16).map((t) => Math.min(last, Math.max(0, +t || 0)));
  const wide = s.width >= s.height, cols = Math.min(ts.length, ts.length === 1 ? 1 : wide ? (ts.length <= 4 ? 2 : ts.length <= 9 ? 3 : 4) : 6), rows = Math.ceil(ts.length / cols);
  const tw = Math.round(Math.min(width || 1600 / cols, 1600 / cols, (ts.length === 1 ? 1200 : 760) * (s.width / s.height))), k = tw / s.width, th = Math.round(s.height * k), bar = 22, gap = 6;
  const sheet = new OffscreenCanvas(cols * (tw + gap) - gap, rows * (th + bar + gap) - gap).getContext('2d'), tile = new OffscreenCanvas(tw, th).getContext('2d');
  sheet.fillStyle = '#eceded'; sheet.fillRect(0, 0, sheet.canvas.width, sheet.canvas.height);
  ts.forEach((t, i) => {
    const x = (i % cols) * (tw + gap), y = Math.floor(i / cols) * (th + bar + gap);
    E.render(tile, s, t, k);
    sheet.fillStyle = '#22262a'; sheet.font = '600 14px sans-serif'; sheet.fillText(`${t.toFixed(2)} s`, x + 4, y + 16);
    if (!s.background) { sheet.fillStyle = '#9aa09b'; sheet.fillRect(x, y + bar, tw, th); }
    sheet.drawImage(tile.canvas, x, y + bar);
  });
  const blob = await sheet.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
  const data = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
  // Caixas de repouso (sem in/out) ajudam a conferir alinhamento sem adivinhar pela imagem.
  const boxes = ts.length > 2 ? [] : ts.map((t) => `${t.toFixed(2)} s: ` + s.layers.filter((l) => !l.hidden && E.isVisual(l) && E.visibleAt(l, t)).map((l) => {
    const q = E.quadOf(s, l, t), X = q.map((p) => p.x), Y = q.map((p) => p.y), a = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)].map(r1);
    return `${l.id} [${a.join(', ')}]${a[0] < 0 || a[1] < 0 || a[2] > s.width || a[3] > s.height ? say(' (passa da borda)') : ''}`;
  }).join('; '));
  return [{ type: 'image', data, mimeType: 'image/jpeg' }, ...(boxes.length ? [text(`Caixas em repouso [esq, topo, dir, base]\n${boxes.join('\n')}`)] : [])];
}
const report = async (msg, warnings, times) => [text([msg, ...warnings.map((w) => say`Aviso: ${w}`)].join('\n')), ...(times?.length ? await look({ times }) : [])];

// Mescla: campos novos substituem; null apaga; keys mescla por propriedade.
export function mergeLayer(old, patch) {
  const l = { ...old };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null && k !== 'fill' && k !== 'stroke') delete l[k];
    else if (k === 'keys') { l.keys = { ...old.keys, ...v }; for (const p of Object.keys(l.keys)) if (l.keys[p] === null) delete l.keys[p]; }
    else l[k] = v;
  }
  return l;
}

const LOOK = { type: 'array', items: { type: 'number' }, description: 'Instantes (s) para devolver como imagem depois da edição' };
export const TOOLS = {
  guide: ['Manual do formato da cena, presets, curvas e direção de movimento. Leia antes da primeira criação.', {}, async () => [text(guideFor(GUIDE))]],
  get_scene: ['Cena atual em JSON, mais o que o usuário tem selecionado, o instante do cursor e o último export. Leia antes de editar: o usuário também mexe na cena.', {}, async () => [text({ scene: state.scene, ui: { selected: state.sel, time: r1(state.T * 10) / 10, playing: state.playing }, canUndo: state.undo.length, export: state.export })]],
  set_scene: ['Substitui a cena inteira e começa a tocar. Com "name" diferente do atual, vira um projeto novo e o anterior fica salvo.', { scene: { type: 'object', description: 'Cena completa (ver guide)' }, look: LOOK }, async ({ scene, look: t }) => {
    if (!scene || !Array.isArray(scene.layers)) throw new Error(say('scene.layers deve ser uma lista'));
    const w = await app.apply({ lang: !scene.name || scene.name === state.scene.name ? state.scene.lang : lang, ...scene, name: scene.name || state.scene.name }, say`criou a cena com ${scene.layers.length} camadas`, app.AGENT, scene.layers.map((l) => l.id));
    app.play(false); app.seek(0); app.play(true);
    return report(say`Cena "${state.scene.name}" no ar: ${state.scene.layers.length} camadas, ${state.scene.duration} s.`, w, t);
  }, ['scene']],
  edit_scene: ['Edita parte da cena: ajustes gerais, camadas novas ou alteradas (mescladas por id), remoções e ordem. Um passo de desfazer por chamada.', {
    settings: { type: 'object', description: 'width, height, fps, duration, background' },
    upsert: { type: 'array', items: { type: 'object' }, description: 'Camadas por id. Só os campos enviados mudam; null apaga o campo; keys mescla por propriedade. Id novo entra na frente.' },
    remove: { type: 'array', items: { type: 'string' }, description: 'ids a remover' },
    order: { type: 'array', items: { type: 'string' }, description: 'ids de trás para a frente' }, look: LOOK,
  }, async ({ settings = {}, upsert = [], remove = [], order, look: t }) => {
    const s = structuredClone(state.scene), { layers: _, name: __, ...rest } = settings;
    Object.assign(s, rest);
    const lost = remove.filter((id) => !s.layers.some((l) => l.id === id));
    if (lost.length) throw new Error(say`camadas não encontradas: ${lost.join(', ')}`);
    s.layers = s.layers.filter((l) => !remove.includes(l.id));
    for (const p of upsert) {
      const i = s.layers.findIndex((l) => l.id === p.id);
      if (i >= 0) s.layers[i] = mergeLayer(s.layers[i], p);
      else if (!p.type) throw new Error(say`camada "${p.id}" não existe; para criar, informe type`);
      else s.layers.push(mergeLayer({}, p));
    }
    if (order) { const at = (l) => { const i = order.indexOf(l.id); return i < 0 ? Infinity : i; }; s.layers = s.layers.map((l, i) => [l, i]).sort((a, b) => (at(a[0]) === at(b[0]) ? a[1] - b[1] : at(a[0]) - at(b[0]))).map((q) => q[0]); }
    const what = [upsert.length && say`${upsert.length} editada(s)`, remove.length && say`${remove.length} removida(s)`, order && say('ordem'), Object.keys(rest).length && say('ajustes gerais')].filter(Boolean).join(', ') || say('nada mudou');
    const w = await app.apply(s, say`editou: ${what}`, app.AGENT, upsert.map((l) => l.id));
    return report(say`Pronto: ${what}.`, w, t);
  }],
  look: ['Mostra a animação como imagem: um quadro ou uma folha com vários instantes. Com 1 ou 2 instantes, devolve também a caixa de cada camada.', { times: { type: 'array', items: { type: 'number' }, description: 'Instantes em segundos, até 16. Padrão: 6 distribuídos.' }, width: { type: 'number', description: 'Largura de cada quadro em px' } }, look],
  playback: ['Controla o player que o usuário vê.', { action: { type: 'string', enum: ['play', 'pause', 'seek'] }, time: { type: 'number' }, select: { type: 'string', description: 'id da camada a selecionar' } }, async ({ action, time, select }) => {
    if (action === 'pause' || action === 'seek') app.play(false);
    if (time !== undefined) app.seek(time);
    if (select !== undefined) { if (select && !app.layer(select)) throw new Error(say`camada "${select}" não existe`); app.select(select || null); }
    if (action === 'play') app.play(true);
    return [text(say`${state.playing ? say('Tocando') : say('Pausado')} em ${state.T.toFixed(2)} s`)];
  }],
  history: ['Desfaz ou refaz a última edição, do usuário ou do agente.', { action: { type: 'string', enum: ['undo', 'redo'] } }, async ({ action }) => {
    const ok = action === 'redo' ? app.timeTravel('redo', 'undo', say('refez'), app.AGENT) : app.timeTravel('undo', 'redo', say('desfez'), app.AGENT);
    return [text(ok ? say('Feito.') : say('Não há o que desfazer ou refazer.'))];
  }, ['action']],
  project: ['Lista, abre ou cria projetos. Tudo é salvo sozinho.', { action: { type: 'string', enum: ['list', 'open', 'new'] }, name: { type: 'string' }, settings: { type: 'object', description: 'Para new: width, height, fps, duration, background' } }, async ({ action, name, settings }) => {
    if (action === 'open') await app.openProject(name);
    else if (action === 'new') await app.newProject({ ...settings, name });
    else return [text((await app.projects()).map((p) => p.name).join('\n') || say('Nenhum projeto salvo.'))];
    return [text(say`Projeto aberto: ${state.scene.name}`)];
  }, ['action']],
  export_video: ['Exporta para arquivo: mp4 (H.264) ou webm (fundo transparente, para sobrepor em editores), com a trilha sonora. Se responder "em andamento", chame de novo para acompanhar.', { format: { type: 'string', enum: ['mp4', 'webm'] }, scale: { type: 'number', description: '1 = tamanho da cena; 2 = dobro' } }, async ({ format = 'mp4', scale = 1 }) => {
    if (!state.export?.running && !(state.export?.unread)) { app.exportVideo(format, scale).catch(() => {}); state.export.unread = true; }
    const x = state.export;
    for (let i = 0; i < 100 && x.running; i++) await new Promise((r) => setTimeout(r, 200)); // o WebMCP corta chamadas em 30 s
    if (x.running) return [text(say`Em andamento: ${x.done} de ${x.total} quadros.`)];
    x.unread = false;
    if (x.error) throw new Error(x.error);
    return [text(say`Vídeo pronto: ${x.path}`)];
  }],
};
