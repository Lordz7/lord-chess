/* =============================================================================
 * LORD CHESS — lógica pura do modo 3D
 * -----------------------------------------------------------------------------
 * Sem DOM, sem Three.js e sem Firebase: só as decisões que têm casos de
 * borda demais para viverem escondidas na cola do index.html. É este arquivo
 * que os testes em Node exercitam direto (sincronização da cena, transação
 * de entrada na sala, normalização de personagem e validade do ping).
 * ========================================================================== */

export const CHARACTERS = ['foxy', 'scubby'];

/* Personagem vindo do banco nunca vira caminho de arquivo cru: fora da lista
 * branca, vira null e quem chamou decide o padrão. */
export function normalizeCharacter(value) {
  return CHARACTERS.includes(value) ? value : null;
}

/* Personagens da mesa a partir da sala e de quem está olhando ('w' | 'b').
 * Assento vazio (sem jogador) fica null — cadeira vazia enquanto o amigo não
 * aceita. Jogador presente com dado inválido ou de uma build antiga ganha o
 * padrão da cor dele, para a partida iniciada nunca ficar sem personagem. */
export function charactersForRoom(room, orientation) {
  const seat = (color) => {
    const uid = color === 'w' ? room.white : room.black;
    const chosen = normalizeCharacter(color === 'w' ? room.whiteCharacter : room.blackCharacter);
    if (chosen) return chosen;
    if (!uid) return null;
    return color === 'w' ? 'foxy' : 'scubby';
  };
  const mine = orientation === 'b' ? 'b' : 'w';
  return { player: seat(mine), opponent: seat(mine === 'w' ? 'b' : 'w') };
}

/* Decisão de sincronização da cena.
 *
 * `prev` é o que está na tela (ou null), `next` é o estado que o render()
 * acabou de calcular. Os dois têm {roomId, view, orientation, fen,
 * signature}; `next` ainda traz {move} — o lance verboso que leva de
 * view-1 a view, quando existe. `signature` resume posição + destaques +
 * personagens, então snapshot repetido é um não-evento de verdade.
 *
 * A tabela, em ordem:
 *   cena nova, outra sala ou outra orientação  -> posição instantânea
 *   mesmo view, mesma assinatura               -> nada
 *   mesmo view, outra assinatura               -> só destaques/personagens
 *   avançou exatamente um ply, com o lance
 *     partindo da posição que está na tela     -> animar o lance
 *   qualquer outro salto                       -> posição instantânea
 *
 * Isso cobre, sem código especial: o seu lance e o do oponente chegando pelo
 * mesmo snapshot, quem revisa um lance antigo sem ser arrastado para o novo,
 * prev/next, clique na notação, reconexão com vários lances de atraso e o
 * espectador invertendo o tabuleiro (orientação muda, então a animação é
 * cortada em vez de girar a mesa com a peça no ar). */
export function planSync3(prev, next) {
  if (!prev) return { type: 'position', reason: 'cena-nova' };
  if (prev.roomId !== next.roomId) return { type: 'position', reason: 'outra-sala' };
  if (prev.orientation !== next.orientation) return { type: 'position', reason: 'orientacao' };
  if (next.view === prev.view) {
    return next.signature === prev.signature
      ? { type: 'none', reason: 'snapshot-repetido' }
      : { type: 'highlights', reason: 'mesmo-ply' };
  }
  if (next.view === prev.view + 1 && next.move) {
    // Só anima se o lance realmente parte da posição que está na tela. Se o
    // histórico trocou por baixo (dado estranho, sala reescrita), mostrar a
    // posição certa vale mais do que encenar um lance que não aconteceu.
    if (!next.move.before || !prev.fen || next.move.before === prev.fen) {
      return { type: 'animate', reason: 'um-ply' };
    }
    return { type: 'position', reason: 'historico-trocou' };
  }
  return { type: 'position', reason: next.view < prev.view ? 'revisao' : 'salto' };
}

