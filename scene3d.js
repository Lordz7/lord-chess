/* =============================================================================
 * LORD CHESS — cena 3D imersiva (módulo isolado)
 * -----------------------------------------------------------------------------
 * Sem dependência de Firebase, do DOM do jogo ou de chess.js. O jogo manda
 * posições/lances e recebe cliques em casas; todo o visual mora aqui dentro.
 *
 * USO BÁSICO
 *   import { createScene3D } from './scene3d.js';
 *   const cena = await createScene3D(container, {
 *     modelsBaseUrl: 'models/',          // onde estão foxy.glb / scubby.glb
 *     orientation: 'w',                   // 'w' | 'b' (cor de quem olha)
 *     characters: { player: 'foxy', opponent: 'scubby' },
 *     onSquare: (sq) => click(sq),        // clique/toque numa casa ou peça
 *     onStatus: (s) => {},                // {type:'loading'|'ready'|'error', ...}
 *   });
 *   cena.setPosition(fen);
 *
 * THREE.JS
 *   Por padrão o módulo importa three@0.160.1 e o GLTFLoader do jsdelivr,
 *   igual ao resto do jogo. Para injetar (teste offline, bundle, etc.) passe
 *   { THREE, GLTFLoader, SkeletonUtils } nas opções — aí nenhum CDN é tocado.
 *
 * API
 *   setPosition(fenOuMapa, {instant})  FEN completa/parcial ou mapa
 *                                      {e4:'wp', e8:{color:'b',type:'k'}}.
 *                                      Reaproveita as peças que já estão na
 *                                      cena; nunca recria a cena.
 *   getPosition()                      mapa casa -> 'wp'|'bk'|...
 *   setOrientation('w'|'b')            vira tabuleiro, peças e coordenadas.
 *   setCharacters({player, opponent}) 'foxy' | 'scubby' | null por assento.
 *                                      Carrega só o que foi pedido, com estado
 *                                      de carregamento e fallback (cadeira
 *                                      vazia) se o .glb falhar. Devolve Promise.
 *   setHighlights({selected, targets, lastMove, check})
 *                                      selected: 'e2'|null
 *                                      targets: ['e3','e4'] ou
 *                                               [{square:'d5',capture:true}]
 *                                      lastMove: {from,to}|null
 *                                      check: 'e1'|null (casa do rei em xeque)
 *   clearHighlights()
 *   animateMove(lance, opcoes)         Aceita o lance verboso do chess.js
 *                                      ({from,to,color,piece,captured,
 *                                      promotion,flags}) ou um objeto simples
 *                                      {from,to,promotion}. Anima arco visível
 *                                      da peça sincronizado ao braço de quem
 *                                      jogou (o oponente pega e move a peça
 *                                      dele; a pata do jogador move a sua).
 *                                      Captura, en passant, roque (rei e depois
 *                                      a torre) e promoção inclusos.
 *                                      opcoes: {duration, fenAfter, actor:
 *                                      'auto'|'opponent'|'player'|'none'}
 *                                      Devolve Promise que resolve no fim.
 *   setCamera('first'|'elevated')      Primeira pessoa é o padrão: o jogador
 *                                      não vê a própria cabeça/corpo, só as
 *                                      patas na mesa nos cantos inferiores.
 *   setQuality('leve'|'media'|'alta'|numero)
 *                                      Número = pixelRatio (compatível com o
 *                                      seletor atual do jogo: 1 / 1.5 / 2).
 *                                      'leve' desliga sombras e poeira.
 *   playEmote(seat, kind)              Gesto de ~1,8 s que desfaz sozinho:
 *                                      braço levantado para o outro lado da
 *                                      mesa, dedos posados e o emoji grande.
 *                                      O de quem manda é um medalhão em DOM,
 *                                      em espaço de tela e preso para dentro
 *                                      do palco, e a pata levantada também
 *                                      entra no quadro nas telas estreitas —
 *                                      os dois moravam fora da tela no
 *                                      celular. A janela conta quadros
 *                                      pintados, não relógio de parede, então
 *                                      uma travada de parse não engole o gesto.
 *                                      kind: 'thumbUp'|'middle'|'thumbDown'
 *   finishAnimation()                  Corta a animação em andamento e a fila,
 *                                      devolvendo as patas ao repouso. Quem
 *                                      chama deve mostrar a posição certa logo
 *                                      em seguida (setPosition).
 *   setPaused(bool)                    Pausa o loop (aba escondida, etc.).
 *   resize()                           Também é automático via ResizeObserver.
 *   dispose()                          Solta GPU, listeners e o canvas.
 *   ready                              Promise dos personagens iniciais.
 *   preloadModels(keys, {modelsBaseUrl})
 *                                      Exportação do módulo (não da cena):
 *                                      baixa os .glb para o cache de buffers
 *                                      sem parse nem WebGL. O jogo chama isso
 *                                      quando o painel 3D do lobby abre, então
 *                                      quem só joga 2D não baixa 15 MB.
 *
 * CARREGAMENTO DOS MODELOS (o bug do "Preparando suas patas…" eterno)
 *   Antes era loader.loadAsync() puro: sem progresso, sem timeout e sem
 *   retry, com os dois modelos em paralelo disputando a thread principal com
 *   o loop de renderização contínua. Uma conexão que pendurava no meio do
 *   scubby.glb (9,5 MB) deixava a promessa pendurada para sempre, a pílula
 *   nunca sumia e o jogador ficava sem patas, sem emote e com o lance
 *   parecendo teleporte. Agora o download é nosso: fetch com leitura em
 *   pedaços (progresso real na pílula), aborta se ficar 12 s sem byte novo,
 *   tenta até 3 vezes com cache-bust, e o parse também tem prazo. A pílula
 *   some em todos os desfechos; em falha, quem avisa é o onStatus 'error'.
 *
 * COORDENADAS DO MUNDO (metros de verdade)
 *   Tabuleiro centrado na origem, casa de 8,5 cm, mesa redonda de 1,56 m com
 *   tampo a 76 cm, oponente sentado em z=-0,95, olho do jogador por volta de
 *   1,30 m. Os modelos já vêm em metros (Foxy ~2,0 m com orelhas), então a
 *   escala não é chutada a partir de bounding box — que era exatamente o que
 *   cortava o corpo atrás da mesa na versão antiga.
 *
 * AVISO SOBRE O SCUBBY
 *   O scubby.glb tem o skin quebrado na origem: a geometria do corpo está em
 *   outra unidade/eixo (x ±211, y -294..10, z -1,5..2,6) e as matrizes de bind
 *   carregam escala não uniforme, então ele renderiza de cabeça para baixo e
 *   esticado em qualquer visualizador. O módulo detecta malhas fora de escala,
 *   traz a geometria para metros em pé e recalcula as matrizes de bind a
 *   partir do esqueleto, que está correto. A Foxy não precisa de nada disso.
 *   O cigarro do Scubby também vem preso na altura dos olhos, então fica oculto.
 * ========================================================================== */

const CDN_THREE = 'https://cdn.jsdelivr.net/npm/three@0.160.1/+esm';
const CDN_GLTF = 'https://cdn.jsdelivr.net/npm/three@0.160.1/examples/jsm/loaders/GLTFLoader.js/+esm';

const SQ = 0.085;              // lado da casa
const BOARD = SQ * 8;          // 0,68 m
const BORDER = 0.058;          // moldura com as coordenadas
const TABLE_Y = 0.76;          // tampo da mesa
const TABLE_R = 0.78;
const PIECE_Y = 0.793;         // topo das casas
const FILES = 'abcdefgh';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const smooth = (t) => t * t * (3 - 2 * t);

/* ------------------------------------------------- download dos modelos
 * O cache de buffers mora no módulo, não na cena: a prévia, a partida e o
 * pré-carregamento do lobby compartilham os mesmos bytes, e uma cena nova
 * nunca baixa de novo o que a aba já tem. O parse, esse sim, é por cena —
 * objetos do Three.js pertencem a um renderer, bytes não.
 *
 * Os prazos: 12 s sem nenhum byte novo é stall (uma conexão lenta mas viva
 * manda pedaço bem antes disso; uma pendurada não manda nunca). 120 s é o
 * teto de uma tentativa inteira, para o gotejamento eterno também terminar
 * — e nesse caso não há retry automático, porque recomeçar do zero numa
 * conexão dessas só repete o sofrimento; quem decide é o jogador, pelo
 * botão de tentar de novo. O parse ganha 60 s: nesta CPU fraca de teste ele
 * leva dezenas de segundos com a cena desenhando, então prazo curto aqui
 * transformaria aparelho lento em falha. */
const MODEL_LOAD = { stallMs: 12000, attemptMs: 120000, parseMs: 60000, attempts: 3 };
/* Modelos leves (segunda rodada do bug das patas): os .glb originais tinham
   9,5/5,5 MB, dois terços em PNG — incluindo 2,35 MB no charuto invisível do
   Scubby. Os otimizados (texturas JPEG 1024, atributos mortos fora, skin e
   esqueleto intactos) têm 1,6/1,3 MB e viajam como base64 em .txt, porque o
   conector do GitHub só publica texto e o Pages ainda gzipa text/plain
   (~1,2/1,0 MB no fio). O tamanho conhecido abaixo é o do texto descomprimido,
   que é o que os pedaços do fetch somam. */
const MODEL_FILES = {
  scubby: { file: 'scubby.glb.b64.txt', bytes: 2189724 },
  foxy: { file: 'foxy.glb.b64.txt', bytes: 1736168 },
};
const ASSET_VERSION = '20261218-7';
function modelUrl(base, key) {
  const file = MODEL_FILES[key]?.file || key + '.glb';
  return base + file + (file.endsWith('.b64.txt') ? '?v=' + ASSET_VERSION : '');
}
function knownModelBytes(url) {
  for (const m of Object.values(MODEL_FILES)) if (url.includes(m.file)) return m.bytes;
  return null;
}
async function decodeModelBuffer(url, buf) {
  if (!url.includes('.b64.txt')) return buf;
  const text = new TextDecoder().decode(buf).replace(/\s+/g, '');
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  // fatia o laço: em CPU fraca, 1,6 MB de charCodeAt de uma vez segura a
  // thread e congela a pílula bem no "quase lá"
  for (let i = 0; i < bin.length; i += 262144) {
    const end = Math.min(bin.length, i + 262144);
    for (let j = i; j < end; j++) out[j] = bin.charCodeAt(j);
    if (end < bin.length) await new Promise((r) => setTimeout(r, 0));
  }
  if (out[0] !== 0x67 || out[1] !== 0x6c || out[2] !== 0x54 || out[3] !== 0x46) {
    throw Error('o modelo em ' + url + ' não decodificou como glTF binário');
  }
  return out.buffer;
}
const modelDownloads = new Map();      // url -> {promise, state, listeners}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(
        Error(label + ' não terminou em ' + Math.round(ms / 1000) + ' s'), { kind: 'timeout' })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function fetchModelOnce(url, attempt, timing, notify) {
  const controller = new AbortController();
  let stallTimer, abortReason = '';
  const armStall = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => { abortReason = 'stall'; controller.abort(); }, timing.stallMs);
  };
  const attemptTimer = setTimeout(() => { abortReason = 'lento'; controller.abort(); }, timing.attemptMs);
  try {
    armStall();                        // cabeçalho também pode pendurar
    const target = attempt > 1
      ? url + (url.includes('?') ? '&' : '?') + 'tentativa=' + attempt + '&t=' + Date.now()
      : url;
    const res = await fetch(target, {
      signal: controller.signal,
      cache: attempt > 1 ? 'reload' : 'default',
    });
    if (!res.ok) throw Error('HTTP ' + res.status + ' ao baixar ' + url);
    // com gzip, content-length é do corpo comprimido e os pedaços chegam
    // descomprimidos: usar esse número cravaria a pílula em 99% na metade do
    // download. O tamanho conhecido do arquivo é o denominador certo.
    const total = knownModelBytes(url)
      || (res.headers.get('content-encoding') ? null : Number(res.headers.get('content-length')) || null);
    if (!res.body?.getReader) {
      const buf = await res.arrayBuffer();
      if (!buf.byteLength) throw Error('resposta vazia ao baixar ' + url);
      notify({ phase: 'baixando', attempt, received: buf.byteLength, total, pct: 100 });
      return buf;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      armStall();
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      notify({
        phase: 'baixando', attempt, received, total,
        pct: total ? Math.min(99, Math.floor(received / total * 100)) : null,
      });
    }
    if (!received) throw Error('resposta vazia ao baixar ' + url);
    const buf = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) { buf.set(c, offset); offset += c.byteLength; }
    notify({ phase: 'baixando', attempt, received, total, pct: 100 });
    return buf.buffer;
  } catch (e) {
    if (abortReason === 'stall') {
      throw Object.assign(Error('a conexão pendurou baixando ' + url
        + ' (' + Math.round(timing.stallMs / 1000) + ' s sem byte novo)'), { kind: 'stall' });
    }
    if (abortReason === 'lento') {
      throw Object.assign(Error('o download de ' + url + ' não terminou em '
        + Math.round(timing.attemptMs / 1000) + ' s'), { kind: 'lento' });
    }
    throw e;
  } finally {
    clearTimeout(stallTimer);
    clearTimeout(attemptTimer);
  }
}

function downloadModelBuffer(url, timing = MODEL_LOAD, onProgress = null) {
  let entry = modelDownloads.get(url);
  if (!entry) {
    entry = {
      listeners: new Set(),
      state: { phase: 'baixando', attempt: 1, received: 0, total: null, pct: null },
      promise: null,
    };
    const notify = (state) => {
      entry.state = state;
      for (const l of entry.listeners) { try { l(state); } catch { /* ouvinte quebrado não para o download */ } }
    };
    entry.promise = (async () => {
      let last;
      for (let attempt = 1; attempt <= timing.attempts; attempt++) {
        notify({ phase: attempt > 1 ? 'tentando' : 'baixando', attempt, received: 0, total: null, pct: null });
        try {
          return await decodeModelBuffer(url, await fetchModelOnce(url, attempt, timing, notify));
        } catch (e) {
          last = e;
          console.warn('[lord-chess 3D] tentativa ' + attempt + '/' + timing.attempts
            + ' de ' + url + ' falhou: ' + e.message);
          if (e.kind === 'lento' || attempt === timing.attempts) break;
          await new Promise((r) => setTimeout(r, attempt * 700));
        }
      }
      throw last;
    })();
    // falha não fica em cache: o botão de tentar de novo precisa de uma
    // tentativa de verdade, não da mesma rejeição de antes
    entry.promise.catch(() => { if (modelDownloads.get(url) === entry) modelDownloads.delete(url); });
    modelDownloads.set(url, entry);
  }
  if (onProgress) {
    entry.listeners.add(onProgress);
    onProgress(entry.state);           // quem chega no meio já vê onde está
    entry.promise.finally(() => entry.listeners.delete(onProgress)).catch(() => {});
  }
  return entry.promise;
}

/* Pré-carregamento: só os bytes, em paralelo (sem parse e sem cena
 * desenhando, a banda é o único custo, e ela é compartilhada de qualquer
 * jeito). Economiza de dados ou rede 2G não pré-carrega nada — nesses
 * casos o download acontece na partida, com a porcentagem na tela. */
export function preloadModels(keys = ['foxy', 'scubby'], { modelsBaseUrl = 'models/' } = {}) {
  const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
  if (conn?.saveData || /2g/.test(conn?.effectiveType || '')) return [];
  return keys.filter(Boolean).map((key) =>
    downloadModelBuffer(modelUrl(modelsBaseUrl, key)).catch(() => null));
}

/* ------------------------------------------------------------------ textura
 * Tudo procedural em canvas: nenhum asset de terceiro entra no jogo. As
 * texturas nascem uma vez e são compartilhadas por todo o cenário. */
