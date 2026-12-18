import { Game } from '../engine/Game.js';
import { GameError } from '../engine/GameError.js';
import { getMode } from '../modes/index.js';

export const MAX_NICKNAME = 12;
// 게임 중 방장이 이만큼 끊겨 있으면 방장을 넘긴다
export const HOST_AWAY_GRACE_MS = 30 * 1000;

export function cleanNickname(raw) {
  const nick = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_NICKNAME);
  if (!nick) throw new GameError('닉네임을 입력해 주세요.');
  return nick;
}

/**
 * 방 하나. 플레이어 목록, 방장, 선택된 모드, 진행 중인 게임을 가진다.
 * 네트워크(socket.io)는 모르고, 바뀔 때마다 onChange(room) 만 부른다.
 */
export class Room {
  constructor({ code, defaultModeId, onChange }) {
    this.code = code;
    this.players = []; // { id, token, nickname, connected, lastSeen }
    this.hostId = null;
    this.modeId = defaultModeId;
    this.options = {};
    this.game = null;
    this.onChange = onChange;
    this.emptySince = Date.now();
  }

  get status() {
    return this.game ? 'playing' : 'lobby';
  }

  findByToken(token) {
    return this.players.find((p) => p.token === token);
  }

  /** 새로 들어오거나, 같은 token 이면 재접속으로 처리. */
  join({ token, nickname, newId }) {
    const existing = token && this.findByToken(token);
    if (existing) {
      if (nickname) existing.nickname = cleanNickname(nickname);
      existing.connected = true;
      this.#touch();
      return existing;
    }
    if (this.game) throw new GameError('이미 게임이 진행 중인 방입니다.');
    const nick = cleanNickname(nickname);
    if (this.players.some((p) => p.nickname === nick)) throw new GameError('이미 사용 중인 닉네임입니다.');
    if (this.players.length >= 20) throw new GameError('방이 가득 찼습니다.');
    const player = { id: newId, token, nickname: nick, connected: true };
    this.players.push(player);
    if (!this.hostId) this.hostId = player.id;
    this.#touch();
    return player;
  }

  disconnect(playerId) {
    const p = this.#get(playerId);
    if (!p) return;
    p.connected = false;
    p.lastSeen = Date.now();
    this.#touch();
  }

  /** 스스로 나가기 / 강퇴 / 로비에서 오래 끊긴 경우. 게임 중이면 자리만 '끊김'으로 둔다. */
  remove(playerId) {
    if (this.game) return this.disconnect(playerId);
    this.players = this.players.filter((p) => p.id !== playerId);
    if (this.hostId === playerId) this.#pickNewHost();
    this.#touch();
  }

  kick(byId, targetId) {
    this.#assertHost(byId);
    if (byId === targetId) throw new GameError('자기 자신은 내보낼 수 없습니다.');
    this.players = this.players.filter((p) => p.id !== targetId);
    this.#touch();
  }

  setMode(byId, modeId, options = {}) {
    this.#assertHost(byId);
    if (this.game) throw new GameError('게임 중에는 모드를 바꿀 수 없습니다.');
    if (!getMode(modeId)) throw new GameError('없는 게임 모드입니다.');
    this.modeId = modeId;
    this.options = options && typeof options === 'object' ? options : {};
    this.#touch();
  }

  start(byId) {
    this.#assertHost(byId);
    if (this.game) throw new GameError('이미 게임이 진행 중입니다.');
    const mode = getMode(this.modeId);
    const players = this.players.filter((p) => p.connected);
    if (players.length < mode.minPlayers) throw new GameError(`${mode.name}: 최소 ${mode.minPlayers}명이 필요합니다.`);
    if (players.length > mode.maxPlayers) throw new GameError(`${mode.name}: 최대 ${mode.maxPlayers}명까지 가능합니다.`);
    // 접속이 끊긴 사람은 이번 판에서 빠진다
    this.players = players;
    this.game = new Game({
      mode,
      players,
      options: this.options,
      onChange: () => this.onChange?.(this),
    });
    this.#touch();
  }

  act(playerId, action) {
    if (!this.game) throw new GameError('진행 중인 게임이 없습니다.');
    this.game.act(playerId, action);
  }

  /** 결과 화면에서 방장이 로비로 돌아가기 (게임 도중 중단도 가능). */
  endGame(byId) {
    this.#assertHost(byId);
    this.game?.stop();
    this.game = null;
    this.players = this.players.filter((p) => p.connected);
    if (!this.players.some((p) => p.id === this.hostId)) this.#pickNewHost();
    this.#touch();
  }

  /** 게임 중 방장이 오래 끊겨 있으면 접속 중인 다른 사람에게 방장을 넘긴다. 넘겼으면 true. */
  passHostIfAway(now = Date.now(), graceMs = HOST_AWAY_GRACE_MS) {
    if (!this.game) return false;
    const host = this.#get(this.hostId);
    if (host && (host.connected || !host.lastSeen || now - host.lastSeen < graceMs)) return false;
    const next = this.players.find((p) => p.connected && p.id !== this.hostId);
    if (!next) return false;
    this.hostId = next.id;
    this.#touch();
    return true;
  }

  connectedCount() {
    return this.players.filter((p) => p.connected).length;
  }

  /** 각 플레이어에게 보낼 상태. 게임 정보는 모드의 getView 로 사람마다 다르게. */
  stateFor(playerId) {
    return {
      code: this.code,
      status: this.status,
      hostId: this.hostId,
      meId: playerId,
      modeId: this.modeId,
      options: this.options,
      players: this.players.map((p) => ({ id: p.id, nickname: p.nickname, connected: p.connected })),
      game: this.game
        ? {
            modeId: this.game.mode.id,
            players: this.game.players,
            view: this.game.players.some((p) => p.id === playerId) ? this.game.viewFor(playerId) : null,
            result: this.game.result,
          }
        : null,
    };
  }

  destroy() {
    this.game?.stop();
  }

  #get(id) {
    return this.players.find((p) => p.id === id);
  }

  #assertHost(id) {
    if (id !== this.hostId) throw new GameError('방장만 할 수 있습니다.');
  }

  #pickNewHost() {
    const next = this.players.find((p) => p.connected) || this.players[0];
    this.hostId = next ? next.id : null;
  }

  #touch() {
    // 방장이 끊겨 있으면 접속 중인 다른 사람에게 넘긴다 (로비에서만)
    const host = this.#get(this.hostId);
    if (!this.game && (!host || !host.connected) && this.players.some((p) => p.connected)) this.#pickNewHost();
    this.emptySince = this.connectedCount() === 0 ? (this.emptySince ?? Date.now()) : null;
    this.onChange?.(this);
  }
}
