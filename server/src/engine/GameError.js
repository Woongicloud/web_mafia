/** 플레이어에게 그대로 보여줄 수 있는 게임 규칙 오류 (잘못된 행동 등). */
export class GameError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GameError';
  }
}