function canvasTexture(T, w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
// Aleatório com semente: a cena tem que parecer a mesma em todo carregamento.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function grain(ctx, w, h, n, alpha, rand, light = false) {
  for (let i = 0; i < n; i++) {
    const v = rand();
    ctx.fillStyle = light && v > 0.5
      ? `rgba(255,225,190,${alpha * rand()})`
      : `rgba(0,0,0,${alpha * rand()})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  }
}
function woodPainter({ base, dark, light, planks = 0, seed = 7, vertical = false }) {
  return (ctx, w, h) => {
    const rand = rng(seed);
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const rows = planks || 1;
    for (let p = 0; p < rows; p++) {
      const y0 = (h / rows) * p, ph = h / rows;
      const tone = 0.86 + rand() * 0.3;
      ctx.fillStyle = base; ctx.globalAlpha = 1;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, y0, w, ph); ctx.clip();
      ctx.fillStyle = `rgba(${tone > 1 ? '255,210,160' : '20,8,2'},${Math.abs(tone - 1) * 0.9})`;
      ctx.fillRect(0, y0, w, ph);
      // veios longos e ondulados
      for (let i = 0; i < 90; i++) {
        const yy = y0 + rand() * ph;
        const amp = 1 + rand() * 5, per = 90 + rand() * 260, ph2 = rand() * 9;
        ctx.strokeStyle = rand() > 0.72 ? light : dark;
        ctx.globalAlpha = 0.05 + rand() * 0.22;
        ctx.lineWidth = 0.6 + rand() * 2.4;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) {
          const y = yy + Math.sin(x / per * 6.28 + ph2) * amp + Math.sin(x / 23 + ph2) * 0.8;
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // nós
      for (let i = 0; i < (planks ? 2 : 5); i++) {
        if (rand() > 0.7) continue;
        const kx = rand() * w, ky = y0 + ph * (0.25 + rand() * 0.5);
        for (let r = 14; r > 1; r -= 2.5) {
          ctx.globalAlpha = 0.10 + (14 - r) * 0.02;
          ctx.strokeStyle = dark; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.ellipse(kx, ky, r * 2.1, r * 0.72, 0, 0, 6.3); ctx.stroke();
        }
        ctx.globalAlpha = 0.75; ctx.fillStyle = dark;
        ctx.beginPath(); ctx.ellipse(kx, ky, 5, 2.4, 0, 0, 6.3); ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      if (planks) {
        ctx.fillStyle = 'rgba(12,5,2,0.85)'; ctx.fillRect(0, y0, w, 3);
        ctx.fillStyle = 'rgba(255,200,150,0.13)'; ctx.fillRect(0, y0 + 3, w, 2);
        const joint = rand() * w;                       // emenda do tábua
        ctx.fillStyle = 'rgba(12,5,2,0.7)'; ctx.fillRect(joint, y0, 3, ph);
      }
    }
    grain(ctx, w, h, 2600, 0.16, rand, true);
    if (vertical) { /* o chamador gira a textura quando precisa */ }
  };
}
function brickPainter(ctx, w, h) {
  const rand = rng(31);
  ctx.fillStyle = '#2e211b'; ctx.fillRect(0, 0, w, h);          // argamassa
  const bh = h / 14, bw = w / 5.2;
  const tones = ['#6d3a2c', '#75402e', '#63342a', '#7d4632', '#5d3126', '#6a3d33', '#71463a'];
  for (let r = 0; r < 14; r++) {
    const off = (r % 2) * bw * 0.5;
    for (let c = -1; c < 7; c++) {
      const x = c * bw + off + 3, y = r * bh + 3, ww = bw - 6, hh = bh - 6;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
      ctx.fillRect(x, y, ww, hh);
      const g = ctx.createLinearGradient(x, y, x, y + hh);
      g.addColorStop(0, 'rgba(255,190,150,0.20)');
      g.addColorStop(0.45, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = g; ctx.fillRect(x, y, ww, hh);
      // queimado irregular + poros
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = `rgba(${rand() > 0.5 ? '30,12,8' : '190,120,90'},${0.05 + rand() * 0.16})`;
        ctx.beginPath();
        ctx.ellipse(x + rand() * ww, y + rand() * hh, 6 + rand() * 30, 3 + rand() * 9, rand() * 0.6, 0, 6.3);
        ctx.fill();
      }
      for (let i = 0; i < 130; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.1 + rand() * 0.3})`;
        ctx.fillRect(x + rand() * ww, y + rand() * hh, 1.6, 1.6);
      }
      if (rand() > 0.86) {                                        // lasca
        ctx.fillStyle = 'rgba(24,14,10,0.55)';
        ctx.beginPath();
        const cx = x + rand() * ww, cy = y + hh;
        ctx.moveTo(cx, cy); ctx.lineTo(cx + 16, cy); ctx.lineTo(cx + 7, cy - 9 - rand() * 8);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  // fuligem e umidade escorrendo de cima
  for (let i = 0; i < 26; i++) {
    const x = rand() * w, ww = 20 + rand() * 90;
    const g = ctx.createLinearGradient(0, 0, 0, h * (0.3 + rand() * 0.7));
    g.addColorStop(0, `rgba(8,4,3,${0.18 + rand() * 0.3})`); g.addColorStop(1, 'rgba(8,4,3,0)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, ww, h);
  }
  grain(ctx, w, h, 4000, 0.2, rand, true);
}
function rugPainter(ctx, w, h) {
  const rand = rng(53), cx = w / 2, cy = h / 2;
  ctx.fillStyle = '#4a171c'; ctx.fillRect(0, 0, w, h);
  const ring = (r, col, lw) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.3); ctx.stroke(); };
  ring(w * 0.485, '#2c0d10', w * 0.03);
  ring(w * 0.455, '#a9763f', 3);
  ring(w * 0.40, '#7c5a30', 2);
  ring(w * 0.30, 'rgba(169,118,63,0.55)', 2);
  ring(w * 0.13, 'rgba(169,118,63,0.7)', 2);
  for (let i = 0; i < 48; i++) {                                  // losangos da barra
    const a = (i / 48) * 6.283, r = w * 0.427;
    ctx.save(); ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.rotate(a);
    ctx.fillStyle = i % 2 ? '#a9763f' : '#6d2730';
    ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(0, 6); ctx.lineTo(-9, 0); ctx.lineTo(0, -6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.283, r = w * 0.35;
    ctx.fillStyle = 'rgba(169,118,63,0.5)';
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 4, 0, 6.3); ctx.fill();
  }
  for (let i = 0; i < 26000; i++) {                               // pelo gasto
    ctx.fillStyle = rand() > 0.5 ? `rgba(0,0,0,${rand() * 0.35})` : `rgba(230,170,140,${rand() * 0.13})`;
    ctx.fillRect(rand() * w, rand() * h, 2, 1);
  }
}
function feltPainter(ctx, w, h) {
  const rand = rng(71);
  ctx.fillStyle = '#24382c'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 30000; i++) {
    ctx.fillStyle = rand() > 0.5 ? `rgba(0,0,0,${rand() * 0.4})` : `rgba(190,230,190,${rand() * 0.10})`;
    ctx.fillRect(rand() * w, rand() * h, 2, 1);
  }
}
function neonPainter(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tube = (text, x, y, font, spacing) => {
    ctx.font = font;
    const widths = [...text].map((ch) => ctx.measureText(ch).width + spacing);
    let cx = x - widths.reduce((a, b) => a + b, 0) / 2;
    const passes = [
      [46, 'rgba(255,26,10,0.55)', 'rgba(255,26,10,0.9)'],
      [22, 'rgba(255,45,20,0.85)', 'rgba(255,45,20,1)'],
      [9, 'rgba(255,110,90,1)', 'rgba(255,80,60,1)'],
      [0, 'rgba(255,225,215,1)', 'rgba(255,200,190,1)'],
    ];
    for (const [blur, fill, shadow] of passes) {
      ctx.shadowBlur = blur; ctx.shadowColor = shadow; ctx.fillStyle = fill;
      let px = cx;
      [...text].forEach((ch, i) => { ctx.fillText(ch, px + widths[i] / 2, y); px += widths[i]; });
    }
    ctx.shadowBlur = 0;
  };
  tube('LORD', w / 2, h * 0.30, '700 150px Georgia, "Times New Roman", serif', 26);
  tube('CHESS', w / 2, h * 0.74, '700 118px Georgia, "Times New Roman", serif', 40);
  // filete de neon entre as duas palavras, com um peão no meio
  ctx.lineCap = 'round';
  for (const [lw, col, blur] of [[10, 'rgba(255,40,18,0.8)', 26], [4, 'rgba(255,150,130,1)', 10], [2, '#ffe4dc', 0]]) {
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.shadowBlur = blur; ctx.shadowColor = 'rgba(255,40,18,1)';
    ctx.beginPath();
    ctx.moveTo(w * 0.14, h * 0.525); ctx.lineTo(w * 0.43, h * 0.525);
    ctx.moveTo(w * 0.57, h * 0.525); ctx.lineTo(w * 0.86, h * 0.525);
    ctx.stroke();
  }
  ctx.shadowBlur = 18; ctx.shadowColor = 'rgba(255,40,18,1)'; ctx.fillStyle = '#ffd9d0';
  ctx.beginPath(); ctx.arc(w / 2, h * 0.505, 11, 0, 6.3); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w / 2 - 14, h * 0.56); ctx.lineTo(w / 2 + 14, h * 0.56);
  ctx.lineTo(w / 2 + 6, h * 0.52); ctx.lineTo(w / 2 - 6, h * 0.52); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
}
function posterPainter(kind) {
  return (ctx, w, h) => {
    const rand = rng(kind === 'knight' ? 97 : 113);
    ctx.fillStyle = kind === 'knight' ? '#c9a877' : '#33241c'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = kind === 'knight' ? '#4a2f1c' : '#a9763f'; ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center';
    if (kind === 'knight') {
      ctx.fillStyle = '#3a2415';
      ctx.font = '700 44px Georgia, serif'; ctx.fillText('TORNEIO', w / 2, 78);
      ctx.font = '700 30px Georgia, serif'; ctx.fillText('DA CASA', w / 2, 118);
      ctx.font = '190px Georgia, serif'; ctx.fillText('♞', w / 2, 330);
      ctx.font = '700 26px Georgia, serif'; ctx.fillText('SEXTAS · 21H', w / 2, 400);
      ctx.font = '20px Georgia, serif'; ctx.fillText('traga seu relógio', w / 2, 438);
    } else {
      ctx.fillStyle = '#c9a877';
      ctx.font = '700 34px Georgia, serif'; ctx.fillText('WHISKEY', w / 2, 84);
      ctx.font = '700 58px Georgia, serif'; ctx.fillText('LORD', w / 2, 152);
      ctx.strokeStyle = '#a9763f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(60, 190); ctx.lineTo(w - 60, 190); ctx.stroke();
      ctx.fillStyle = '#7a3b1e';
      ctx.fillRect(w / 2 - 34, 250, 68, 150);
      ctx.fillRect(w / 2 - 11, 205, 22, 50);
      ctx.fillStyle = '#e8d3a8'; ctx.fillRect(w / 2 - 28, 300, 56, 62);
      ctx.fillStyle = '#3a2415'; ctx.font = '700 24px Georgia, serif'; ctx.fillText('♟', w / 2, 342);
      ctx.fillStyle = '#c9a877'; ctx.font = '20px Georgia, serif'; ctx.fillText('desde 1962', w / 2, 448);
    }
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = `rgba(40,20,8,${rand() * 0.25})`;
      ctx.fillRect(rand() * w, rand() * h, 3, 3);
    }
  };
}

/* ------------------------------------------------------------------- peças
 * Staunton torneado em LatheGeometry a partir de perfis desenhados à mão.
 * Uma geometria por tipo, compartilhada pelas 32 peças e pelas duas cores. */
const PIECE_H = { p: 0.088, r: 0.108, n: 0.118, b: 0.128, q: 0.143, k: 0.152 };
function lathe(T, pts, seg = 36) {
  return new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(Math.max(r, 0.0001), y)), seg);
}
function pieceGeometries(T) {
  const base = (r, h = 0.016) => [
    [0.0001, 0], [r * 0.92, 0], [r, 0.0035], [r, h * 0.55], [r * 0.94, h * 0.8],
    [r * 0.80, h], [r * 0.86, h + 0.004], [r * 0.84, h + 0.008], [r * 0.66, h + 0.013],
  ];
  const g = {};
  g.p = [lathe(T, [
    ...base(0.0275, 0.013),
    [0.0145, 0.034], [0.0125, 0.046], [0.0135, 0.054],
    [0.0185, 0.057], [0.019, 0.061], [0.0155, 0.064], [0.0105, 0.0655],
    [0.0135, 0.069], [0.0155, 0.0755], [0.014, 0.082], [0.0095, 0.0865], [0.0001, 0.0885],
  ])];
  g.r = [lathe(T, [
    ...base(0.031),
    [0.0185, 0.038], [0.0168, 0.056], [0.0175, 0.066],
    [0.0225, 0.070], [0.023, 0.075], [0.0205, 0.078],
    [0.0235, 0.082], [0.024, 0.096], [0.023, 0.099], [0.018, 0.0995], [0.018, 0.094], [0.0001, 0.094],
  ])];
  g.b = [lathe(T, [
    ...base(0.0305),
    [0.0175, 0.038], [0.0145, 0.058], [0.0155, 0.070],
    [0.021, 0.074], [0.0215, 0.079], [0.0175, 0.082], [0.013, 0.0835],
    [0.0165, 0.089], [0.0185, 0.098], [0.017, 0.108], [0.0125, 0.117],
    [0.0075, 0.122], [0.0085, 0.126], [0.005, 0.130], [0.0001, 0.131],
  ])];
  g.q = [lathe(T, [
    ...base(0.033, 0.018),
    [0.019, 0.042], [0.0158, 0.068], [0.0165, 0.082],
    [0.022, 0.086], [0.0225, 0.091], [0.0185, 0.094], [0.0155, 0.096],
    [0.0175, 0.104], [0.0215, 0.114], [0.0245, 0.124], [0.025, 0.129],
    [0.021, 0.1305], [0.015, 0.128], [0.010, 0.131],
    [0.009, 0.137], [0.0055, 0.1415], [0.0001, 0.143],
  ])];
  g.k = [lathe(T, [
    ...base(0.0335, 0.018),
    [0.0195, 0.042], [0.0162, 0.070], [0.017, 0.086],
    [0.0225, 0.090], [0.023, 0.095], [0.019, 0.098], [0.016, 0.100],
    [0.0185, 0.108], [0.0215, 0.118], [0.022, 0.126], [0.019, 0.131],
    [0.013, 0.134], [0.008, 0.1355], [0.008, 0.139], [0.0001, 0.139],
  ])];
  // Cavalo: base torneada + cabeça extrudada de um perfil desenhado, com
  // chanfro. É a peça que separa um jogo bonito de um jogo de cilindros.
  const s = new T.Shape();
  const pts = [
    [-0.026, 0.020], [-0.028, 0.038], [-0.026, 0.058], [-0.021, 0.078],
    [-0.015, 0.096], [-0.011, 0.108], [-0.013, 0.118], [-0.006, 0.116],
    [-0.001, 0.120], [0.003, 0.112], [0.009, 0.108], [0.016, 0.099],
    [0.024, 0.088], [0.031, 0.080], [0.032, 0.072], [0.027, 0.067],
    [0.018, 0.067], [0.013, 0.061], [0.016, 0.055], [0.011, 0.048],
    [0.014, 0.040], [0.022, 0.030], [0.026, 0.020],
  ];
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i], [px, py] = pts[i - 1];
    s.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
  }
  s.lineTo(pts[0][0], pts[0][1]);
  const head = new T.ExtrudeGeometry(s, {
    depth: 0.021, bevelEnabled: true, bevelThickness: 0.0065,
    bevelSize: 0.0055, bevelSegments: 4, curveSegments: 10,
  });
  head.translate(0, 0, -0.0105);
  head.rotateY(-Math.PI / 2);          // focinho apontando para -z
  g.n = [lathe(T, [...base(0.031), [0.024, 0.034], [0.026, 0.038], [0.0001, 0.038]]), head];
  // detalhes compartilhados
  g._crenel = new T.BoxGeometry(0.0135, 0.013, 0.008);
  g._ball = new T.SphereGeometry(0.0058, 14, 10);
  g._crossV = new T.BoxGeometry(0.006, 0.027, 0.006);
  g._crossH = new T.BoxGeometry(0.018, 0.006, 0.006);
  g._slash = new T.BoxGeometry(0.0035, 0.034, 0.030);
  g._eye = new T.SphereGeometry(0.0032, 10, 8);
  g._mane = new T.BoxGeometry(0.006, 0.070, 0.014);
  g._felt = new T.CylinderGeometry(0.030, 0.031, 0.0035, 28);
  g._hit = new T.CylinderGeometry(0.031, 0.031, 1, 8);
  return g;
}