/* Transação de entrada do segundo jogador, como função pura sobre a sala.
 *
 * Devolve a sala nova ou `undefined` para abortar a transação. O lado é
 * decidido aqui dentro, sobre o dado fresco — não antes do diálogo de
 * personagem — e a função só toca os campos do assento vago: não existe
 * caminho em que a escolha de um jogador reescreva a do outro. Sala
 * cancelada durante o diálogo (room null), sala já iniciada, sala cheia e
 * sala reservada a outro convidado abortam sem escrever nada. */
export function entryTransaction(room, { uid, profile, character, now }) {
  if (!room || room.started) return undefined;
  if (room.white === uid || room.black === uid) return room;
  if (room.invited && room.invited !== uid) return undefined;
  if (room.white && room.black) return undefined;
  const seat = room.white ? 'black' : 'white';
  return {
    ...room,
    [seat + 'Character']: room.gameMode === '3d' ? (normalizeCharacter(character) || 'foxy') : '',
    [seat]: uid,
    [seat + 'Profile']: profile,
    started: now,
    updated: now,
  };
}

/* Os mesmos campos da transação, em forma de update parcial. Só é usado se
 * as regras do banco recusarem a transação de quem ainda não é membro —
 * aí a cola relê a sala, revalida com entryTransaction e escreve só isto. */
export function entryUpdateFields(before, after) {
  const seat = before.white ? 'black' : 'white';
  return {
    [seat + 'Character']: after[seat + 'Character'],
    [seat]: after[seat],
    [seat + 'Profile']: after[seat + 'Profile'],
    started: after.started,
    updated: after.updated,
  };
}

/* Ping: uma amostra só vale se a aba estava visível o tempo inteiro e o
 * número é plausível. Aba suspensa pelo sistema faz um set() ficar pendurado
 * por dezenas de segundos, e publicar isso é como o jogo já mostrou
 * "25709 ms". Amostra inválida vira null — a tela mostra "Ping —" em vez de
 * inventar um número. */
export const PING_TIMEOUT_MS = 3000;
export function validPing(ms, { hidden = false } = {}) {
  if (hidden || typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  if (ms < 0 || ms > PING_TIMEOUT_MS) return null;
  return Math.round(ms);
}

/* Emotes da mesa: só três, de propósito. O gesto dura menos de 2 s e o
 * cooldown é maior que ele, então ninguém vira metralhadora de dedo. */
export const EMOTES = { thumbUp: '👍', middle: '🖕', thumbDown: '👎' };
export const EMOTE_DURATION_MS = 1800;
export const EMOTE_COOLDOWN_MS = 2500;
export const normalizeEmote = (kind) => Object.hasOwn(EMOTES, kind) ? kind : null;

/* De que lado da mesa o emote aparece para quem está olhando. Espectador
 * também vê: quem mandou pode ser o "jogador" da orientação dele. */
export function emoteSeat(room, orientation, uid) {
  if (!room || !uid) return null;
  const color = room.white === uid ? 'w' : room.black === uid ? 'b' : null;
  if (!color) return null;
  return color === orientation ? 'player' : 'opponent';
}

/* Um emote recebido só toca se for novo, válido, de um dos jogadores e não
 * for eco do próprio gesto (quem mandou já gesticulou localmente) nem
 * repetição dentro do cooldown. Emote velho de snapshot de reconexão não
 * ressuscita: passou da janela, morreu. */
export function shouldPlayEmote(prev, next, { room, orientation, myUid, nowMs }) {
  const kind = normalizeEmote(next?.kind);
  if (!kind || !next || typeof next.at !== 'number') return null;
  if (next.uid === myUid) return null;
  if (prev && prev.uid === next.uid && prev.at === next.at) return null;
  if (Math.abs(nowMs - next.at) > 6000) return null;
  if (prev && prev.uid === next.uid && next.at - prev.at < EMOTE_COOLDOWN_MS) return null;
  const seat = emoteSeat(room, orientation, next.uid);
  return seat ? { seat, kind } : null;
}
