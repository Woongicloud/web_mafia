import { createContext } from './context.js';
import { GameError } from './GameError.js';

/**
 * 한 판의 게임. 모드(순수 함수)와 상태를 묶고, 타이머를 관리한다.
 * 상태가 바뀔 때마다 onChange() 를 불러 방이 플레이어들에게 화면을 다시 보내게 한다.
 */
export class Game {
  constructor({ mode, players, options, onChange, ctxFactory = createContext }) {
    this.mode = mode;
    this.players = players.map((p) => ({ id: p.id, nickname: p.nickname }));
    this.options = { ...(mode.defaultOptions || {}), ...(options || {}) };
    this.onChange = onChange;
    this.ctxFactory = ctxFactory;
    this.timer = null;
    this.result = null;
    this.state = mode.setup(this.players, this.options, this.ctxFactory());
    this.#afterChange({ notify: false });
  }

  /** 플레이어 행동 처리. 규칙 위반은 GameError 로 던진다. */
  act(playerId, action) {
    if (this.result) throw new GameError('이미 끝난 게임입니다.');
    if (!this.players.some((p) => p.id === playerId)) throw new GameError('이 게임의 참가자가 아닙니다.');
    if (!action || typeof action.type !== 'string') throw new GameError('잘못된 행동입니다.');
    const next = this.mode.onAction(this.state, playerId, action, this.ctxFactory());
    if (next !== undefined) this.state = next;
    this.#afterChange();
  }

  viewFor(playerId) {
    return this.mode.getView(this.state, playerId);
  }

  /** 테스트용: 타이머를 기다리지 않고 바로 만료 처리. */
  fireTimer() {
    this.#onTimer();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  #onTimer() {
    this.timer = null;
    if (this.result || !this.mode.onTimer) return;
    try {
      const next = this.mode.onTimer(this.state, this.ctxFactory());
      if (next !== undefined) this.state = next;
    } catch (err) {
      console.error(`[game:${this.mode.id}] onTimer failed`, err);
    }
    this.#afterChange();
  }

  #afterChange({ notify = true } = {}) {
    this.result = this.mode.isOver(this.state) || null;
    this.#schedule();
    if (notify) this.onChange?.(this);
  }

  #schedule() {
    clearTimeout(this.timer);
    this.timer = null;
    const endsAt = this.state?.phaseEndsAt;
    if (this.result || !endsAt || !this.mode.onTimer) return;
    const delay = Math.max(0, endsAt - Date.now());
    this.timer = setTimeout(() => this.#onTimer(), delay);
    this.timer.unref?.();
  }
}