export async function createScene3D(container, options = {}) {
  const T = options.THREE || (await import(/* @vite-ignore */ CDN_THREE));
  const GLTFLoader = options.GLTFLoader
    || (await import(/* @vite-ignore */ CDN_GLTF)).GLTFLoader;
  const modelsBaseUrl = options.modelsBaseUrl ?? 'models/';
  const onSquare = options.onSquare || (() => {});
  const onLook = options.onLook || (() => {});
  const spectator = !!options.spectator;
  const onStatus = options.onStatus || (() => {});
  const modelTiming = { ...MODEL_LOAD, ...(options.modelLoad || {}) };

  /* ------------------------------------------------------------- renderer */
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  container.appendChild(renderer.domElement);
  // Vinheta em CSS: custa zero de GPU e faz metade do clima de bar.
  const vignette = document.createElement('div');
  vignette.style.cssText = 'position:absolute;inset:0;pointer-events:none;'
    + 'background:radial-gradient(ellipse 78% 68% at 50% 46%, rgba(0,0,0,0) 52%, rgba(16,6,4,0.42) 82%, rgba(6,2,2,0.78) 100%);';
  container.appendChild(vignette);
  const loadingEl = document.createElement('div');
  loadingEl.style.cssText = 'position:absolute;left:50%;bottom:14px;transform:translateX(-50%);'
    + 'pointer-events:none;color:#f0d9b5;background:rgba(24,12,8,0.78);border:1px solid rgba(240,217,181,0.25);'
    + 'padding:6px 14px;border-radius:999px;font:500 13px/1.2 system-ui,sans-serif;letter-spacing:.04em;'
    + 'opacity:0;transition:opacity .35s;white-space:nowrap';
  loadingEl.textContent = 'Chamando seu adversário…';
  container.appendChild(loadingEl);

  const scene = new T.Scene();
  scene.background = new T.Color(0x1c0f0b);
  scene.fog = new T.Fog(0x1c0f0b, 4.2, 10.5);
  const camera = new T.PerspectiveCamera(52, 1, 0.05, 30);

  const tex = {
    table: canvasTexture(T, 1024, 1024, woodPainter({ base: '#68401f', dark: '#3d2110', light: '#c98d52', planks: 6, seed: 11 })),
    darkWood: canvasTexture(T, 512, 512, woodPainter({ base: '#4b2c17', dark: '#241207', light: '#8a5a30', seed: 23 }), { repeat: [1, 1] }),
    floor: canvasTexture(T, 1024, 1024, woodPainter({ base: '#3a2512', dark: '#201105', light: '#7d562c', planks: 8, seed: 41 }), { repeat: [3, 3] }),
    lightSq: canvasTexture(T, 256, 256, woodPainter({ base: '#e6c795', dark: '#b98f56', light: '#f7e3bc', seed: 61 })),
    darkSq: canvasTexture(T, 256, 256, woodPainter({ base: '#6e4525', dark: '#402410', light: '#8f5f33', seed: 67 })),
    brick: canvasTexture(T, 1024, 1024, brickPainter, { repeat: [2.2, 1.35] }),
    brickSide: canvasTexture(T, 1024, 1024, brickPainter, { repeat: [2.6, 1.35] }),
    rug: canvasTexture(T, 1024, 1024, rugPainter),
    felt: canvasTexture(T, 512, 512, feltPainter, { repeat: [2, 2] }),
    neon: canvasTexture(T, 1024, 512, neonPainter),
    posterK: canvasTexture(T, 384, 512, posterPainter('knight')),
    posterW: canvasTexture(T, 384, 512, posterPainter('whiskey')),
  };
  const M = {
    table: new T.MeshStandardMaterial({ map: tex.table, roughness: 0.42, metalness: 0.02 }),
    darkWood: new T.MeshStandardMaterial({ map: tex.darkWood, roughness: 0.62 }),
    woodFlat: new T.MeshStandardMaterial({ color: 0x4b2c17, roughness: 0.7 }),
    brass: new T.MeshStandardMaterial({ color: 0xc79a4e, roughness: 0.28, metalness: 0.9 }),
    iron: new T.MeshStandardMaterial({ color: 0x2a2523, roughness: 0.55, metalness: 0.7 }),
    leather: new T.MeshStandardMaterial({ color: 0x5e2226, roughness: 0.72 }),
    cream: new T.MeshPhysicalMaterial({ color: 0xf2e0c0, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    // As pretas não são pretas: é ébano quente com verniz. Preto de verdade
    // vira silhueta na luz do bar, que era a queixa da versão antiga.
    ebony: new T.MeshPhysicalMaterial({ color: 0x55443b, roughness: 0.26, clearcoat: 0.85, clearcoatRoughness: 0.22 }),
    ebonyDetail: new T.MeshStandardMaterial({ color: 0x1e1714, roughness: 0.5 }),
    creamDetail: new T.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.5 }),
    feltRed: new T.MeshStandardMaterial({ color: 0x6d1f26, roughness: 0.95 }),
    feltGreen: new T.MeshStandardMaterial({ color: 0x274435, roughness: 0.95 }),
  };
  function mesh(geo, mat, x = 0, y = 0, z = 0, parent = scene) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const cyl = (a, b, h, s = 24) => new T.CylinderGeometry(a, b, h, s);

  /* ----------------------------------------------------------------- luz */
  scene.add(new T.HemisphereLight(0x8a6248, 0x1c100a, 1.05));
  const key = new T.SpotLight(0xffb877, 26, 0, 0.92, 0.7, 1.6);
  key.position.set(0.12, 2.18, 0.30);
  key.target.position.set(0, TABLE_Y, -0.18);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  key.shadow.camera.near = 0.4; key.shadow.camera.far = 4;
  scene.add(key, key.target);
  // Preenchimento do lado da câmera: é ele que modela a frente das pretas.
  const fill = new T.PointLight(0xffd9b0, 5.2, 0, 1.7);
  scene.add(fill);
  const neonLight = new T.PointLight(0xff2a14, 7, 7, 1.8);
  neonLight.position.set(0, 2.1, -2.7);
  scene.add(neonLight);
  const rim = new T.DirectionalLight(0xff9a6a, 0.9);
  rim.position.set(-2.4, 2.2, -2.0);
  scene.add(rim);
  // as arandelas são só emissivas: luz de verdade por luminária derruba celular

  /* ------------------------------------------------------------- o bar */
  const room = new T.Group(); scene.add(room);
  {
    const floor = mesh(new T.PlaneGeometry(11, 11),
      new T.MeshStandardMaterial({ map: tex.floor, roughness: 0.58 }), 0, 0, -0.6, room);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    const rug = mesh(new T.CircleGeometry(1.72, 56),
      new T.MeshStandardMaterial({ map: tex.rug, roughness: 0.96 }), 0, 0.006, -0.1, room);
    rug.rotation.x = -Math.PI / 2; rug.receiveShadow = true;

    const brickMat = new T.MeshStandardMaterial({ map: tex.brick, roughness: 0.94 });
    const brickSideMat = new T.MeshStandardMaterial({ map: tex.brickSide, roughness: 0.94 });
    const back = mesh(new T.PlaneGeometry(8.4, 3.6), brickMat, 0, 1.8, -3.25, room);
    back.receiveShadow = true;
    for (const side of [-1, 1]) {
      const w = mesh(new T.PlaneGeometry(8.4, 3.6), brickSideMat, side * 3.45, 1.8, -0.4, room);
      w.rotation.y = -side * Math.PI / 2;
      // lambril de madeira + roda-teto, que é o que faz parede virar bar
      const lam = mesh(box(0.05, 1.06, 8.4), M.darkWood, side * 3.41, 0.53, -0.4, room);
      mesh(box(0.09, 0.055, 8.4), M.darkWood, side * 3.39, 1.09, -0.4, room);
      for (let i = 0; i < 11; i++) {
        mesh(box(0.03, 0.88, 0.07), M.woodFlat, side * 3.375, 0.53, -3.9 + i * 0.72, room);
      }
      lam.receiveShadow = true;
    }
    mesh(box(8.4, 1.06, 0.05), M.darkWood, 0, 0.53, -3.21, room);
    mesh(box(8.4, 0.055, 0.09), M.darkWood, 0, 1.09, -3.19, room);
    for (let i = 0; i < 12; i++) mesh(box(0.07, 0.88, 0.03), M.woodFlat, -3.9 + i * 0.72, 0.53, -3.175, room);
    const ceil = mesh(new T.PlaneGeometry(9, 9),
      new T.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.95 }), 0, 3.35, -0.4, room);
    ceil.rotation.x = Math.PI / 2;
    for (let i = 0; i < 5; i++) mesh(box(7, 0.14, 0.16), M.woodFlat, 0, 3.26, -3 + i * 1.25, room);

    // --- estante de garrafas atrás do balcão
    const bottleGeo = lathe(T, [
      [0.0001, 0], [0.038, 0], [0.041, 0.012], [0.041, 0.15], [0.036, 0.19],
      [0.014, 0.235], [0.0125, 0.29], [0.015, 0.298], [0.015, 0.312], [0.0001, 0.312],
    ], 16);
    const glassTones = [0x2f5a34, 0x6d3410, 0x1f4a52, 0x7a4a12, 0x4a1e24, 0x33512a, 0x8a5a1a];
    const bottleMats = glassTones.map((c) => new T.MeshPhysicalMaterial({
      color: c, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.92,
      emissive: c, emissiveIntensity: 0.16,
    }));
    const labelMat = new T.MeshStandardMaterial({ color: 0xe2cda2, roughness: 0.85 });
    const labelGeo = cyl(0.0425, 0.0425, 0.07, 14);
    const rand = rng(137);
    function shelfUnit(cx, width) {
      const g = new T.Group(); g.position.set(cx, 0, -3.08); room.add(g);
      // espelho escuro atrás das garrafas
      const mirror = mesh(new T.PlaneGeometry(width, 1.72),
        new T.MeshStandardMaterial({ color: 0x241a16, roughness: 0.14, metalness: 0.85 }), 0, 1.95, -0.09, g);
      mirror.receiveShadow = true;
      for (const sx of [-1, 1]) mesh(box(0.055, 1.86, 0.26), M.darkWood, sx * width / 2, 1.95, 0, g);
      mesh(box(width + 0.1, 0.07, 0.3), M.darkWood, 0, 2.9, 0, g);
      for (let s = 0; s < 3; s++) {
        const y = 1.18 + s * 0.56;
        mesh(box(width, 0.035, 0.26), M.darkWood, 0, y, 0, g);
        // fita de luz quente sob cada prateleira
        const strip = mesh(box(width - 0.06, 0.012, 0.012),
          new T.MeshBasicMaterial({ color: 0xb97e42 }), 0, y + 0.52, 0.1, g);
        strip.material.color.multiplyScalar(1);
        let x = -width / 2 + 0.12;
        while (x < width / 2 - 0.1) {
          if (rand() > 0.88) { x += 0.1 + rand() * 0.12; continue; }   // buraco na fileira
          const sc = 0.82 + rand() * 0.42;
          const b = mesh(bottleGeo, bottleMats[Math.floor(rand() * bottleMats.length)],
            x, y + 0.018, (rand() - 0.5) * 0.05, g);
          b.scale.set(0.9 + rand() * 0.25, sc, 0.9 + rand() * 0.25);
          if (rand() > 0.3) {
            const l = mesh(labelGeo, labelMat, x, y + 0.018 + 0.075 * sc, b.position.z, g);
            l.scale.set(b.scale.x, sc, b.scale.z);
          }
          x += 0.095 + rand() * 0.05;
        }
      }
      return g;
    }
    shelfUnit(-1.72, 2.15);
    shelfUnit(1.72, 2.15);

    // balcão baixo e escuro: dá profundidade sem competir com o oponente
    const counter = new T.Group(); counter.position.set(0, 0, -2.72); room.add(counter);
    mesh(box(5.6, 1.02, 0.52), M.darkWood, 0, 0.51, 0, counter).receiveShadow = true;
    mesh(box(5.85, 0.06, 0.68), M.table, 0, 1.05, 0.03, counter).receiveShadow = true;
    for (let i = 0; i < 9; i++) {
      const px = -2.45 + i * 0.6125;
      mesh(box(0.46, 0.74, 0.025), M.woodFlat, px, 0.5, 0.272, counter);
      mesh(box(0.38, 0.66, 0.02), M.darkWood, px, 0.5, 0.282, counter);
    }
    const rail = mesh(cyl(0.022, 0.022, 5.6, 14), M.brass, 0, 0.22, 0.42, counter);
    rail.rotation.z = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const s = mesh(cyl(0.012, 0.012, 0.18, 8), M.brass, -2.5 + i, 0.22, 0.33, counter);
      s.rotation.x = Math.PI / 2;
    }
    // copos de cabeça para baixo e uma chopeira no balcão
    const cupGeo = cyl(0.032, 0.038, 0.09, 14);
    const cupMat = new T.MeshPhysicalMaterial({ color: 0xd8c8b0, roughness: 0.08, transparent: true, opacity: 0.34 });
    for (let i = 0; i < 14; i++) {
      mesh(cupGeo, cupMat, -2.3 + (i % 7) * 0.13 + (i > 6 ? 3.4 : 0), 1.125, -0.12 + (i % 2) * 0.11, counter);
    }
    for (const tx of [-0.85, 0.95]) {
      mesh(cyl(0.035, 0.05, 0.42, 14), M.brass, tx, 1.29, -0.1, counter);
      const spout = mesh(cyl(0.014, 0.014, 0.2, 10), M.brass, tx, 1.48, 0.0, counter);
      spout.rotation.x = Math.PI / 2.4;
      mesh(new T.SphereGeometry(0.032, 14, 10), M.woodFlat, tx, 1.55, -0.14, counter);
    }

    // --- neon
    const neon = mesh(new T.PlaneGeometry(1.18, 0.59), new T.MeshBasicMaterial({
      map: tex.neon, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }), 0, 2.02, -3.16, room);
    neon.renderOrder = 2;
    // halo que o neon joga no tijolo
    const halo = mesh(new T.PlaneGeometry(2.6, 1.5), new T.MeshBasicMaterial({
      map: canvasTexture(T, 256, 160, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(255,50,24,0.55)'); g.addColorStop(1, 'rgba(255,50,24,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }), transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }), 0, 2.02, -3.19, room);
    halo.renderOrder = 1;

    // quadros nas paredes laterais
    function framed(texMap, w, h) {
      const g = new T.Group();
      mesh(box(w + 0.07, h + 0.07, 0.035), M.woodFlat, 0, 0, 0, g);
      mesh(box(w + 0.03, h + 0.03, 0.04), M.brass, 0, 0, 0.004, g);
      mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: texMap, roughness: 0.8 }), 0, 0, 0.026, g);
      return g;
    }
    const p1 = framed(tex.posterK, 0.62, 0.83);
    p1.position.set(-3.4, 1.95, -0.55); p1.rotation.y = Math.PI / 2; room.add(p1);
    const p2 = framed(tex.posterW, 0.62, 0.83);
    p2.position.set(3.4, 1.95, -0.75); p2.rotation.y = -Math.PI / 2; room.add(p2);
    const p3 = framed(tex.posterW, 0.44, 0.59);
    p3.position.set(-3.4, 1.9, -2.2); p3.rotation.y = Math.PI / 2; room.add(p3);

    // arandelas com cúpula de vidro âmbar
    const shadeGeo = lathe(T, [[0.02, 0], [0.055, 0.02], [0.095, 0.09], [0.115, 0.16], [0.108, 0.165], [0.09, 0.1], [0.05, 0.03]], 20);
    const shadeMat = new T.MeshStandardMaterial({
      color: 0xffb066, emissive: 0xff8a34, emissiveIntensity: 1.5, roughness: 0.4, side: T.DoubleSide,
    });
    for (const [x, z, ry] of [[-3.36, -1.5, Math.PI / 2], [3.36, -1.7, -Math.PI / 2], [-2.95, -3.16, 0], [2.95, -3.16, 0]]) {
      const g = new T.Group(); g.position.set(x, 2.02, z); g.rotation.y = ry; room.add(g);
      mesh(box(0.07, 0.24, 0.035), M.brass, 0, 0, 0.01, g);
      const arm = mesh(cyl(0.011, 0.011, 0.2, 8), M.brass, 0, 0.04, 0.1, g);
      arm.rotation.x = Math.PI / 2.6;
      mesh(shadeGeo, shadeMat, 0, 0.02, 0.19, g);
      mesh(new T.SphereGeometry(0.032, 14, 10),
        new T.MeshBasicMaterial({ color: 0xffdcae }), 0, 0.09, 0.19, g);
    }

    // barris e caixas nos cantos
    const barrelGeo = lathe(T, [
      [0.0001, 0], [0.24, 0], [0.285, 0.08], [0.315, 0.3], [0.32, 0.44],
      [0.305, 0.62], [0.27, 0.8], [0.24, 0.86], [0.235, 0.87], [0.0001, 0.87],
    ], 26);
    function barrel(x, z, ry = 0, y = 0) {
      const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g);
      const b = mesh(barrelGeo, new T.MeshStandardMaterial({ map: tex.darkWood, roughness: 0.8 }), 0, 0, 0, g);
      b.castShadow = b.receiveShadow = true;
      for (const [hy, hr] of [[0.1, 0.295], [0.44, 0.328], [0.78, 0.282]]) {
        const hoop = mesh(new T.TorusGeometry(hr, 0.012, 8, 30), M.iron, 0, hy, 0, g);
        hoop.rotation.x = Math.PI / 2;
      }
      return g;
    }
    barrel(-3.0, -2.7); barrel(-2.45, -2.85, 0.7);
    barrel(2.9, -2.3, 1.2); barrel(2.95, -0.2, 0.4);
    function crate(x, y, z, s, ry) {
      const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g);
      mesh(box(s, s, s), M.darkWood, 0, s / 2, 0, g).castShadow = true;
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const f = new T.Group(); f.rotation.y = a; g.add(f);
        for (const yy of [0.05, s - 0.05]) mesh(box(s, 0.09, 0.025), M.woodFlat, 0, yy, s / 2 + 0.006, f);
        for (const xx of [-s / 2 + 0.05, s / 2 - 0.05]) mesh(box(0.09, s, 0.025), M.woodFlat, xx, s / 2, s / 2 + 0.006, f);
        const diag = mesh(box(s * 1.24, 0.085, 0.02), M.woodFlat, 0, s / 2, s / 2 + 0.004, f);
        diag.rotation.z = 0.785;
      }
    }
    crate(2.75, 0, -1.35, 0.56, 0.25); crate(2.7, 0.56, -1.4, 0.46, -0.15);
    crate(-2.95, 0, -0.5, 0.5, -0.3);
    // mesinhas vazias ao fundo, só para o bar ter tamanho
    for (const [x, z] of [[-2.7, -1.7], [2.75, -2.2]]) {
      const g = new T.Group(); g.position.set(x, 0, z); room.add(g);
      mesh(cyl(0.42, 0.42, 0.04, 30), M.darkWood, 0, 0.74, 0, g).castShadow = true;
      mesh(cyl(0.035, 0.035, 0.7, 12), M.iron, 0, 0.37, 0, g);
      mesh(cyl(0.26, 0.29, 0.035, 24), M.iron, 0, 0.018, 0, g);
    }
  }

  /* ---------------------------------------------- luminária sobre a mesa */
  let bulbMat, pendant;
  {
    const g = new T.Group(); pendant = g; g.position.set(0.12, 0, 0.18); scene.add(g);
    mesh(cyl(0.006, 0.006, 1.1, 8), M.iron, 0, 2.82, 0, g);
    mesh(cyl(0.07, 0.05, 0.05, 18), M.brass, 0, 3.33, 0, g);
    const shade = mesh(lathe(T, [
      [0.022, 0.30], [0.035, 0.285], [0.05, 0.24], [0.10, 0.17], [0.17, 0.09],
      [0.235, 0.025], [0.252, 0.0], [0.246, -0.006], [0.225, 0.018], [0.16, 0.082],
      [0.095, 0.16], [0.045, 0.23], [0.03, 0.27],
    ], 40), new T.MeshStandardMaterial({
      color: 0x1f3a30, roughness: 0.32, metalness: 0.55, side: T.DoubleSide,
    }), 0, 2.06, 0, g);
    shade.castShadow = false;
    const rimRing = mesh(new T.TorusGeometry(0.25, 0.008, 10, 44), M.brass, 0, 2.06, 0, g);
    rimRing.rotation.x = Math.PI / 2;
    bulbMat = new T.MeshBasicMaterial({ color: 0xffe0b4 });
    const bulb = mesh(new T.SphereGeometry(0.042, 20, 14), bulbMat, 0, 2.075, 0, g);
    bulb.scale.y = 1.25;
  }
  // poeira dançando no cone
  let dust, dustBase;
  {
    const N = 260, pos = new Float32Array(N * 3), rand = rng(211);
    dustBase = [];
    for (let i = 0; i < N; i++) {
      const y = 0.8 + rand() * 1.25, r = (2.1 - y) * 0.42 * Math.sqrt(rand()), a = rand() * 6.283;
      dustBase.push({ x: 0.12 + Math.cos(a) * r, y, z: 0.18 + Math.sin(a) * r, p: rand() * 6.283, s: 0.2 + rand() * 0.7 });
      pos.set([dustBase[i].x, y, dustBase[i].z], i * 3);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    dust = new T.Points(geo, new T.PointsMaterial({
      color: 0xffd2a0, size: 0.0042, transparent: true, opacity: 0.30,
      depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true,
    }));
    scene.add(dust);
  }

  /* ------------------------------------------------- mesa redonda grande */
  {
    const g = new T.Group(); scene.add(g);
    const top = mesh(lathe(T, [
      [0.0001, TABLE_Y - 0.055], [0.62, TABLE_Y - 0.055], [0.72, TABLE_Y - 0.05],
      [0.775, TABLE_Y - 0.035], [0.782, TABLE_Y - 0.016], [0.775, TABLE_Y - 0.004],
      [0.74, TABLE_Y], [0.0001, TABLE_Y],
    ], 72), M.darkWood, 0, 0, 0, g);
    top.castShadow = top.receiveShadow = true;
    // tampo com tábuas de verdade por cima do perfil torneado
    const face = mesh(new T.CircleGeometry(0.745, 72), M.table, 0, TABLE_Y + 0.0008, 0, g);
    face.rotation.x = -Math.PI / 2; face.receiveShadow = true;
    // filete de latão incrustado, como a marcação da mesa de cartas
    for (const r of [0.615, 0.63]) {
      const ring = mesh(new T.RingGeometry(r, r + 0.004, 80),
        new T.MeshStandardMaterial({ color: 0xb08a48, roughness: 0.35, metalness: 0.85 }),
        0, TABLE_Y + 0.0016, 0, g);
      ring.rotation.x = -Math.PI / 2;
    }
    const apron = mesh(cyl(0.60, 0.58, 0.09, 48), M.darkWood, 0, TABLE_Y - 0.1, 0, g);
    apron.castShadow = true;
    // pé central torneado com quatro garras
    mesh(lathe(T, [
      [0.0001, 0.10], [0.16, 0.10], [0.19, 0.14], [0.11, 0.20], [0.085, 0.30],
      [0.12, 0.40], [0.135, 0.46], [0.10, 0.54], [0.085, 0.60], [0.15, 0.66], [0.15, 0.70], [0.0001, 0.70],
    ], 36), M.darkWood, 0, 0, 0, g).castShadow = true;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const leg = new T.Group(); leg.rotation.y = a; g.add(leg);
      const foot = mesh(box(0.09, 0.07, 0.42), M.darkWood, 0, 0.075, 0.28, leg);
      foot.rotation.x = 0.10; foot.castShadow = true;
      mesh(new T.SphereGeometry(0.055, 16, 12), M.darkWood, 0, 0.045, 0.48, leg).scale.set(1, 0.72, 1.3);
      const brace = mesh(box(0.06, 0.34, 0.05), M.darkWood, 0, 0.30, 0.20, leg);
      brace.rotation.x = -0.62;
    }
    // objetos da mesa: uísque, garrafa, fichas, cinzeiro — todos fora das casas
    const glassMat = new T.MeshPhysicalMaterial({
      color: 0xe8dcc8, roughness: 0.06, transparent: true, opacity: 0.28, side: T.DoubleSide,
    });
    function tumbler(x, z) {
      const t = new T.Group(); t.position.set(x, TABLE_Y, z); g.add(t);
      mesh(lathe(T, [[0.0001, 0.004], [0.034, 0.004], [0.037, 0.012], [0.040, 0.095], [0.0415, 0.098], [0.038, 0.098], [0.035, 0.02], [0.0001, 0.018]], 26), glassMat, 0, 0, 0, t);
      const drink = mesh(cyl(0.0355, 0.033, 0.038, 24),
        new T.MeshPhysicalMaterial({ color: 0xa85a12, roughness: 0.1, transparent: true, opacity: 0.9, emissive: 0x3a1a02, emissiveIntensity: 0.5 }),
        0, 0.038, 0, t);
      drink.castShadow = true;
      const ice = mesh(box(0.026, 0.024, 0.026),
        new T.MeshPhysicalMaterial({ color: 0xdfeaf2, roughness: 0.25, transparent: true, opacity: 0.75 }),
        0.006, 0.058, -0.004, t);
      ice.rotation.set(0.4, 0.6, 0.2);
      const coaster = mesh(cyl(0.055, 0.055, 0.004, 26), M.feltRed, 0, 0.002, 0, t);
      coaster.receiveShadow = true;
    }
    tumbler(0.60, 0.30);
    tumbler(-0.58, -0.38);
    // garrafa de uísque do lado do oponente
    {
      const b = new T.Group(); b.position.set(0.63, TABLE_Y, -0.30); b.rotation.y = -0.5; g.add(b);
      const body = mesh(lathe(T, [
        [0.0001, 0], [0.052, 0], [0.056, 0.014], [0.056, 0.155], [0.048, 0.195],
        [0.017, 0.24], [0.0155, 0.295], [0.019, 0.302], [0.019, 0.318], [0.0001, 0.318],
      ], 28), new T.MeshPhysicalMaterial({
        color: 0x5e2c0a, roughness: 0.1, transparent: true, opacity: 0.94,
        emissive: 0x2a1202, emissiveIntensity: 0.6,
      }), 0, 0, 0, b);
      body.castShadow = true;
      mesh(cyl(0.0575, 0.0575, 0.085, 26),
        new T.MeshStandardMaterial({ map: canvasTexture(T, 256, 128, (ctx, w, h) => {
          ctx.fillStyle = '#e2cda2'; ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#6d4a24'; ctx.lineWidth = 3; ctx.strokeRect(8, 8, w - 16, h - 16);
          ctx.fillStyle = '#3a2415'; ctx.textAlign = 'center';
          ctx.font = '700 34px Georgia, serif'; ctx.fillText('LORD', w / 2, 52);
          ctx.font = '18px Georgia, serif'; ctx.fillText('· 12 ANOS ·', w / 2, 82);
          ctx.font = '26px Georgia, serif'; ctx.fillText('♟', w / 2, 112);
        }), roughness: 0.85 }), 0, 0.082, 0, b);
      mesh(cyl(0.02, 0.02, 0.028, 16), M.woodFlat, 0, 0.328, 0, b);
    }
    // pilhas de fichas e cartas viradas
    const chipGeo = cyl(0.0195, 0.0195, 0.0036, 22);
    const chipMats = [0x8e2230, 0x1f3a5e, 0x1e4a34, 0x22201f].map((c) =>
      new T.MeshStandardMaterial({ color: c, roughness: 0.42 }));
    const chipRand = rng(307);
    for (const [cx, cz, n] of [[-0.62, 0.22, 9], [-0.575, 0.285, 6], [0.55, -0.46, 11], [0.60, -0.415, 5]]) {
      for (let i = 0; i < n; i++) {
        const c = mesh(chipGeo, chipMats[i % chipMats.length],
          cx + (chipRand() - 0.5) * 0.004, TABLE_Y + 0.002 + i * 0.0037, cz + (chipRand() - 0.5) * 0.004, g);
        c.castShadow = true;
      }
    }
    const cardTex = canvasTexture(T, 128, 180, (ctx, w, h) => {
      ctx.fillStyle = '#e9e0cc'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#5e1a22'; ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.strokeStyle = 'rgba(233,200,150,0.75)'; ctx.lineWidth = 2; ctx.strokeRect(15, 15, w - 30, h - 30);
      ctx.fillStyle = '#e9c896'; ctx.textAlign = 'center';
      ctx.font = '62px Georgia, serif'; ctx.fillText('♞', w / 2, h / 2 + 22);
      for (let x = 20; x < w - 10; x += 12) for (let y = 20; y < h - 10; y += 12) {
        ctx.fillStyle = 'rgba(233,200,150,0.20)'; ctx.fillRect(x, y, 3, 3);
      }
    });
    for (const [x, z, r] of [[-0.60, -0.06, 0.4], [-0.565, -0.035, 0.12], [-0.63, -0.02, 0.75]]) {
      const card = mesh(box(0.063, 0.0016, 0.088),
        new T.MeshStandardMaterial({ map: cardTex, roughness: 0.7 }), x, TABLE_Y + 0.002, z, g);
      card.rotation.y = r; card.receiveShadow = true;
    }
  }

  /* ------------------------------------------------------------- cadeiras */
  function makeChair() {
    const g = new T.Group();
    const legGeo = lathe(T, [
      [0.0001, 0], [0.026, 0], [0.020, 0.05], [0.017, 0.18], [0.024, 0.26],
      [0.018, 0.34], [0.022, 0.44], [0.026, 0.47], [0.0001, 0.47],
    ], 18);
    for (const [x, z] of [[-0.21, 0.20], [0.21, 0.20], [-0.21, -0.20], [0.21, -0.20]]) {
      mesh(legGeo, M.darkWood, x, 0, z, g).castShadow = true;
    }
    for (const [x, z, ry] of [[0, 0.20, 0], [0, -0.20, 0], [-0.21, 0, Math.PI / 2], [0.21, 0, Math.PI / 2]]) {
      const s = mesh(cyl(0.013, 0.013, 0.42, 10), M.darkWood, x, 0.16, z, g);
      s.rotation.z = Math.PI / 2; s.rotation.y = ry;
    }
    mesh(box(0.50, 0.045, 0.48), M.darkWood, 0, 0.455, 0, g).castShadow = true;
    const cushion = mesh(box(0.47, 0.055, 0.45), M.leather, 0, 0.50, 0.005, g);
    cushion.castShadow = cushion.receiveShadow = true;
    for (let i = 0; i < 9; i++) {   // tachas de latão no couro
      mesh(new T.SphereGeometry(0.007, 8, 6), M.brass, -0.20 + i * 0.05, 0.487, 0.233, g);
    }
    // encosto alto e curvo, que é o que emoldura o oponente
    for (const sx of [-1, 1]) {
      const post = mesh(lathe(T, [
        [0.0001, 0], [0.026, 0], [0.019, 0.2], [0.017, 0.42], [0.021, 0.56],
        [0.017, 0.64], [0.026, 0.685], [0.020, 0.72], [0.0001, 0.74],
      ], 18), M.darkWood, sx * 0.225, 0.47, -0.215, g);
      post.rotation.x = -0.07; post.castShadow = true;
    }
    const back = new T.Group(); back.position.set(0, 0.47, -0.215); back.rotation.x = -0.07; g.add(back);
    const topRail = mesh(box(0.50, 0.11, 0.035), M.darkWood, 0, 0.635, 0, back);
    topRail.castShadow = true;
    const crest = mesh(new T.SphereGeometry(0.10, 24, 14), M.darkWood, 0, 0.685, 0, back);
    crest.scale.set(1.5, 0.52, 0.22);
    mesh(new T.SphereGeometry(0.035, 16, 12), M.brass, 0, 0.645, 0.022, back).scale.set(1, 1, 0.45);
    mesh(box(0.47, 0.055, 0.03), M.darkWood, 0, 0.17, 0, back);
    for (let i = 0; i < 5; i++) {
      const x = -0.16 + i * 0.08;
      const slat = mesh(box(0.034, 0.42, 0.016), M.darkWood, x, 0.39, -0.004 - Math.abs(i - 2) * 0.004, back);
      slat.rotation.y = (i - 2) * 0.10;
    }
    const pad = mesh(box(0.36, 0.30, 0.028), M.leather, 0, 0.40, 0.016, back);
    pad.castShadow = true;
    return g;
  }
  const opponentChair = makeChair();
  opponentChair.position.set(0, 0, -0.98);
  scene.add(opponentChair);
  const playerChair = makeChair();
  playerChair.position.set(0, 0, 0.98);
  playerChair.rotation.y = Math.PI;
  playerChair.visible = false;      // em primeira pessoa ela só entraria no quadro
  scene.add(playerChair);

  /* ------------------------------------------------------------ tabuleiro */
  let orientation = options.orientation === 'b' ? 'b' : 'w';
  const boardGroup = new T.Group(); scene.add(boardGroup);
  const squareMeshes = new Map();       // 'e4' -> malha da casa
  const overlays = new Map();           // 'e4' -> {fill, dot, ring}
  // Casa em metros. Brancas: a1 perto e à esquerda. Pretas: tudo espelhado,
  // então a coordenada impressa continua sendo a casa de verdade.
  function squareXZ(sq) {
    const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1;
    const x = (f - 3.5) * SQ, z = (3.5 - r) * SQ;
    return orientation === 'w' ? [x, z] : [-x, -z];
  }
  const squarePoint = (sq, y = PIECE_Y) => {
    const [x, z] = squareXZ(sq);
    return new T.Vector3(x, y, z);
  };
  {
    // caixa do tabuleiro com chanfro, feltro por baixo e filete de latão
    const W = BOARD + BORDER * 2;
    mesh(box(W + 0.012, 0.008, W + 0.012), M.feltGreen, 0, TABLE_Y + 0.004, 0, boardGroup);
    const body = mesh(box(W, 0.026, W), M.darkWood, 0, TABLE_Y + 0.019, 0, boardGroup);
    body.castShadow = body.receiveShadow = true;
    const face = mesh(new T.PlaneGeometry(W, W),
      new T.MeshStandardMaterial({
        map: canvasTexture(T, 1024, 1024, woodPainter({ base: '#5a3619', dark: '#2e1808', light: '#9a6535', seed: 401 })),
        roughness: 0.38,
      }), 0, TABLE_Y + 0.0325, 0, boardGroup);
    face.rotation.x = -Math.PI / 2; face.receiveShadow = true;
    for (const [w, d, x, z] of [
      [BOARD + 0.014, 0.005, 0, -BOARD / 2 - 0.007], [BOARD + 0.014, 0.005, 0, BOARD / 2 + 0.007],
      [0.005, BOARD + 0.014, -BOARD / 2 - 0.007, 0], [0.005, BOARD + 0.014, BOARD / 2 + 0.007, 0],
    ]) {
      const s = mesh(box(w, 0.004, d), M.brass, x, TABLE_Y + 0.033, z, boardGroup);
      s.receiveShadow = true;
    }
    // gavetinhas laterais, detalhe que vende o objeto de madeira
    for (const sx of [-1, 1]) {
      mesh(box(0.006, 0.018, 0.34), M.woodFlat, sx * (W / 2 + 0.001), TABLE_Y + 0.018, 0, boardGroup);
      mesh(new T.SphereGeometry(0.009, 14, 10), M.brass, sx * (W / 2 + 0.008), TABLE_Y + 0.018, 0, boardGroup);
    }

    const lightMat = new T.MeshStandardMaterial({ map: tex.lightSq, roughness: 0.36 });
    const darkMat = new T.MeshStandardMaterial({ map: tex.darkSq, roughness: 0.40 });
    const sqGeo = box(SQ - 0.0012, 0.007, SQ - 0.0012);
    // Destaques na mesma linguagem que já funcionava no jogo: casa escolhida
    // amarela, destinos verdes. Só que agora por cima da madeira, com brilho.
    const hlMats = {
      last: new T.MeshBasicMaterial({ color: 0xd8a83a, transparent: true, opacity: 0.42, depthWrite: false }),
      selected: new T.MeshBasicMaterial({ color: 0xffd83a, transparent: true, opacity: 0.62, depthWrite: false }),
      check: new T.MeshBasicMaterial({ color: 0xff2a18, transparent: true, opacity: 0.66, depthWrite: false }),
      dot: new T.MeshBasicMaterial({ color: 0x4fae4a, transparent: true, opacity: 0.92, depthWrite: false }),
      ring: new T.MeshBasicMaterial({ color: 0x63c95a, transparent: true, opacity: 0.95, depthWrite: false, side: T.DoubleSide }),
      hover: new T.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.22, depthWrite: false }),
    };
    boardGroup.userData.hlMats = hlMats;
    const fillGeo = new T.PlaneGeometry(SQ - 0.002, SQ - 0.002);
    const dotGeo = new T.CircleGeometry(0.0175, 26);
    const ringGeo = new T.RingGeometry(0.0335, 0.0425, 36);
    const rimGeo = new T.RingGeometry(0.0375, 0.0415, 4);
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
      const sq = FILES[f] + (r + 1);
      const m = new T.Mesh(sqGeo, (f + r) % 2 ? lightMat : darkMat);
      m.position.y = PIECE_Y - 0.0035;
      m.receiveShadow = true;
      m.userData.square = sq;
      boardGroup.add(m);
      squareMeshes.set(sq, m);
      const mk = (geo, mat, y, order) => {
        const o = new T.Mesh(geo, mat);
        o.rotation.x = -Math.PI / 2; o.position.y = y;
        o.visible = false; o.renderOrder = order;
        boardGroup.add(o);
        return o;
      };
      overlays.set(sq, {
        fill: mk(fillGeo, hlMats.last, PIECE_Y + 0.0012, 4),
        dot: mk(dotGeo, hlMats.dot, PIECE_Y + 0.0022, 5),
        ring: mk(ringGeo, hlMats.ring, PIECE_Y + 0.0022, 5),
        frame: mk(rimGeo, hlMats.selected, PIECE_Y + 0.0026, 6),
      });
      overlays.get(sq).frame.rotation.z = Math.PI / 4;
    }
  }
  // --- coordenadas a-h / 1-8 gravadas na moldura, dos quatro lados
  const labelGroup = new T.Group(); boardGroup.add(labelGroup);
  const labelMeshes = [];
  {
    const makeLabel = (ch) => canvasTexture(T, 128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 86px Georgia, "Times New Roman", serif';
      ctx.fillStyle = 'rgba(20,9,3,0.9)';
      ctx.fillText(ch, w / 2 + 2, h / 2 + 4);          // sulco da gravação
      const g = ctx.createLinearGradient(0, 18, 0, 110);
      g.addColorStop(0, '#ffe9bd'); g.addColorStop(0.5, '#e8c88a'); g.addColorStop(1, '#c39a58');
      ctx.fillStyle = g;
      ctx.fillText(ch, w / 2, h / 2);
    });
    const geo = new T.PlaneGeometry(0.047, 0.047);
    const chars = [...FILES, ...'12345678'];
    const mats = Object.fromEntries(chars.map((c) => [c, new T.MeshBasicMaterial({
      map: makeLabel(c), transparent: true, depthWrite: false, toneMapped: false,
    })]));
    // cada rótulo sabe a que arquivo/fileira pertence; a orientação só muda
    // onde ele cai, então não existe jeito de a letra mentir sobre a casa.
    for (let i = 0; i < 8; i++) {
      for (const kind of ['fileNear', 'fileFar', 'rankLeft', 'rankRight']) {
        const isFile = kind.startsWith('file');
        const ch = isFile ? FILES[i] : String(i + 1);
        const m = new T.Mesh(geo, mats[ch]);
        m.rotation.x = -Math.PI / 2;
        m.position.y = TABLE_Y + 0.0335;
        m.renderOrder = 3;
        m.userData = { kind, i, ch };
        labelGroup.add(m);
        labelMeshes.push(m);
      }
    }
  }
  function layoutBoard() {
    for (const [sq, m] of squareMeshes) {
      const [x, z] = squareXZ(sq);
      m.position.x = x; m.position.z = z;
      for (const o of Object.values(overlays.get(sq))) { o.position.x = x; o.position.z = z; }
    }
    const edge = BOARD / 2 + BORDER / 2 + 0.002;
    for (const m of labelMeshes) {
      const { kind, i } = m.userData;
      // posição ao longo da borda, na orientação de quem está olhando
      const along = (v) => (orientation === 'w' ? v : -v);
      if (kind === 'fileNear' || kind === 'fileFar') {
        m.position.x = along((i - 3.5) * SQ);
        m.position.z = kind === 'fileNear' ? edge : -edge;
        m.rotation.z = kind === 'fileNear' ? 0 : Math.PI;
      } else {
        m.position.z = along((3.5 - i) * SQ);
        m.position.x = kind === 'rankLeft' ? -edge : edge;
        m.rotation.z = 0;
      }
      // o lado de lá fica discreto: quem lê é você
      m.material = m.material;
      m.visible = true;
      m.scale.setScalar(kind === 'fileFar' || kind === 'rankRight' ? 0.86 : 1);
    }
  }
  layoutBoard();

  let highlights = { selected: null, targets: [], lastMove: null, check: null };
  let hoverSquare = null;
  function paintHighlights(time = 0) {
    const hl = boardGroup.userData.hlMats;
    for (const o of overlays.values()) { o.fill.visible = o.dot.visible = o.ring.visible = o.frame.visible = false; }
    const set = (sq, mat) => {
      const o = overlays.get(sq); if (!o) return;
      o.fill.material = mat; o.fill.visible = true;
    };
    if (highlights.lastMove) {
      set(highlights.lastMove.from, hl.last);
      set(highlights.lastMove.to, hl.last);
    }
    if (hoverSquare && hoverSquare !== highlights.selected) set(hoverSquare, hl.hover);
    if (highlights.check) {
      set(highlights.check, hl.check);
      const o = overlays.get(highlights.check);
      if (o) { o.ring.visible = true; o.ring.material = hl.check; }
      hl.check.opacity = 0.52 + Math.sin(time * 0.006) * 0.22;
    }
    if (highlights.selected) {
      set(highlights.selected, hl.selected);
      const o = overlays.get(highlights.selected);
      if (o) { o.frame.visible = true; o.frame.material = hl.selected; o.ring.visible = true; o.ring.material = hl.selected; }
    }
    for (const t of highlights.targets) {
      const o = overlays.get(t.square); if (!o) continue;
      if (t.capture) { o.ring.visible = true; o.ring.material = hl.ring; } else o.dot.visible = true;
    }
  }

  /* ---------------------------------------------------------------- peças */
  const geos = pieceGeometries(T);
  const piecesGroup = new T.Group(); scene.add(piecesGroup);
  const pool = [];                       // peças fora do tabuleiro, prontas p/ voltar
  const onBoard = new Map();             // 'e4' -> objeto da peça
  let position = {};                     // 'e4' -> 'wp'

  function buildPiece(code) {
    const color = code[0], type = code[1];
    const g = new T.Group();
    const mat = color === 'w' ? M.cream : M.ebony;
    const detail = color === 'w' ? M.creamDetail : M.ebonyDetail;
    const felt = mesh(geos._felt, color === 'w' ? M.feltGreen : M.feltRed, 0, 0.0018, 0, g);
    felt.scale.setScalar(type === 'p' ? 0.88 : type === 'k' || type === 'q' ? 1.08 : 1);
    felt.receiveShadow = true;
    for (const geo of geos[type]) {
      const m = mesh(geo, mat, 0, 0.003, 0, g);
      m.castShadow = m.receiveShadow = true;
    }
    if (type === 'r') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const c = mesh(geos._crenel, mat, Math.cos(a) * 0.0195, 0.1055, Math.sin(a) * 0.0195, g);
        c.rotation.y = -a; c.castShadow = true;
      }
    } else if (type === 'q') {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        mesh(geos._ball, mat, Math.cos(a) * 0.0225, 0.1355, Math.sin(a) * 0.0225, g).castShadow = true;
      }
    } else if (type === 'k') {
      mesh(geos._crossV, mat, 0, 0.152, 0, g).castShadow = true;
      mesh(geos._crossH, mat, 0, 0.155, 0, g).castShadow = true;
    } else if (type === 'b') {
      const slash = mesh(geos._slash, detail, 0, 0.106, 0.004, g);
      slash.rotation.z = 0.62; slash.rotation.x = 0.12;
    } else if (type === 'n') {
      for (const sx of [-1, 1]) {
        mesh(geos._eye, detail, sx * 0.0145, 0.104, -0.010, g);
        const nostril = mesh(geos._eye, detail, sx * 0.0105, 0.074, -0.030, g);
        nostril.scale.setScalar(0.85);
      }
      const mane = mesh(geos._mane, detail, 0, 0.082, 0.0205, g);
      mane.rotation.x = 0.20;
    }
    const hit = new T.Mesh(geos._hit, new T.MeshBasicMaterial({ visible: false }));
    hit.scale.y = PIECE_H[type];
    hit.position.y = PIECE_H[type] / 2;
    hit.userData.pieceGroup = g;
    g.add(hit);
    g.userData = { code, type, color, hit, square: null };
    return g;
  }
  function takePiece(code) {
    const i = pool.findIndex((p) => p.userData.code === code);
    const p = i >= 0 ? pool.splice(i, 1)[0] : buildPiece(code);
    p.visible = true;
    p.scale.setScalar(1);
    p.rotation.set(0, 0, 0);
    if (!p.parent) piecesGroup.add(p);
    return p;
  }
  function releasePiece(p) {
    p.visible = false;
    p.userData.square = null;
    pool.push(p);
  }
  // Cavalo olha para o adversário dele; o resto é simétrico o bastante.
  function pieceFacing(p) {
    const mine = p.userData.color === orientation;
    return p.userData.type === 'n' ? (mine ? 0 : Math.PI) + (p.userData.color === 'w' ? 0.10 : -0.10) : 0;
  }
  function placePiece(p, sq) {
    const [x, z] = squareXZ(sq);
    p.position.set(x, PIECE_Y, z);
    p.rotation.y = pieceFacing(p);
    p.userData.square = sq;
  }
  function parsePosition(input) {
    if (!input) return {};
    if (typeof input === 'string') {
      const out = {};
      const rows = input.trim().split(/\s+/)[0].split('/');
      rows.forEach((row, ri) => {
        let f = 0;
        for (const ch of row) {
          if (/\d/.test(ch)) { f += Number(ch); continue; }
          if (!/[pnbrqk]/i.test(ch)) continue;
          out[FILES[f] + (8 - ri)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase();
          f++;
        }
      });
      return out;
    }
    const out = {};
    for (const [sq, v] of Object.entries(input)) {
      if (!v) continue;
      out[sq] = typeof v === 'string'
        ? (v.length === 2 ? v : (v === v.toUpperCase() ? 'w' : 'b') + v.toLowerCase())
        : v.color + v.type;
    }
    return out;
  }
  function setPosition(input) {
    const next = parsePosition(input);
    // mantém quem já está no lugar certo, recicla o resto
    for (const [sq, p] of [...onBoard]) {
      if (next[sq] !== p.userData.code) { onBoard.delete(sq); releasePiece(p); }
    }
    for (const [sq, code] of Object.entries(next)) {
      if (!onBoard.has(sq)) onBoard.set(sq, takePiece(code));
      placePiece(onBoard.get(sq), sq);
    }
    position = next;
  }

  /* ----------------------------------------------------------- personagens
   * Os .glb não têm nenhuma animação, então a pose sentada, a respiração, o
   * olhar e o braço que pega a peça são todos feitos nos ossos aqui. O truque
   * que torna isso tratável é nunca chutar ângulo de Euler: cada osso é girado
   * no espaço do mundo até o filho dele apontar para onde a gente quer. */
  const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const _q1 = new T.Quaternion(), _q2 = new T.Quaternion(), _q3 = new T.Quaternion();
  function rotateBoneWorld(bone, delta) {
    bone.parent.updateWorldMatrix(true, false);
    const parentW = bone.parent.getWorldQuaternion(_q1);
    _q2.copy(parentW).invert().multiply(delta).multiply(parentW);
    bone.quaternion.premultiply(_q2);
    bone.updateWorldMatrix(false, true);
  }
  function rotateBoneAxis(bone, axisWorld, angle) {
    if (!bone || !angle) return;
    rotateBoneWorld(bone, _q3.setFromAxisAngle(axisWorld, angle));
  }
  function aimBone(bone, child, target, weight = 1) {
    if (!bone || !child) return;
    bone.updateWorldMatrix(true, true);
    const origin = bone.getWorldPosition(V3());
    const cur = child.getWorldPosition(V3()).sub(origin);
    const want = target.clone().sub(origin);
    if (cur.lengthSq() < 1e-8 || want.lengthSq() < 1e-8) return;
    const delta = new T.Quaternion().setFromUnitVectors(cur.normalize(), want.normalize());
    if (weight < 1) delta.slerp(new T.Quaternion(), 1 - weight);
    rotateBoneWorld(bone, delta);
  }
  function aimBoneDir(bone, child, dir, weight = 1) {
    if (!bone || !child) return;
    bone.updateWorldMatrix(true, true);
    const origin = bone.getWorldPosition(V3());
    aimBone(bone, child, origin.addScaledVector(dir, 0.2), weight);
  }
  const findBone = (root, name) => {
    let found = null;
    root.traverse((o) => { if (!found && o.isBone && o.name.includes(name)) found = o; });
    return found;
  };

  // O scubby.glb vem com o corpo em outra unidade e de cabeça para baixo
  // (ver o aviso no topo). Aqui a geometria volta para metros, em pé, e as
  // matrizes de bind são recalculadas a partir do esqueleto, que está certo.
  function repairSkin(model) {
    model.updateMatrixWorld(true);
    let repaired = false;
    model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.geometry.computeBoundingBox();
      const size = o.geometry.boundingBox.getSize(V3());
      if (size.x < 5) return;                       // Foxy e o cigarro estão certos
      const fix = o.matrixWorld.clone().invert()
        .multiply(new T.Matrix4().makeTranslation(0, 0.07, -0.02))
        .multiply(new T.Matrix4().makeScale(-0.00515, -0.00592, -0.088));
      o.geometry.applyMatrix4(fix);
      const idx = o.geometry.index;                 // espelhar inverte as faces
      if (idx) {
        const a = idx.array;
        for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
        idx.needsUpdate = true;
      }
      o.bind(new T.Skeleton(o.skeleton.bones), o.matrixWorld);
      repaired = true;
    });
    return repaired;
  }
  // Para o jogador só os braços interessam: em primeira pessoa a cabeça e o
  // tronco dele não podem aparecer, e recortar os triângulos dos braços é
  // muito mais limpo do que plano de corte ou esconder o modelo atrás da mesa.
  function keepOnlyArms(model) {
    const armBones = /Upperarm|Forearm|Palm|Digit/;
    const drop = [];
    model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const geo = o.geometry;
      const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      if (!si || !geo.index) { drop.push(o); return; }
      const keep = o.skeleton.bones.map((b) => armBones.test(b.name));
      const dominant = new Uint8Array(si.count);
      for (let i = 0; i < si.count; i++) {
        let best = 0, bw = -1;
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k);
          if (w > bw) { bw = w; best = si.getComponent(i, k); }
        }
        dominant[i] = keep[best] ? 1 : 0;
      }
      const idx = geo.index.array, out = [];
      for (let i = 0; i < idx.length; i += 3) {
        if (dominant[idx[i]] && dominant[idx[i + 1]] && dominant[idx[i + 2]]) {
          out.push(idx[i], idx[i + 1], idx[i + 2]);
        }
      }
      if (!out.length) { drop.push(o); return; }
      geo.setIndex(out);
    });
    drop.forEach((o) => o.parent?.remove(o));
  }

  const SEATS = {
    opponent: { z: -0.96, ry: 0, pawX: 0.345, pawZ: 0.47 },
    // pawX/pawZ mais para dentro que o desenho original: em retrato estreito
    // as patas escuras do Scubby viravam só duas manchas cortadas nos cantos.
    player: { z: 0.96, ry: Math.PI, pawX: 0.42, pawZ: 0.56 },
  };
  const actors = { opponent: null, player: null };
  /* Emotes: o gesto em si mora no updateActor (braço + dedos) e o emoji
     garante que dá para ler o que foi dito mesmo com a pata pequena na tela
     do celular. O do oponente é sprite no mundo; o de quem manda é DOM em
     espaço de tela, pelo motivo contado logo abaixo.

     O estado do emote mora no ASSENTO, não no ator. Antes ele era um campo
     do ator e playEmote devolvia false sem modelo: na partida em que o
     Scubby não carregou, apertar 👍 só acendia o botão — nem o emoji
     aparecia, dos dois lados. Agora o emoji sempre aparece (a posição sai
     da geometria fixa da cadeira) e o braço entra quando há modelo. */
  const EMOTE_EMOJI = { thumbUp: '👍', middle: '🖕', thumbDown: '👎' };
  const EMOTE_DUR = 1800;
  /* Teto do que um quadro pode consumir da janela. Num aparelho normal o
     intervalo entre quadros fica bem abaixo disso e o gesto dura 1,8 s de
     relógio; quando o parse de um .glb ou o decode de uma textura prende a
     thread, o quadro seguinte só cobra este pedaço, nunca a travada inteira. */
  const EMOTE_MAX_FRAME_MS = 120;
  const emoteSprites = { opponent: null };
  const emotes = { opponent: null, player: null };
  // olhar sincronizado de cada assento (o outro jogador / os dois, p/ espectador)
  const remoteLook = {
    opponent: { yaw: 0, pitch: 0, curYaw: 0, curPitch: 0, at: 0 },
    player: { yaw: 0, pitch: 0, curYaw: 0, curPitch: 0, at: 0 },
  };
  // coordenadas do assento -> mundo, sem precisar do root de um ator
  function seatLocal(seat, x, y, z) {
    const cfg = SEATS[seat];
    return cfg.ry ? V3(-x, y, cfg.z - z) : V3(x, y, cfg.z + z);
  }

  /* O emoji de quem manda mora no DOM, em espaço de tela.
   *
   * Ele era um sprite numa posição fixa do mundo, e o fitCamera não o
   * incluía no enquadramento: no harness largo (aspecto 1,4) o centro caía
   * em NDC x +0,71 e aparecia, mas no palco de celular ele ia para +1,02
   * (aspecto 1,0), +1,17 (0,75) e +1,06 (0,46) — fora da tela, justamente
   * para quem apertou o botão. Quem recebia via, porque o sprite do
   * oponente fica longe da câmera e bem dentro do quadro. Na câmera elevada
   * o sprite cabia, só que pequeno e sem braço nenhum para dar contexto.
   *
   * Agora é um medalhão do bar — madeira escura, aro dourado, biquinho
   * apontando para a pata — com tamanho em pixels do palco e posição
   * projetada da ponta do gesto, sempre presa para dentro das bordas. O
   * tamanho não depende da distância da câmera, então o emoji lê igual em
   * retrato, em paisagem, na câmera elevada e sem modelo nenhum. Quem
   * anima o medalhão é o mesmo relógio de quadros pintados da pata, não
   * uma animação CSS: CSS corre no relógio de parede e terminaria sozinha
   * durante uma travada da thread, recriando a outra metade do bug.
   * O oponente continua sprite no mundo, porque lá o emoji pertence ao
   * personagem do outro lado da mesa e o enquadramento sempre o conteve. */
  const playerEmoteEl = document.createElement('div');
  playerEmoteEl.dataset.lordEmote = 'player';
  playerEmoteEl.setAttribute('aria-hidden', 'true');
  playerEmoteEl.style.cssText = 'position:absolute;left:0;top:0;z-index:6;pointer-events:none;'
    + 'opacity:0;visibility:hidden;will-change:transform,opacity';
  const playerEmoteTail = document.createElement('div');
  playerEmoteTail.style.cssText = 'position:absolute;left:50%;bottom:-4%;width:17%;height:17%;'
    + 'transform:translateX(-50%) rotate(45deg);background:#241108;'
    + 'border-right:2px solid rgba(240,195,107,.92);border-bottom:2px solid rgba(240,195,107,.92);'
    + 'border-bottom-right-radius:4px';
  const playerEmoteBubble = document.createElement('div');
  playerEmoteBubble.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;'
    + 'border-radius:50%;background:radial-gradient(circle at 35% 28%, #533219 0%, #2b1609 58%, #180b05 100%);'
    + 'border:2px solid rgba(240,195,107,.92);'
    + 'box-shadow:0 12px 26px rgba(0,0,0,.58), inset 0 0 0 3px rgba(20,9,4,.92),'
    + ' inset 0 0 0 5px rgba(240,195,107,.30), inset 0 -14px 22px rgba(0,0,0,.38),'
    + ' inset 0 10px 18px rgba(255,205,130,.10)';
  const playerEmoteEmoji = document.createElement('span');
  playerEmoteEmoji.style.cssText = 'line-height:1;'
    + 'font-family:system-ui,"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif;'
    + 'filter:drop-shadow(0 4px 6px rgba(0,0,0,.55))';
  playerEmoteBubble.appendChild(playerEmoteEmoji);
  playerEmoteEl.appendChild(playerEmoteTail);
  playerEmoteEl.appendChild(playerEmoteBubble);
  container.appendChild(playerEmoteEl);

  /* Para onde a pata direita sobe. A do oponente tem lugar fixo no mundo; a
     do jogador é puxada para dentro do quadro conforme a câmera de agora,
     porque o ponto fixo antigo projetava em NDC x +0,99 a +1,13 nas telas
     estreitas — a palma inteira nascia fora, e o pouco que entrava era o
     antebraço. A conta usa a projeção de verdade (centro mais o raio da
     palma), não uma tabela por aspecto: girar o celular, trocar de câmera
     ou mudar o fov continua valendo, e numa tela larga o ponto já cabe e
     nada muda. Mover só o gesto, em vez de incluí-lo no fitCamera durante
     o emote, evita o tranco de a câmera recuar a cada 👍. */
  function raisedPawPoint(seat) {
    const actor = actors[seat];
    // longe da câmera e sobre a borda do tabuleiro: perto, a pata virava
    // um borrão gigante e torto ocupando metade da tela de quem mandou
    const point = actor ? actor.local(-0.20, 1.18, 0.60) : seatLocal(seat, -0.20, 1.18, 0.60);
    if (seat !== 'player') return point;
    /* Puxa a pata levantada para dentro do quadro nos dois eixos, usando a
       projeção de verdade: em câmera elevada, retrato estreito ou olhar
       desviado, o gesto de quem manda nunca nasce fora da tela. */
    camera.updateMatrixWorld();
    const camRight = V3(1, 0, 0).applyQuaternion(camera.quaternion);
    const camUp = V3(0, 1, 0).applyQuaternion(camera.quaternion);
    for (let i = 0; i < 4; i++) {
      const n = point.clone().project(camera);
      const dist = Math.max(camera.position.distanceTo(point), 0.2);
      const dx = clamp(n.x, -0.72, 0.72) - n.x;
      const dy = clamp(n.y, -0.55, 0.68) - n.y;
      if (!dx && !dy) break;
      point.addScaledVector(camRight, dx * dist * 0.55)
        .addScaledVector(camUp, dy * dist * 0.55);
    }
    return point;
  }

  /* O relógio do emote só anda em quadro pintado.
   *
   * Antes playEmote gravava start: now() e o frame() desenhava o que ainda
   * estivesse vivo 1,8 s depois. Com a thread presa no parse de um modelo,
   * no decode de uma textura de 4096 ou num quadro muito lento, o emote
   * expirava inteiro sem nunca ter sido pintado — e o harness antigo não
   * via, porque congelava o relógio antes de tirar a foto. Agora o pedido
   * fica na fila com age 0: o primeiro quadro que a cena de fato desenha
   * carimba o início, e cada quadro seguinte avança a idade pelo intervalo
   * desde o quadro anterior, com teto. Vale para os dois assentos, então
   * nem quem manda nem quem recebe perde o gesto para uma travada. O
   * relógio congelado dos testes de foto continua determinístico: congelado,
   * a idade é a distância exata desde o pedido. */
  function advanceEmote(emote, t) {
    if (frozenAt !== null) {
      emote.age = Math.max(t - emote.queuedAt, 0);
      emote.lastPaint = t;
      return emote.age;
    }
    if (emote.lastPaint === null) {
      emote.start = t;               // primeiro quadro pintado
      emote.lastPaint = t;
      emote.paintedFrames = 1;
      emote.age = 460;               // primeiro quadro já é a pose cheia, mesmo a poucos fps
    } else {
      emote.paintedFrames = (emote.paintedFrames || 0) + 1;
      const frameAge = emote.age + clamp(t - emote.lastPaint, 0, EMOTE_MAX_FRAME_MS);
      const realAge = 460 + Math.max(t - emote.start, 0);
      emote.age = Math.max(frameAge, Math.min(realAge, emote.dur));
      emote.lastPaint = t;
      // janela mínima de relógio real E de quadros pintados: em navegador
      // a poucos fps o gesto não nasce e morre entre duas capturas
      if (emote.age >= emote.dur && t - emote.start < 9000
        && (emote.paintedFrames < 20 || t - emote.start < 4200)) {
        emote.age = emote.dur * 0.55;   // platô da pose cheia
      }
    }
    return emote.age;
  }
  const easeOutBack = (x) => { const c = 1.25; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  function paintPlayerEmote(emote) {
    const age = emote.age, dur = emote.dur;
    const enter = clamp(age / 280, 0, 1);
    const leave = clamp((dur - age) / 340, 0, 1);
    // diâmetro em pixels do palco: grande no celular, sem virar cartaz no monitor
    const d = clamp(Math.min(viewW, viewH) * 0.11, 40, 56);
    /* A posição sai da ponta do gesto projetada na câmera de agora, então o
       medalhão flutua logo acima da pata levantada; sem modelo ou na câmera
       elevada a mesma geometria da cadeira dá o lugar, e o clamp garante o
       medalhão inteiro dentro do palco em qualquer aspecto. */
    // apoio discreto no canto, nunca sobre a pata: o gesto se lê na mão.
    // Só aparece de verdade quando não há modelo para fazer o gesto.
    const margin = 10;
    const cx = viewW - d / 2 - margin;
    const cy = d / 2 + margin;
    // entra com um pulinho e leve inclinação, flutua, e sai subindo e encolhendo
    const scale = (0.32 + 0.68 * easeOutBack(enter)) * (0.84 + 0.16 * smooth(leave));
    const rise = (1 - easeOut(enter)) * 26 - (1 - smooth(leave)) * 16
      + Math.sin(age * 0.006) * 2.5 * smooth(enter) * smooth(leave);
    const tilt = -7 * (1 - enter) + 3 * (1 - leave);
    playerEmoteEl.style.width = d + 'px';
    playerEmoteEl.style.height = d + 'px';
    playerEmoteEl.style.transform = `translate(${cx - d / 2}px, ${cy - d / 2 + rise}px) rotate(${tilt}deg) scale(${scale})`;
    playerEmoteEl.style.opacity = String((actors.player ? 0 : 0.92) * clamp(age / 90, 0, 1) * smooth(clamp((dur - age) / 300, 0, 1)));
    playerEmoteEl.style.visibility = 'visible';
    playerEmoteEmoji.style.fontSize = Math.round(d * 0.58) + 'px';
    // o emoji acompanha a piada: o dedo do meio balança, a joia pula, o negativo afunda
    const hold = smooth(enter) * smooth(leave);
    const wiggle = emote.kind === 'middle'
      ? `rotate(${Math.sin(age * 0.035) * 9 * hold}deg) translateY(${Math.sin(age * 0.035) * 2 * hold}px)`
      : emote.kind === 'thumbUp'
        ? `translateY(${-Math.abs(Math.sin(age * 0.011)) * 5 * hold}px)`
        : `translateY(${Math.abs(Math.sin(age * 0.011)) * 5 * hold}px)`;
    playerEmoteEmoji.style.transform = wiggle;
  }
  function hideEmote(seat) {
    if (seat === 'player') {
      if (playerEmoteEl.style.visibility === 'hidden') return;
      playerEmoteEl.style.opacity = '0';
      playerEmoteEl.style.visibility = 'hidden';
    } else if (emoteSprites.opponent) emoteSprites.opponent.sprite.visible = false;
  }
  function paintEmote(seat, emote) {
    if (seat === 'player') { paintPlayerEmote(emote); return; }
    const sprite = emoteSprites.opponent?.sprite;
    if (!sprite) return;
    const f = emote.age / emote.dur;
    const env = smooth(clamp(f / 0.22, 0, 1)) * smooth(clamp((1 - f) / 0.25, 0, 1));
    sprite.position.copy(seatLocal(seat, -0.46, 1.58, 0.46));
    sprite.position.y += Math.sin(clamp(f, 0, 1) * Math.PI) * 0.05;
    const scale = 0.16 * (0.55 + 0.45 * env);
    sprite.scale.set(scale, scale, 1);
    sprite.material.opacity = actors[seat] ? 0 : clamp(env * 1.6, 0, 1);
    sprite.visible = !actors[seat];
  }
  /* Chamado de dentro do frame(), logo antes de a cena desenhar: é este o
     quadro pintado que faz o relógio do emote andar. */
  function updateEmotes(t) {
    for (const seat of ['opponent', 'player']) {
      const emote = emotes[seat];
      if (!emote) { hideEmote(seat); continue; }
      if (advanceEmote(emote, t) >= emote.dur) {
        emotes[seat] = null;
        hideEmote(seat);
        const actor = actors[seat];
        // se um lance assumiu a pata no meio, quem devolve ela é o lance
        if (actor && !animating) {
          actor.paws.R.pos.copy(actor.rest.R); actor.paws.R.curl = 0; actor.paws.R.pitch = 0.10; actor.paws.R.gesture = null; actor.paws.R.gestureEnv = 0;
        }
        continue;
      }
      paintEmote(seat, emote);
    }
  }
  function emoteSprite(seat, kind) {
    if (!emoteSprites[seat]) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
      sprite.renderOrder = 20;
      sprite.visible = false;
      scene.add(sprite);
      emoteSprites[seat] = { sprite, canvas, texture };
    }
    const e = emoteSprites[seat], ctx = e.canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    ctx.font = '190px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillText(EMOTE_EMOJI[kind], 128, 138);
    e.texture.needsUpdate = true;
    return e.sprite;
  }
  function playEmote(seat, kind) {
    if (!SEATS[seat] || !EMOTE_EMOJI[kind]) return false;
    /* Só enfileira: a idade nasce 0 e o relógio só começa no primeiro
       quadro pintado (advanceEmote). O emoji já fica montado na posição
       inicial, invisível, para o clique responder na hora sem que o tempo
       de espera coma nada do gesto. `start` começa igual ao pedido e é
       recarimbado nesse primeiro quadro. */
    const emote = {
      kind, dur: EMOTE_DUR, queuedAt: now(), start: now(), age: 460, lastPaint: null, paintedFrames: 0,
    };
    emotes[seat] = emote;
    if (seat === 'player') playerEmoteEmoji.textContent = EMOTE_EMOJI[kind];
    else emoteSprite(seat, kind);
    paintEmote(seat, emote);
    return true;
  }
  const actorKeys = { opponent: undefined, player: undefined };
  const parsedModels = new Map();      // key -> Promise da cena-fonte do .glb
  const loader = new GLTFLoader();

  /* A pílula de carregamento. Ela só existe enquanto há trabalho de verdade
     em andamento, e o trabalho inteiro tem prazo — download, parse e o
     import do SkeletonUtils. É essa combinação que garante que a mensagem
     sempre some: antes ela só sumia no finally de uma promessa que podia
     nunca resolver. */
  let disposedFlag = false;
  const loadingJobs = new Map();       // assento -> {label, state, startedAt}
  function paintLoading() {
    // reconciliação: ator sentado nunca convive com pílula do próprio assento
    for (const [seat] of [...loadingJobs]) if (actors[seat]) loadingJobs.delete(seat);
    if (!loadingJobs.size) { loadingEl.style.opacity = '0'; loadingEl.style.visibility = 'hidden'; loadingEl.textContent = ''; return; }
    const job = loadingJobs.values().next().value;
    const st = job.state || {};
    const parts = [];
    if (st.phase === 'montando') parts.push('quase lá');
    else {
      if (st.attempt > 1) parts.push('a conexão tropeçou, tentando de novo ('
        + st.attempt + '/' + modelTiming.attempts + ')');
      if (typeof st.pct === 'number') parts.push(st.pct + '%');
      else if (st.received) parts.push((st.received / 1048576).toFixed(1).replace('.', ',') + ' MB');
    }
    loadingEl.textContent = job.label + '…' + (parts.length ? ' ' + parts.join(' · ') : '');
    loadingEl.style.visibility = 'visible'; loadingEl.style.opacity = '1';
  }

  /* Watchdog da pílula: independente do loop de render (que pode estar a
     poucos fps ou pausado), nenhum job vive além do prazo total possível
     nem sobrevive ao ator sentado. Sem exceção: sentou, falhou ou
     desistiu, a pílula some. */
  const loadingWatchdog = setInterval(() => {
    if (disposedFlag) { clearInterval(loadingWatchdog); return; }
    let changed = false;
    for (const [seat, job] of [...loadingJobs]) {
      if (actors[seat] || now() - job.startedAt > 90000) {
        loadingJobs.delete(seat); changed = true;
      }
    }
    if (changed) paintLoading();
  }, 500);
  async function loadModel(key, report = () => {}) {
    const buffer = await downloadModelBuffer(modelUrl(modelsBaseUrl, key), modelTiming, report);
    report({ phase: 'montando', pct: 100 });
    if (!parsedModels.has(key)) {
      // slice: o buffer do cache é compartilhado com outras cenas, e o
      // parser não tem por que encostar no original
      const parsed = loader.parseAsync(buffer.slice(0), modelsBaseUrl).then((g) => g.scene);
      parsed.catch(() => { if (parsedModels.get(key) === parsed) parsedModels.delete(key); });
      parsedModels.set(key, parsed);
    }
    /* Prazo do parse sem retry automático: parse não se cancela, então uma
       segunda tentativa só colocaria dois parses disputando a mesma thread.
       A promessa continua em cache — se o jogador apertar "tentar de novo",
       ele espera o parse que já está andando, que a essa altura costuma ter
       terminado. */
    let source;
    try {
      source = await withTimeout(parsedModels.get(key), modelTiming.parseMs,
        'a montagem de ' + key + '.glb');
    } catch (e) {
      // quem chamou pode esperar o parse terminar em segundo plano e sentar
      // o personagem atrasado, sem segurar a pílula na tela enquanto isso
      if (e.kind === 'timeout') e.pendingParse = parsedModels.get(key);
      throw e;
    }
    // cada assento precisa do próprio esqueleto, então clonamos com os ossos
    const { clone } = await importSkeletonUtils();
    const model = clone(source);
    // o clone compartilha geometria, e a gente recorta os braços do jogador
    // e conserta o skin do Scubby: sem isto, trocar de assento decepava o outro
    model.traverse((o) => { if (o.isMesh) o.geometry = o.geometry.clone(); });
    return model;
  }
  let skeletonUtils = null, skeletonAttempt = 0;
  async function importSkeletonUtils() {
    if (skeletonUtils) return skeletonUtils;
    if (options.SkeletonUtils) return (skeletonUtils = options.SkeletonUtils);
    // este import também pendurava a pílula para sempre se o CDN engasgasse
    // depois do download; import() pendurado não se cancela, então a nova
    // tentativa precisa de outra URL para não cair na mesma promessa
    let last;
    for (let i = 0; i < 2; i++) {
      const bust = skeletonAttempt++ ? '?tentativa=' + skeletonAttempt : '';
      try {
        skeletonUtils = await withTimeout(import(/* @vite-ignore */
          'https://cdn.jsdelivr.net/npm/three@0.160.1/examples/jsm/utils/SkeletonUtils.js/+esm' + bust),
        20000, 'o carregamento do SkeletonUtils');
        return skeletonUtils;
      } catch (e) { last = e; }
    }
    throw last;
  }

  function buildActor(model, seat, key) {
    repairSkin(model);
    // cigarro do Scubby vem preso na altura dos olhos; olhos e corpo ficam
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.castShadow = true;
      o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => { m.roughness = Math.max(m.roughness ?? 0.8, 0.62); });
      if (seat === 'player') {
        // braço escuro em primeiro plano some no tampo: um emissivo quente
        // mínimo separa a pata da mesa sem virar lanterna.
        o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          if ('emissive' in m) { m.emissive.setHex(0x2a140c); m.emissiveIntensity = 0.38; }
        });
      }
      if (o.isSkinnedMesh) {
        o.geometry.computeBoundingBox();
        const s = o.geometry.boundingBox.getSize(V3());
        if (Math.max(s.x, s.y, s.z) < 0.35 && o.skeleton.bones.some((b) => /Mouth/.test(b.name))) {
          const si = o.geometry.attributes.skinIndex;
          if (si && /Mouth/.test(o.skeleton.bones[si.getX(0)]?.name || '')) o.visible = false;
        }
      }
    });
    if (seat === 'player' && !spectator) keepOnlyArms(model);

    const cfg = SEATS[seat];
    const root = new T.Group();
    root.position.set(0, 0, cfg.z);
    root.rotation.y = cfg.ry;
    root.add(model);
    scene.add(root);
    root.updateMatrixWorld(true);

    const bones = {
      pelvis: findBone(model, 'HumanPelvis'),
      spine1: findBone(model, 'HumanSpine1'), spine2: findBone(model, 'HumanSpine2'),
      spine3: findBone(model, 'HumanSpine3'), neck: findBone(model, 'HumanNeck'),
      head: findBone(model, 'HumanHead_'),
    };
    for (const s of ['L', 'R']) {
      bones[s] = {
        thigh: findBone(model, `Human${s}Thigh`), calf: findBone(model, `Human${s}Calf`),
        foot: findBone(model, `Human${s}Foot`),
        collar: findBone(model, `Human${s}Collarbone`),
        upper: findBone(model, `Human${s}Upperarm`), fore: findBone(model, `Human${s}Forearm1`),
        fore2: findBone(model, `Human${s}Forearm2`), palm: findBone(model, `Human${s}Palm`),
        finger: findBone(model, `Human${s}Digit31`),
        toe: null,
      };
      bones[s].toe = bones[s].foot?.children.find((c) => c.isBone) || null;
      bones[s].digits = [];
      bones[s].palm?.traverse((o) => { if (o.isBone && o !== bones[s].palm) bones[s].digits.push(o); });
    }
    // senta o modelo pela pelve, não pela bounding box
    const seatY = key === 'scubby' ? 0.575 : 0.59;
    const pelvisW = bones.pelvis.getWorldPosition(V3());
    const want = root.localToWorld(V3(0, seatY, -0.03));
    model.position.add(root.worldToLocal(want.clone()).sub(root.worldToLocal(pelvisW.clone())));
    root.updateMatrixWorld(true);

    const actor = {
      seat, key, root, model, bones, cfg,
      basePos: root.position.clone(),
      focus: V3(0, PIECE_Y, 0), focusGoal: V3(0, PIECE_Y, 0),
      shift: 0, lean: 0, reaction: null, glanceUntil: 0,
      paws: {}, rest: {}, armLen: {}, phase: seat === 'player' ? 2.1 : 0, sleeves: {},
    };
    const local = (x, y, z) => root.localToWorld(V3(x, y, z));
    actor.local = local;
    // leitura antiga (testes de foto): o estado é do assento, o ator só aponta
    Object.defineProperty(actor, 'emote', {
      get: () => emotes[seat], set: (v) => { emotes[seat] = v; },
    });
    actor.forward = V3(0, 0, 1).applyQuaternion(root.quaternion);
    actor.right = V3(1, 0, 0).applyQuaternion(root.quaternion);

    /* pose sentada feita à mão */
    for (const s of ['L', 'R']) {
      const b = bones[s], sign = s === 'L' ? 1 : -1;
      aimBone(b.thigh, b.calf, local(sign * 0.155, 0.545, 0.34));       // coxa para a frente
      aimBone(b.calf, b.foot, local(sign * 0.175, 0.105, 0.28));        // canela descendo
      if (b.toe) aimBone(b.foot, b.toe, local(sign * 0.19, 0.045, 0.47)); // pé no chão
    }
    // coluna levemente inclinada para a mesa, ombros caídos
    rotateBoneAxis(bones.spine1, actor.right, 0.10);
    rotateBoneAxis(bones.spine2, actor.right, 0.09);
    rotateBoneAxis(bones.spine3, actor.right, 0.05);
    rotateBoneAxis(bones.neck, actor.right, -0.10);
    for (const s of ['L', 'R']) {
      const sign = s === 'L' ? 1 : -1;
      rotateBoneAxis(bones[s].collar, actor.forward, -sign * 0.06);
    }
    root.updateMatrixWorld(true);
    // guarda a pose: todo quadro recomeça dela e reaplica vida + IK
    actor.pose = [];
    model.traverse((o) => { if (o.isBone) actor.pose.push([o, o.quaternion.clone()]); });
    for (const s of ['L', 'R']) {
      const b = bones[s], sign = s === 'L' ? 1 : -1;
      const S = b.upper.getWorldPosition(V3());
      const E = b.fore.getWorldPosition(V3());
      const W = b.palm.getWorldPosition(V3());
      actor.armLen[s] = { l1: S.distanceTo(E), l2: E.distanceTo(W), shoulderRest: S };
      // pata apoiada na mesa, ao lado do tabuleiro — nunca sobre uma casa
      actor.rest[s] = local(sign * cfg.pawX, TABLE_Y + (seat === 'player' ? 0.072 : 0.035), cfg.pawZ);
      (actor.baseRest ||= {})[s] = actor.rest[s].clone();
      actor.paws[s] = { pos: actor.rest[s].clone(), pitch: 0.10, curl: 0, gesture: null, gestureEnv: 0 };
    }
    return actor;
  }

  // IK analítico de dois ossos, com o cotovelo apontando para baixo e para fora
  function solveArm(actor, s) {
    const b = actor.bones[s];
    if (!b.upper || !b.fore || !b.palm) return;
    const { l1, l2 } = actor.armLen[s];
    const sign = s === 'L' ? 1 : -1;
    b.upper.updateWorldMatrix(true, false);
    const S = b.upper.getWorldPosition(V3());
    let target = actor.paws[s].pos.clone();
    const toT = target.clone().sub(S);
    const maxD = l1 + l2 - 0.012, minD = Math.abs(l1 - l2) + 0.05;
    const d = clamp(toT.length(), minD, maxD);
    target = S.clone().addScaledVector(toT.normalize(), d);
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0.0001));
    const axis = target.clone().sub(S).normalize();
    const pole = V3(0, -1, 0)
      .addScaledVector(actor.right, sign * 0.85)
      .addScaledVector(actor.forward, -0.45);
    pole.addScaledVector(axis, -pole.dot(axis));
    if (pole.lengthSq() < 1e-6) pole.set(0, -1, 0);
    pole.normalize();
    const elbow = S.clone().addScaledVector(axis, a).addScaledVector(pole, h);
    aimBone(b.upper, b.fore, elbow);
    aimBone(b.fore, b.palm, target);
    // pata espalmada na mesa, ou virando por cima da peça na hora de pegar
    const pitch = actor.paws[s].pitch;
    const dir = actor.forward.clone().multiplyScalar(Math.cos(pitch))
      .add(V3(0, -Math.sin(pitch), 0)).normalize();
    aimBoneDir(b.palm, b.finger, dir, 0.82);
    const curl = actor.paws[s].curl;
    const gesture = actor.paws[s].gesture;
    const gestureEnv = actor.paws[s].gestureEnv || 0;
    if (gesture && gestureEnv > 0.01) {
      /* Orientação completa da mão, seguindo as referências do Henrique:
         dedo do meio de frente para quem recebe (palma para o oponente,
         dedo isolado para cima, punho fechado); joia com o punho de frente
         e o dedão para cima; joia pra baixo é o mesmo punho virado, dedão
         para baixo. Quem manda vê o dorso legível, quem recebe vê a palma.
         O quadro da mão sai dos próprios ossos: dedo = palma->médio,
         lado = indicador->mínimo, normal da palma = lado x dedo. */
      const byDigit = {};
      for (const dgt of b.digits) {
        const m = /Digit(\d)(\d)/.exec(dgt.name);
        if (m) (byDigit[m[1]] ||= {})[m[2]] = dgt;
      }
      const wp = (o) => o.getWorldPosition(V3());
      // direção do dedo é knuckle->ponta; palma->knuckle é o comprimento
      // da mão, não a direção dos dedos (confundir os dois torcia tudo)
      const curFinger = wp(byDigit[3][2]).sub(wp(byDigit[3][1])).normalize();
      const curSide = wp(byDigit[2][1]).sub(wp(byDigit[4][1])).normalize();
      const curNormal = V3().crossVectors(curSide, curFinger).normalize();
      curSide.crossVectors(curFinger, curNormal).normalize();
      const F = actor.forward, U = V3(0, 1, 0);
      /* Fotos da mão do Henrique, vista de quem manda: dedo do meio com a
         palma para o próprio jogador, médio bem vertical e isolado no
         centro, vizinhos dobrados para dentro sobre a palma e o polegar
         segurando do lado; joia de perfil, palma para quem manda, punho
         fechado de frente e dedão vertical saindo do topo; joia pra baixo
         é o punho de perfil com as costas para quem manda e o dedão
         vertical para baixo. Quem recebe vê o outro lado da mesma mão. */
      const want = gesture === 'middle'
        ? { finger: U.clone().addScaledVector(F, 0.05).normalize(), normal: F.clone().negate() }
        : gesture === 'thumbUp'
          ? { finger: actor.right.clone(), normal: F.clone().negate() }
          : { finger: actor.right.clone(), normal: F.clone() };
      const wantSide = V3().crossVectors(want.finger, want.normal).normalize();
      want.normal.crossVectors(wantSide, want.finger).normalize();
      const qCur = new T.Quaternion().setFromRotationMatrix(
        new T.Matrix4().makeBasis(curSide, curFinger, curNormal));
      const qWant = new T.Quaternion().setFromRotationMatrix(
        new T.Matrix4().makeBasis(wantSide, want.finger, want.normal));
      const delta = qWant.multiply(qCur.invert());
      delta.slerp(new T.Quaternion(), 1 - gestureEnv);
      rotateBoneWorld(b.palm, delta);
      /* Dedos: só o do recado esticado, os outros fecham de verdade em
         torno do eixo lateral da mão já orientada (positivo = ponta do
         dedo em direção à palma). O rig tem quatro dedos: Digit1 polegar,
         Digit2 indicador, Digit3 médio, Digit4 anelar/mínimo. */
      const side = wantSide;
      const extended = gesture === 'middle' ? '3' : '1';
      for (const dgt of b.digits) {
        const m = /Digit(\d)(\d)/.exec(dgt.name);
        if (!m) continue;
        const joint = Number(m[2]);
        if (m[1] === extended) {
          rotateBoneAxis(dgt, side, -0.10 * gestureEnv);
        } else if (gesture === 'middle' && m[1] === '1') {
          // polegar segurando do lado, sobre o indicador dobrado
          const bend = joint === 1 ? 0.55 : joint === 2 ? 0.75 : 0.55;
          rotateBoneAxis(dgt, side, -bend * gestureEnv);
          if (joint === 1) rotateBoneAxis(dgt, F, -0.30 * gestureEnv);
        } else {
          const bend = gesture === 'thumbUp'
            ? (joint === 1 ? 1.15 : joint === 2 ? 1.00 : 0.75)
            : gesture === 'thumbDown'
              ? -(joint === 1 ? 0.55 : joint === 2 ? 0.95 : 0.75)
              : -(joint === 1 ? 1.25 : joint === 2 ? 1.15 : 0.85);
          rotateBoneAxis(dgt, side, bend * gestureEnv);
        }
      }
      // o dedo do recado apontado de verdade: médio para cima, dedão
      // para cima ou para baixo, sem depender da torção que veio do IK
      const ext = byDigit[extended];
      if (ext?.[1] && ext?.[2]) {
        const aimDir = gesture === 'thumbDown' ? U.clone().negate() : U.clone();
        // segmento a segmento: mirar só a base deixava a ponta do dedão
        // deitada no quadro de perfil da joia
        for (let j = 1; ext[j] && ext[j + 1]; j++) aimBoneDir(ext[j], ext[j + 1], aimDir, gestureEnv);
        if (gesture !== 'middle') {
          // dedão para fora da silhueta do punho, senão some atrás dos
          // dedos fechados para quem está do outro lado da mesa
          const thumbSide = Math.sign(wp(ext[1]).sub(wp(b.palm)).dot(wantSide)) || 1;
          rotateBoneAxis(ext[1], F, -thumbSide * 0.38 * gestureEnv
            * (gesture === 'thumbDown' ? -1 : 1));
          if (gesture === 'thumbDown' && ext[2])
            rotateBoneAxis(ext[2], F, -1.15 * gestureEnv);
        }
      }
    } else if (curl > 0.01) {
      for (const dgt of b.digits) rotateBoneAxis(dgt, actor.right, curl * 0.34);
    }
  }

  function updateActor(actor, t, dt) {
    if (!actor) return;
    for (const [bone, q] of actor.pose) bone.quaternion.copy(q);
    const breathe = Math.sin(t * 0.00135 + actor.phase);
    const breathe2 = Math.sin(t * 0.00135 + actor.phase - 0.6);
    // deslocamento do corpo ao alcançar uma casa longe (a outra pata fica
    // plantada na mesa, que é o que faz o gesto parecer peso de verdade)
    actor.root.position.copy(actor.basePos)
      .addScaledVector(actor.forward, actor.shift)
      .add(V3(0, actor.shift * 0.22 + breathe * 0.0035, 0));
    let lean = actor.lean + breathe2 * 0.018;
    let nod = 0, sway = Math.sin(t * 0.00042 + actor.phase) * 0.035;
    if (actor.reaction) {
      const f = (t - actor.reaction.start) / actor.reaction.dur;
      if (f >= 1) actor.reaction = null;
      else {
        const env = Math.sin(Math.PI * clamp(f, 0, 1));
        lean += env * actor.reaction.lean;
        nod = Math.sin(f * Math.PI * (actor.reaction.nods || 2)) * env * actor.reaction.nod;
        sway += env * (actor.reaction.sway || 0);
      }
    }
    rotateBoneAxis(actor.bones.spine1, actor.right, lean * 0.42);
    rotateBoneAxis(actor.bones.spine2, actor.right, lean * 0.38 + breathe * 0.014);
    rotateBoneAxis(actor.bones.spine3, actor.right, lean * 0.20 + breathe * 0.010);
    rotateBoneAxis(actor.bones.spine2, actor.forward, sway * 0.35);

    // olhar: a cabeça segue a peça que está se mexendo, encara você de vez em
    // quando e volta para o tabuleiro. É isso que tira o ar de estátua.
    actor.focus.lerp(actor.focusGoal, 1 - Math.pow(0.0025, dt));
    if (actor.seat === 'opponent' || spectator) {
      actor.root.updateMatrixWorld(true);
      const headW = actor.bones.head.getWorldPosition(V3());
      const localFocus = actor.root.worldToLocal(actor.focus.clone());
      const localHead = actor.root.worldToLocal(headW.clone());
      const d = localFocus.sub(localHead);
      const yaw = clamp(Math.atan2(d.x, Math.max(d.z, 0.05)), -0.72, 0.72);
      const pitch = clamp(Math.atan2(-d.y, Math.hypot(d.x, d.z)), -0.30, 0.62) * 0.72;
      const idleYaw = Math.sin(t * 0.00031 + actor.phase) * 0.05;
      // olhar sincronizado manda na cabeça enquanto estiver fresco (4 s):
      // yaw positivo = olhando para a própria direita; pitch positivo = para cima.
      const rl = remoteLook[actor.seat];
      const rlK = 1 - Math.pow(0.001, dt);
      rl.curYaw += (rl.yaw - rl.curYaw) * rlK;
      rl.curPitch += (rl.pitch - rl.curPitch) * rlK;
      const fresh = rl.at && (t - rl.at < 4000 || frozenAt !== null);
      const lookYaw = fresh ? clamp(-rl.curYaw, -0.78, 0.78) : yaw;
      const lookPitch = fresh ? clamp(0.18 - rl.curPitch * 0.8, -0.34, 0.62) : pitch;
      const tilt = Math.sin(t * 0.00023 + 1.7) * 0.045 + sway * 0.4;
      rotateBoneAxis(actor.bones.neck, V3(0, 1, 0), (lookYaw + (fresh ? 0 : idleYaw)) * 0.38);
      rotateBoneAxis(actor.bones.head, V3(0, 1, 0), (lookYaw + (fresh ? 0 : idleYaw)) * 0.62);
      rotateBoneAxis(actor.bones.neck, actor.right, lookPitch * 0.35 - lean * 0.25);
      rotateBoneAxis(actor.bones.head, actor.right, lookPitch * 0.65 - lean * 0.35 + nod);
      rotateBoneAxis(actor.bones.head, actor.forward, tilt);
    }
    /* Gesto do emote: levanta a pata direita na direção do outro lado da
       mesa, posa os dedos (fechados para joia/negativo, esticados e
       balançando para o dedo do meio) e volta sozinho em ~1,8 s. Se um lance
       estiver animando com essa pata, quem manda é o lance — o emoji
       flutuante continua contando a história. */
    const emote = emotes[actor.seat];
    if (emote && !animating) {
      // idade de quadros pintados, a mesma do emoji: travada nenhuma separa os dois
      const f = emote.age / emote.dur;
      if (f < 1) {
        const env = smooth(clamp(f / 0.22, 0, 1)) * smooth(clamp((1 - f) / 0.25, 0, 1));
        const raised = raisedPawPoint(actor.seat);
        actor.paws.R.pos.lerpVectors(actor.rest.R, raised, env);
        const pitch = emote.kind === 'thumbDown' ? 1.25 : -1.15;
        actor.paws.R.pitch = lerp(0.10, pitch, env);
        actor.paws.R.curl = 0;
        actor.paws.R.gesture = emote.kind;
        actor.paws.R.gestureEnv = env;
        if (emote.kind === 'middle') actor.paws.R.pos.y += Math.sin(f * Math.PI * 5) * 0.012 * env;
      }
    }
    if (!emote) { actor.paws.R.gesture = null; actor.paws.R.gestureEnv = 0; }
    /* Braços acompanham o olhar em primeira pessoa: olhando para baixo,
       as patas avançam e sobem um pouco junto com a câmera, em vez de o
       antebraço terminar cortado no meio do quadro. Só a pata em repouso
       segue; lance e emote têm alvo próprio. */
    if (actor.seat === 'player' && cameraMode === 'first' && !spectator && actor.baseRest) {
      const off = V3(look.yaw * 0.05, -look.pitch * 0.04, 0)
        .addScaledVector(actor.forward, -look.pitch * 0.10 - Math.abs(look.yaw) * 0.02);
      for (const s of ['L', 'R']) {
        const next = actor.baseRest[s].clone().add(off);
        if (actor.paws[s].pos.distanceTo(actor.rest[s]) < 0.012) actor.paws[s].pos.copy(next);
        actor.rest[s].copy(next);
      }
    }
    actor.root.updateMatrixWorld(true);
    solveArm(actor, 'L');
    solveArm(actor, 'R');
  }
  function react(actor, kind, t) {
    if (!actor) return;
    actor.reaction = {
      start: t,
      dur: kind === 'capture' ? 1150 : kind === 'check' ? 1400 : 900,
      lean: kind === 'capture' ? 0.16 : kind === 'check' ? -0.10 : 0.07,
      nod: kind === 'check' ? 0.05 : 0.09,
      nods: kind === 'capture' ? 3 : 2,
      sway: kind === 'check' ? 0.10 : 0,
    };
  }

  /* Um modelo por vez, o do jogador primeiro, e as chamadas em fila.
   *
   * Em paralelo, os dois downloads dividem a mesma banda (15 MB são 15 MB
   * de qualquer jeito) e os dois parses dividem a thread principal com o
   * loop de renderização — foi assim que o Scubby de 9,5 MB não concluiu em
   * dois minutos ao vivo, enquanto a Foxy, menor, sentou normalmente.
   * Sequencial com o jogador primeiro faz as patas aparecerem o quanto antes,
   * que é o que o jogador está esperando, e o oponente vem logo depois com
   * a porcentagem na tela, em vez de uma cadeira vazia sem explicação. O
   * custo é pequeno e honesto: numa conexão rápida o download do oponente
   * não se sobrepõe ao parse do jogador, o que atrasa a mesa completa por
   * mais ou menos o tempo desse download — e o pré-carregamento do lobby
   * costuma já ter os dois buffers antes de a partida começar.
   *
   * A fila existe porque trocar personagem na prévia ou receber snapshots
   * durante a carga gerava chamadas sobrepostas; agora cada uma vê o estado
   * que a anterior deixou, e nenhuma fica órfã segurando a pílula. */
  let charactersChain = Promise.resolve();
  const seatRequests = { player: 0, opponent: 0 };
  function setCharacters(next = {}) {
    /* Pedido novo aposenta o que ainda espera na fila para o mesmo assento.
       Trocar de sala no meio da carga não pode sentar primeiro o personagem
       da sala antiga — além de errado na tela, isso fazia quem espera os
       atores achar que a mesa nova já estava pronta e clicar no meio do
       parse seguinte. O parse já em andamento não se cancela; o resto sim. */
    const gens = {};
    for (const seat of ['player', 'opponent']) {
      if (next[seat] !== undefined) gens[seat] = ++seatRequests[seat];
    }
    charactersChain = charactersChain
      .then(() => doSetCharacters(next, gens))
      .catch((e) => {
        console.warn('[lord-chess 3D] setCharacters falhou', e);
        return { opponent: !!actors.opponent, player: !!actors.player };
      });
    return charactersChain;
  }
  async function doSetCharacters({ player, opponent } = {}, gens = {}) {
    for (const [seat, key] of [['player', player], ['opponent', opponent]]) {
      // mesmo personagem já sentado (ou cadeira já vazia): nada a fazer.
      // Mesmo personagem com a cadeira vazia é uma nova tentativa depois de
      // uma falha de rede, e ela precisa acontecer de verdade.
      if (key === undefined || gens[seat] !== seatRequests[seat]) continue;
      if (actorKeys[seat] === key && (!key || actors[seat])) continue;
      actorKeys[seat] = key;
      if (actors[seat]) { scene.remove(actors[seat].root); Object.values(actors[seat].sleeves || {}).forEach((m) => scene.remove(m)); actors[seat] = null; }
      if (!key) continue;
      const job = {
        label: seat === 'opponent' ? 'Chamando seu adversário' : 'Preparando suas patas',
        state: null, startedAt: now(), key,
      };
      loadingJobs.set(seat, job);
      paintLoading();
      onStatus({ type: 'loading', seat, character: key });
      let lastPainted = '';
      const report = (state) => {
        const job = loadingJobs.get(seat);
        if (!job) return;
        job.state = state;
        paintLoading();
        // o jogo também mostra o progresso na barra; inteiro basta, pedaço
        // de rede não precisa virar evento de DOM
        const mark = [state.phase, state.attempt, state.pct].join('/');
        if (mark !== lastPainted) {
          lastPainted = mark;
          onStatus({ type: 'progress', seat, character: key, ...state });
        }
      };
      try {
        const model = await loadModel(key, report);
        if (actorKeys[seat] !== key) continue;
        actors[seat] = buildActor(model, seat, key);
        if (seat === 'player') actors[seat].root.visible = spectator || cameraMode === 'first';
        onStatus({ type: 'ready', seat, character: key });
      } catch (error) {
        // fallback gracioso: a cadeira fica vazia e a partida continua jogável,
        // com emote e lance animado mesmo assim
        onStatus({ type: 'error', seat, character: key, error });
        console.warn(`[lord-chess 3D] não consegui carregar ${key}.glb`, error);
        /* Aparelho muito lento pode só estar atrasado, não quebrado — três
           cenas do SwiftShader disputando 1,5 CPU estouraram os 60 s no
           teste do espectador. A pílula some no prazo e o aviso aparece,
           mas se o parse terminar depois, o personagem senta sozinho e o
           aviso limpa, sem o jogador precisar apertar nada. */
        error.pendingParse?.then(() => {
          if (actorKeys[seat] === key && !actors[seat]) setCharacters({ [seat]: key });
        }, () => {});
      } finally {
        if (loadingJobs.get(seat) === job) loadingJobs.delete(seat);
        paintLoading();
      }
    }
    return { opponent: !!actors.opponent, player: !!actors.player };
  }

  /* --------------------------------------------------------------- câmera
   * Primeira pessoa de verdade: o olho fica onde a cabeça do jogador estaria,
   * então ele nunca vê o próprio corpo — só as patas na mesa, nos cantos.
   * A distância não é um número chutado por aparelho: a cena procura a menor
   * distância em que tabuleiro, cabeça do oponente e patas do jogador cabem no
   * quadro, então celular em retrato e monitor largo enquadram do mesmo jeito. */
  const camParams = {
    first: { target: V3(0, 1.03, -0.16), elevation: 0.40, fov: 64, headY: 1.64, nearY: -0.92 },
    elevated: { target: V3(0, 0.84, -0.12), elevation: 0.86, fov: 50, headY: 1.68, nearY: -0.94 },
  };
  let cameraMode = options.camera === 'elevated' ? 'elevated' : 'first';
  const camGoal = { pos: V3(0, 1.3, 1.0), target: V3(0, 0.9, -0.1) };
  const camNow = { pos: V3(0, 1.3, 1.0), target: V3(0, 0.9, -0.1) };
  let viewW = 1, viewH = 1;

  function fitCamera() {
    const p = spectator ? camParams.elevated : camParams[cameraMode];
    const aspect = viewW / Math.max(viewH, 1);
    camera.aspect = aspect;
    camera.fov = p.fov + clamp((1.15 - aspect), 0, 0.75) * 17;
    camera.updateProjectionMatrix();
    const dir = V3(0, Math.sin(p.elevation), Math.cos(p.elevation));
    const half = BOARD / 2 + BORDER;
    const corners = [];
    for (const x of [-half, half]) for (const z of [-half, half]) corners.push(V3(x, PIECE_Y, z));
    // topo das peças da fileira de cá também precisa caber
    for (const x of [-0.34, 0.34]) corners.push(V3(x, PIECE_Y + 0.16, 0.30));
    const head = V3(0, p.headY, -0.96);
    const shoulders = [V3(-0.34, 1.06, -0.96), V3(0.34, 1.06, -0.96)];
    // patas em repouso: sem incluí-las, em retrato estreito a palma projeta
    // em NDC ±0,97/-0,95 e vira só uma mancha cortada no canto da mesa.
    const playerPaws = cameraMode === 'first' && !spectator
      ? [V3(-SEATS.player.pawX, TABLE_Y + 0.072, SEATS.player.z - SEATS.player.pawZ),
         V3(SEATS.player.pawX, TABLE_Y + 0.072, SEATS.player.z - SEATS.player.pawZ)]
      : [];
    const fits = (D) => {
      camera.position.copy(p.target).addScaledVector(dir, D);
      camera.lookAt(p.target);
      camera.updateMatrixWorld(true);
      for (const c of corners) {
        const n = c.clone().project(camera);
        if (Math.abs(n.x) > 0.985) return false;
        if (c.z > 0 && n.y < p.nearY) return false;
      }
      const hn = head.clone().project(camera);
      if (hn.y > 0.985) return false;
      for (const s of shoulders) if (Math.abs(s.clone().project(camera).x) > 1.02) return false;
      for (const paw of playerPaws) {
        const n = paw.clone().project(camera);
        if (Math.abs(n.x) > 0.88 || n.y < -0.90) return false;
      }
      return true;
    };
    let lo = 0.55, hi = 3.2;
    if (!fits(hi)) { lo = hi; }
    else for (let i = 0; i < 34; i++) { const mid = (lo + hi) / 2; fits(mid) ? hi = mid : lo = mid; }
    camGoal.pos.copy(p.target).addScaledVector(dir, hi);
    camGoal.target.copy(p.target);
    playerChair.visible = spectator || cameraMode === 'elevated';
    pendant.visible = cameraMode === 'first' && !spectator;   // de cima ela taparia o oponente
    if (actors.player) actors.player.root.visible = spectator || cameraMode === 'first';
    return hi;
  }
  function snapCamera() {
    camNow.pos.copy(camGoal.pos); camNow.target.copy(camGoal.target);
    camera.position.copy(camNow.pos); camera.lookAt(camNow.target);
  }

  /* ------------------------------------------------------------- interação */
  const raycaster = new T.Raycaster();
  // Corpo do oponente bloqueia o clique: tocar nele não acerta casa nenhuma,
  // em vez de vazar para a fileira de trás.
  const occluder = new T.Mesh(box(0.78, 1.05, 0.40), new T.MeshBasicMaterial({ visible: false }));
  occluder.position.set(0, 1.12, -1.0);
  occluder.userData.occluder = true;
  scene.add(occluder);
  let animating = 0;
  function pick(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    scene.updateMatrixWorld();   // virar o tabuleiro e tocar no mesmo quadro tem que valer
    raycaster.setFromCamera(new T.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1,
    ), camera);
    const boardHit = raycaster.intersectObjects([...squareMeshes.values()], false)[0];
    const pieceHits = raycaster.intersectObjects(
      [...onBoard.values()].filter((q) => q.visible).map((q) => q.userData.hit), false);
    if (actors.opponent) {
      const occ = raycaster.intersectObject(occluder, false)[0];
      if (occ && (!boardHit || occ.distance < boardHit.distance)
        && (!pieceHits[0] || occ.distance < pieceHits[0].distance)) return null;
    }
    const boardSq = boardHit?.object.userData.square || null;
    const pieceSq = pieceHits[0]?.object.userData.pieceGroup.userData.square || null;
    if (!boardSq) return pieceSq;
    if (!pieceSq || pieceSq === boardSq) return boardSq;
    /* Em primeira pessoa uma peça alta sempre tapa um pedaço das casas de
     * trás. Quando há destinos marcados, o toque é para o destino: sem isto,
     * tocar no ponto verde de e4 selecionava o peão de e2 de novo. */
    const wanted = new Set(highlights.targets.map((t) => t.square));
    if (wanted.size) {
      if (wanted.has(boardSq)) return boardSq;
      if (wanted.has(pieceSq)) return pieceSq;
    }
    return pieceSq;
  }
  /* Olhar em volta arrastando (bem Liar's Bar): toque curto continua sendo
     toque em peça/destino; passou de ~10 px vira arrasto e gira a cabeça.
     Limites para não perder o tabuleiro, e recentraliza sozinho depois de
     ~2,5 s sem arrastar. O olhar sai pelo onLook (com throttle) para o jogo
     sincronizar pela sala e o oponente ver a cabeça virar. */
  const look = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0,
    dragging: false, lastDragAt: 0, lastSentAt: 0, sentYaw: 0, sentPitch: 0 };
  let downAt = null, dragMoved = 0;
  const onPointerDown = (e) => {
    downAt = [e.clientX, e.clientY]; dragMoved = 0; look.lastXY = [e.clientX, e.clientY];
    renderer.domElement.setPointerCapture?.(e.pointerId);
  };
  const onPointerUp = (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
    downAt = null;
    if (look.dragging) { look.dragging = false; look.lastDragAt = now(); return; }
    if (moved > 10 || animating) return;
    const sq = pick(e.clientX, e.clientY);
    if (sq) onSquare(sq);
  };
  const onPointerCancel = () => { downAt = null; look.dragging = false; look.lastDragAt = now(); };
  const onPointerMove = (e) => {
    if (downAt && cameraMode === 'first' && !spectator) {
      const dx = e.clientX - downAt[0], dy = e.clientY - downAt[1];
      if (!look.dragging && Math.hypot(dx, dy) > 10) look.dragging = true;
      if (look.dragging) {
        look.targetYaw = clamp(look.targetYaw + (e.movementX || 0) * 0.0038, -0.85, 0.85);
        look.targetPitch = clamp(look.targetPitch - (e.movementY || 0) * 0.0032, -0.30, 0.52);
        // sem movementX (alguns toques), usa o deslocamento desde o último ponto
        if (!e.movementX && !e.movementY && look.lastXY) {
          look.targetYaw = clamp(look.targetYaw + (e.clientX - look.lastXY[0]) * 0.0038, -0.85, 0.85);
          look.targetPitch = clamp(look.targetPitch - (e.clientY - look.lastXY[1]) * 0.0032, -0.30, 0.52);
        }
        look.lastXY = [e.clientX, e.clientY];
        look.lastDragAt = now();
        return;
      }
    }
    if (e.pointerType !== 'mouse' || animating) return;
    const sq = pick(e.clientX, e.clientY);
    if (sq !== hoverSquare) {
      hoverSquare = sq;
      renderer.domElement.style.cursor = sq ? 'pointer' : '';
      paintHighlights(now());
    }
  };
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointercancel', onPointerCancel);
  renderer.domElement.addEventListener('dblclick', () => { look.targetYaw = 0; look.targetPitch = 0; look.lastDragAt = 0; });
  renderer.domElement.style.touchAction = 'none';

  /* ------------------------------------------------------------- animação */
  let timeOffset = 0, frozenAt = null;
  const now = () => (frozenAt !== null ? frozenAt : performance.now() + timeOffset);
  const tweens = new Set();
  /* Época da animação: finishAnimation() incrementa e tudo que pertencia à
     época antiga — tween em andamento, lance na fila, fase seguinte de um
     lance cortado — vira não-evento em vez de mexer numa peça que o
     setPosition seguinte já colocou no lugar certo. */
  let animEpoch = 0;
  function tween(duration, update, ease = easeInOut, epoch = animEpoch) {
    if (epoch !== animEpoch) return Promise.resolve();
    return new Promise((resolve) => {
      const tw = { start: now(), duration: Math.max(duration, 1), update, ease, resolve, epoch };
      tweens.add(tw);
      update(0);
    });
  }
  function finishAnimation() {
    animEpoch++;
    for (const tw of tweens) tw.resolve();
    tweens.clear();
    animating = 0;
    for (const actor of [actors.opponent, actors.player]) {
      if (!actor) continue;
      actor.shift = 0; actor.lean = 0; actor.reaction = null;
      for (const s of ['L', 'R']) {
        if (actor.paws[s] && actor.rest[s]) {
          actor.paws[s].pos.copy(actor.rest[s]);
          actor.paws[s].curl = 0; actor.paws[s].pitch = 0.10; actor.paws[s].gesture = null; actor.paws[s].gestureEnv = 0;
        }
      }
    }
    // nenhuma peça fica encolhida no meio de uma captura cortada
    for (const piece of onBoard.values()) { piece.scale.setScalar(1); piece.rotation.z = 0; }
  }
  function runTweens(t) {
    for (const tw of [...tweens]) {
      const f = clamp((t - tw.start) / tw.duration, 0, 1);
      tw.update(tw.ease(f), f);
      if (f >= 1) { tweens.delete(tw); tw.resolve(); }
    }
  }
  const arc = (a, b, f, h) => a.clone().lerp(b, f).add(V3(0, Math.sin(Math.PI * f) * h, 0));

  // Onde o pulso precisa estar para os dedos ficarem por cima da peça
  function graspPoint(actor, piecePos, type) {
    return piecePos.clone()
      .addScaledVector(actor.forward, -0.10)
      .add(V3(0, PIECE_H[type] * 0.95 + 0.028, 0));
  }
  function reachFor(actor, side, point) {
    const { l1, l2, shoulderRest } = actor.armLen[side];
    const need = shoulderRest.distanceTo(point) - (l1 + l2) * 0.93;
    const shift = clamp(need * 0.62, 0, 0.34);
    return { shift, lean: clamp(shift * 1.15 + (need > -0.05 ? 0.04 : 0), 0, 0.40) };
  }
  async function carryWithPaw(actor, side, piece, fromPos, toPos, total, { onLift, epoch = animEpoch } = {}) {
    const paw = actor.paws[side];
    const restPos = actor.rest[side].clone();
    const type = piece.userData.type;
    const gFrom = graspPoint(actor, fromPos, type);
    const gTo = graspPoint(actor, toPos, type);
    const rFrom = reachFor(actor, side, gFrom);
    const rTo = reachFor(actor, side, gTo);
    const shift0 = actor.shift, lean0 = actor.lean;
    const startPaw = paw.pos.clone();
    // 1) estica o braço até a peça, inclinando o corpo junto
    await tween(total * 0.30, (f) => {
      paw.pos.copy(arc(startPaw, gFrom.clone().add(V3(0, 0.075, 0)), f, 0.05));
      paw.pitch = lerp(0.10, 0.62, f);
      actor.shift = lerp(shift0, rFrom.shift, f);
      actor.lean = lerp(lean0, rFrom.lean, f);
    }, easeInOut, epoch);
    if (epoch !== animEpoch) return;
    // 2) desce e pega
    await tween(total * 0.09, (f) => {
      paw.pos.copy(gFrom.clone().add(V3(0, 0.075 * (1 - f), 0)));
      paw.curl = f;
    }, easeOut, epoch);
    if (epoch !== animEpoch) return;
    if (onLift) onLift();
    // 3) arco bem visível, com a pata grudada na peça o caminho inteiro
    const lift = 0.085 + fromPos.distanceTo(toPos) * 0.16;
    await tween(total * 0.36, (f) => {
      piece.position.copy(arc(fromPos, toPos.clone().add(V3(0, 0.018, 0)), f, lift));
      piece.rotation.z = Math.sin(Math.PI * f) * 0.06 * (toPos.x >= fromPos.x ? -1 : 1);
      paw.pos.copy(graspPoint(actor, piece.position, type));
      actor.shift = lerp(rFrom.shift, rTo.shift, f);
      actor.lean = lerp(rFrom.lean, rTo.lean, f);
      if (actors.opponent) actors.opponent.focusGoal.copy(piece.position).add(V3(0, 0.06, 0));
    }, easeInOut, epoch);
    if (epoch !== animEpoch) return;
    // 4) pousa com um toque de peso
    await tween(total * 0.08, (f, raw) => {
      piece.position.copy(toPos.clone().add(V3(0, 0.018 * (1 - f), 0)));
      piece.rotation.z = Math.sin(raw * Math.PI * 2) * 0.025 * (1 - raw);
      paw.pos.copy(graspPoint(actor, piece.position, type));
      paw.curl = 1 - f;
    }, easeOut, epoch);
    if (epoch !== animEpoch) return;
    piece.position.copy(toPos); piece.rotation.z = 0;
    // 5) solta, recolhe a pata e volta a sentar direito
    const release = paw.pos.clone();
    await tween(total * 0.17, (f) => {
      paw.pos.copy(arc(release, restPos, f, 0.09));
      paw.pitch = lerp(0.62, 0.10, f);
      actor.shift = lerp(rTo.shift, 0, f);
      actor.lean = lerp(rTo.lean, 0, f);
    }, easeInOut, epoch);
    if (epoch !== animEpoch) return;
    paw.pos.copy(restPos); paw.curl = 0; actor.shift = 0; actor.lean = 0;
  }
  /* Lance sem mão (modelo que não carregou, ou câmera elevada): arco alto,
     longo e com a peça inclinando no caminho. Os 760 ms de antes cabiam em
     dois ou três quadros de um navegador lento, e a peça simplesmente
     aparecia no destino — teleporte, não lance. */
  async function slidePiece(piece, fromPos, toPos, total, epoch = animEpoch) {
    const lift = 0.13 + fromPos.distanceTo(toPos) * 0.22;
    await tween(total, (f, raw) => {
      piece.position.copy(arc(fromPos, toPos, f, lift));
      piece.rotation.z = Math.sin(Math.PI * raw) * 0.10 * (toPos.x >= fromPos.x ? -1 : 1);
      if (actors.opponent) actors.opponent.focusGoal.copy(piece.position).add(V3(0, 0.06, 0));
    }, easeInOut, epoch);
    if (epoch !== animEpoch) return;
    piece.position.copy(toPos);
    piece.rotation.z = 0;
  }
  function dismissCaptured(piece, towardSeat, epoch = animEpoch) {
    if (!piece) return;
    const from = piece.position.clone();
    const side = from.x >= 0 ? 1 : -1;
    const to = V3(side * 0.56, TABLE_Y + 0.002, towardSeat === 'opponent' ? -0.52 : 0.52);
    tween(620, (f) => {
      piece.position.copy(arc(from, to, f, 0.07));
      piece.rotation.y += 0.05;
      piece.scale.setScalar(1 - smooth(clamp((f - 0.55) / 0.45, 0, 1)) * 0.999);
    }, easeInOut, epoch).then(() => { piece.scale.setScalar(1); releasePiece(piece); });
  }

  let animChain = Promise.resolve();
  function animateMove(move, opts = {}) {
    const epoch = animEpoch;
    animChain = animChain.then(() => (epoch === animEpoch ? doAnimateMove(move, opts, epoch) : undefined)).catch((e) => {
      console.warn('[lord-chess 3D] animação do lance falhou', e);
    });
    return animChain;
  }
  async function doAnimateMove(move, opts, epoch = animEpoch) {
    const { from, to } = move;
    const piece = onBoard.get(from);
    if (!piece || !from || !to) {
      if (opts.fenAfter) setPosition(opts.fenAfter);
      return;
    }
    animating++;
    try {
      const color = move.color || piece.userData.color;
      const flags = move.flags || '';
      const type = piece.userData.type;
      const isCastle = flags.includes('k') || flags.includes('q')
        || (type === 'k' && Math.abs(FILES.indexOf(to[0]) - FILES.indexOf(from[0])) === 2);
      const enPassant = flags.includes('e')
        || (type === 'p' && from[0] !== to[0] && !onBoard.has(to));
      const capturedSq = enPassant ? to[0] + from[1] : to;
      const captured = onBoard.get(capturedSq) === piece ? null : onBoard.get(capturedSq);
      const promotion = move.promotion && type === 'p' ? move.promotion : null;
      const mine = color === orientation;
      let seat = opts.actor && opts.actor !== 'auto' ? opts.actor : (mine ? 'player' : 'opponent');
      if (seat === 'player' && cameraMode !== 'first') seat = 'none';
      const actor = seat === 'none' ? null : actors[seat];
      const total = opts.duration || (actor ? 1560 : 1100);

      // estado lógico primeiro; o visual persegue
      onBoard.delete(from);
      if (captured) onBoard.delete(capturedSq);
      onBoard.set(to, piece);
      piece.userData.square = to;
      delete position[from];
      if (captured) delete position[capturedSq];
      position[to] = piece.userData.code;

      const fromPos = piece.position.clone();
      const toPos = squarePoint(to);
      if (actors.opponent) actors.opponent.focusGoal.copy(fromPos).add(V3(0, 0.07, 0));
      const sideFor = (p) => {
        if (!actor) return 'R';
        const l = actor.root.worldToLocal(p.clone());
        return l.x >= 0 ? 'L' : 'R';
      };
      let capturedGone = false;
      const dropCaptured = () => {
        if (captured && !capturedGone) { capturedGone = true; dismissCaptured(captured, seat, epoch); }
      };
      if (actor) {
        await carryWithPaw(actor, sideFor(fromPos), piece, fromPos, toPos, total, {
          onLift: () => setTimeout(() => { if (epoch === animEpoch) dropCaptured(); }, total * 0.16),
          epoch,
        });
      } else {
        setTimeout(() => { if (epoch === animEpoch) dropCaptured(); }, total * 0.3);
        await slidePiece(piece, fromPos, toPos, total, epoch);
      }
      if (epoch !== animEpoch) return;
      dropCaptured();
      piece.rotation.y = pieceFacing(piece);

      if (isCastle) {
        const rank = from[1];
        const kingSide = FILES.indexOf(to[0]) > FILES.indexOf(from[0]);
        const rookFrom = (kingSide ? 'h' : 'a') + rank;
        const rookTo = (kingSide ? 'f' : 'd') + rank;
        const rook = onBoard.get(rookFrom);
        if (rook) {
          onBoard.delete(rookFrom); onBoard.set(rookTo, rook);
          rook.userData.square = rookTo;
          delete position[rookFrom]; position[rookTo] = rook.userData.code;
          const a = rook.position.clone(), b = squarePoint(rookTo);
          if (actor) await carryWithPaw(actor, sideFor(a), rook, a, b, total * 0.78, { epoch });
          else await slidePiece(rook, a, b, total * 0.8, epoch);
          if (epoch !== animEpoch) return;
        }
      }
      if (promotion) {
        const code = color + promotion;
        releasePiece(piece);
        const promoted = takePiece(code);
        onBoard.set(to, promoted);
        position[to] = code;
        placePiece(promoted, to);
        const facing = promoted.rotation.y;
        await tween(420, (f, raw) => {
          const pop = 1 + Math.sin(Math.PI * clamp(raw, 0, 1)) * 0.16;
          promoted.scale.setScalar(lerp(0.55, 1, f) * pop);
          promoted.rotation.y = facing + (1 - f) * Math.PI * 1.5;
          promoted.position.y = PIECE_Y + Math.sin(Math.PI * raw) * 0.05;
        }, easeOut, epoch);
        if (epoch !== animEpoch) return;
        promoted.scale.setScalar(1); promoted.rotation.y = facing; promoted.position.y = PIECE_Y;
      }
      if (epoch !== animEpoch) return;
      if (opts.fenAfter) setPosition(opts.fenAfter);
      // reação: quem não jogou sente o lance
      const check = opts.check || /[+#]/.test(move.san || '');
      if (actors.opponent) {
        if (!mine) {
          actors.opponent.focusGoal.copy(camera.position);   // encara você
          actors.opponent.glanceUntil = now() + 1500;
          react(actors.opponent, captured ? 'capture' : 'move', now());
        } else {
          actors.opponent.focusGoal.copy(toPos).add(V3(0, 0.07, 0));
          react(actors.opponent, check ? 'check' : captured ? 'capture' : 'move', now());
        }
      }
    } finally {
      if (epoch === animEpoch) animating = Math.max(0, animating - 1);
    }
  }

  /* ----------------------------------------------------------------- loop */
  let paused = false, disposed = false, lastT = now();
  let quality = { pixelRatio: 1.5, shadows: true, dust: true };
  let nextRenderAt = -1e9, forceRender = false;
  function frame() {
    if (disposed || paused) return;
    const t = now();
    /* Enquanto um modelo carrega, a cena desenha a ~5 fps. O parse do .glb e
       o decode das texturas (PNGs de 2048/4096) moram na mesma thread do
       render, e desenhar o bar inteiro sem parar só rouba tempo de quem está
       tentando terminar: medido aqui, os dois modelos levavam ~23 s com o
       render pausado e ~31 s em Média desenhando direto. Lance e emote
       passam na frente do limite — são curtos, e são o jogo acontecendo.
       O prazo conta também a partir do fim do quadro: num aparelho em que
       desenhar a cena leva mais que o intervalo, limitar só pelo início não
       limitaria nada, porque o quadro seguinte já nasceria atrasado. */
    if (!forceRender && loadingJobs.size && !animating
      && !emotes.player && !emotes.opponent && t < nextRenderAt) return;
    forceRender = false;
    const dt = clamp((t - lastT) / 1000, 0.001, 0.1);
    lastT = t;
    runTweens(t);
    // câmera desliza entre os modos em vez de pular
    const k = 1 - Math.pow(0.0015, dt);
    camNow.pos.lerp(camGoal.pos, k);
    camNow.target.lerp(camGoal.target, k);
    camera.position.copy(camNow.pos);
    if (cameraMode === 'first') {
      // respiração de quem está sentado: milímetros, só para não parecer tripé
      camera.position.y += Math.sin(t * 0.00135 + 2.1) * 0.0035;
      camera.position.x += Math.sin(t * 0.00037) * 0.004;
    }
    camera.lookAt(camNow.target);
    if (cameraMode === 'first' && !spectator) {
      if (!look.dragging && t - look.lastDragAt > 2500) {
        look.targetYaw *= Math.pow(0.25, dt);
        look.targetPitch *= Math.pow(0.25, dt);
        if (Math.abs(look.targetYaw) < 0.001) look.targetYaw = 0;
        if (Math.abs(look.targetPitch) < 0.001) look.targetPitch = 0;
      }
      const lk = 1 - Math.pow(0.0005, dt);
      look.yaw += (look.targetYaw - look.yaw) * lk;
      look.pitch += (look.targetPitch - look.pitch) * lk;
      camera.rotateY(-look.yaw);
      camera.rotateX(look.pitch);
      // olhando para baixo a câmera recua e sobe um pouco: o antebraço
      // inteiro cabe no quadro e o recorte do braço sai pela borda,
      // em vez de terminar cortado no meio da tela
      /* Olhando para baixo a câmera avança e desce um pouco, para os
         antebraços saírem pelas bordas inferiores do quadro em vez de
         terminarem em cotoco cortado no meio do primeiro plano (recuar,
         como antes, só expunha o corte dos braços recortados). */
      if (look.pitch < 0) { camera.translateZ(look.pitch * 0.58); camera.position.y += look.pitch * 0.06; }
      if (t - look.lastSentAt > 120
        && (Math.abs(look.yaw - look.sentYaw) > 0.012 || Math.abs(look.pitch - look.sentPitch) > 0.012)) {
        look.lastSentAt = t; look.sentYaw = look.yaw; look.sentPitch = look.pitch;
        onLook({ yaw: look.yaw, pitch: look.pitch });
      }
    }
    fill.position.copy(camera.position).add(V3(0.25, 0.22, 0.1));

    const opp = actors.opponent;
    if (opp && !animating && t > opp.glanceUntil) {
      // ocioso: estuda o tabuleiro, levanta os olhos para você, volta
      const cycle = t % 11000;
      if (cycle < 1700) opp.focusGoal.copy(camera.position);
      else if (highlights.lastMove) opp.focusGoal.copy(squarePoint(highlights.lastMove.to, PIECE_Y + 0.07));
      else opp.focusGoal.set(Math.sin(t * 0.00016) * 0.18, PIECE_Y + 0.05, Math.cos(t * 0.00013) * 0.12);
    }
    updateEmotes(t);
    updateActor(actors.opponent, t, dt);
    updateActor(actors.player, t, dt);

    if (highlights.check) {
      boardGroup.userData.hlMats.check.opacity = 0.52 + Math.sin(t * 0.006) * 0.22;
    }
    // neon com o tremor discreto de tubo velho
    const flicker = (Math.sin(t * 0.021) > 0.992 ? 0.55 : 1) + Math.sin(t * 0.004) * 0.05;
    neonLight.intensity = 7 * flicker;
    key.intensity = 26 + Math.sin(t * 0.0021) * 0.5;
    if (dust.visible) {
      const pos = dust.geometry.attributes.position;
      for (let i = 0; i < dustBase.length; i++) {
        const d = dustBase[i];
        pos.setXYZ(i,
          d.x + Math.sin(t * 0.00022 * d.s + d.p) * 0.035,
          d.y + Math.sin(t * 0.00015 * d.s + d.p * 2) * 0.045,
          d.z + Math.cos(t * 0.00019 * d.s + d.p) * 0.035);
      }
      pos.needsUpdate = true;
    }
    renderer.render(scene, camera);
    /* 1,2 s de respiro depois de cada quadro enquanto carrega: em GPU de
       software um quadro do bar leva segundos, e 150 ms de intervalo deixava
       o render comendo quase toda a thread do parse (patas em 53 s medidos
       em CPU 4x). A pilula e DOM e continua andando; lance/emote furam a fila. */
    if (loadingJobs.size) nextRenderAt = now() + 10000;
  }
  renderer.setAnimationLoop(frame);

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    viewW = w; viewH = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
    renderer.setSize(w, h, false);
    fitCamera();
  }
  const resizeObserver = new ResizeObserver(() => { resize(); });
  resizeObserver.observe(container);

  function setQuality(q) {
    if (typeof q === 'number') {
      quality = { pixelRatio: q, shadows: q > 1, dust: q > 1 };
      if (q >= 2) key.shadow.mapSize.set(2048, 2048);
      else key.shadow.mapSize.set(1024, 1024);
    } else {
      quality = {
        leve: { pixelRatio: 1, shadows: false, dust: false },
        media: { pixelRatio: 1.5, shadows: true, dust: true },
        alta: { pixelRatio: 2, shadows: true, dust: true },
      }[q] || quality;
      key.shadow.mapSize.set(q === 'alta' ? 2048 : 1024, q === 'alta' ? 2048 : 1024);
    }
    if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    renderer.shadowMap.enabled = quality.shadows;
    key.castShadow = quality.shadows;
    dust.visible = quality.dust;
    scene.traverse((o) => {
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material])
        .forEach((m) => { m.needsUpdate = true; });
    });
    resize();
  }

  /* ------------------------------------------------------------------ API */
  const api = {
    setPosition(input) { setPosition(input); },
    getPosition() { return { ...position }; },
    setOrientation(color) {
      orientation = color === 'b' ? 'b' : 'w';
      layoutBoard();
      for (const [sq, p] of onBoard) placePiece(p, sq);
      paintHighlights(now());
    },
    getOrientation() { return orientation; },
    setCharacters,
    setHighlights(next = {}) {
      highlights = {
        selected: next.selected || null,
        targets: (next.targets || []).map((t) => (typeof t === 'string'
          ? { square: t, capture: !!position[t] }
          : { square: t.square || t.to, capture: !!(t.capture ?? t.captured) })),
        lastMove: next.lastMove || null,
        check: next.check || null,
      };
      paintHighlights(now());
    },
    clearHighlights() {
      highlights = { selected: null, targets: [], lastMove: null, check: null };
      hoverSquare = null;
      paintHighlights(now());
    },
    animateMove,
    finishAnimation,
    playEmote,
    setCamera(mode, { instant = false } = {}) {
      cameraMode = mode === 'elevated' ? 'elevated' : 'first';
      fitCamera();
      if (instant) snapCamera();
    },
    getCamera() { return cameraMode; },
    setLook(seat, yaw, pitch) {
      const rl = remoteLook[seat];
      if (!rl || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
      rl.yaw = clamp(yaw, -0.9, 0.9);
      rl.pitch = clamp(pitch, -0.5, 0.6);
      rl.at = now();
    },
    getLook() { return { yaw: look.yaw, pitch: look.pitch }; },
    recenterLook() { look.targetYaw = 0; look.targetPitch = 0; look.lastDragAt = 0; },
    setQuality,
    setPaused(value) {
      paused = !!value;
      lastT = now();
      renderer.setAnimationLoop(paused ? null : frame);
    },
    resize,
    dispose() {
      disposed = true; disposedFlag = true; clearInterval(loadingWatchdog);
      finishAnimation();
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          Object.values(m).forEach((v) => { if (v && v.isTexture) v.dispose(); });
          m.dispose?.();
        });
      });
      renderer.dispose();
      // devolve o contexto WebGL de verdade: abrir e fechar a prévia várias
      // vezes não pode esgotar o limite de contextos do navegador
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
      vignette.remove();
      loadingEl.remove();
      playerEmoteEl.remove();
    },
    // ganchos de teste e de integração; o jogo não precisa deles
    _debug: {
      scene, camera, renderer, actors, camParams, squarePoint, pick, onBoard,
      project(sq, y = PIECE_Y + 0.02) {
        const n = squarePoint(sq, y).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + (n.x + 1) / 2 * r.width, y: r.top + (1 - n.y) / 2 * r.height, ndc: [n.x, n.y, n.z] };
      },
      projectPoint(p) {
        const n = V3(p[0], p[1], p[2]).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + (n.x + 1) / 2 * r.width, y: r.top + (1 - n.y) / 2 * r.height, ndc: [n.x, n.y, n.z] };
      },
      refit(instant = true) { const d = fitCamera(); if (instant) snapCamera(); return d; },
      freeze(t) { frozenAt = t; },
      unfreeze() { frozenAt = null; lastT = now(); },
      renderOnce() { const was = paused; paused = false; forceRender = true; frame(); paused = was; },
      step(t) { frozenAt = t; runTweens(t); updateEmotes(t);
        updateActor(actors.opponent, t, 0.016);
        updateActor(actors.player, t, 0.016); },
      get animating() { return animating; },
      raisedPawPoint,
      get emote() {
        /* `sprite` continua significando "o emoji está montado e visível",
           só que para o jogador quem mostra é o medalhão em DOM. */
        const state = (seat) => {
          const e = emotes[seat];
          if (!e) return null;
          const base = {
            kind: e.kind, age: Math.round(e.age), painted: e.lastPaint !== null,
            start: e.start, queuedAt: e.queuedAt,
          };
          if (seat !== 'player') return { ...base, sprite: !!emoteSprites.opponent?.sprite.visible };
          const r = playerEmoteEl.getBoundingClientRect();
          const c = container.getBoundingClientRect();
          return {
            ...base,
            sprite: playerEmoteEl.style.visibility === 'visible',
            opacity: Number(playerEmoteEl.style.opacity || 0),
            emoji: playerEmoteEmoji.textContent,
            // retângulo do medalhão dentro do palco, já com a animação aplicada
            rect: {
              x: r.left - c.left, y: r.top - c.top, width: r.width, height: r.height,
              stageW: c.width, stageH: c.height,
            },
          };
        };
        return { player: state('player'), opponent: state('opponent') };
      },
      get loading() {
        return {
          jobs: [...loadingJobs.entries()].map(([seat, j]) => ({ seat, label: j.label, state: j.state })),
          pill: loadingEl.textContent,
          pillVisible: loadingEl.style.opacity === '1',
          timing: { ...modelTiming },
        };
      },
    },
  };

  if (options.quality !== undefined) setQuality(options.quality);
  if (options.position || options.fen) setPosition(options.position || options.fen);
  resize();
  snapCamera();
  paintHighlights(now());
  api.ready = setCharacters(options.characters || {}).then((r) => {
    fitCamera();
    return r;
  });
  return api;
}
export default createScene3D;
