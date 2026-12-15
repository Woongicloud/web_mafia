const REQUIRED_FNS = ['setup', 'onAction', 'getView', 'isOver'];

/** 모드 등록 시 형태를 검사해서, 잘못된 플러그인은 서버 시작 때 바로 실패하게 한다. */
export function validateMode(mode) {
  if (!mode || typeof mode !== 'object') throw new Error('mode must be an object');
  if (typeof mode.id !== 'string' || !mode.id) throw new Error('mode.id is required');
  if (typeof mode.name !== 'string') throw new Error(`mode ${mode.id}: name is required`);
  for (const fn of REQUIRED_FNS) {
    if (typeof mode[fn] !== 'function') throw new Error(`mode ${mode.id}: ${fn}() is required`);
  }
  if (mode.onTimer !== undefined && typeof mode.onTimer !== 'function') {
    throw new Error(`mode ${mode.id}: onTimer must be a function`);
  }
  if (!Number.isInteger(mode.minPlayers) || !Number.isInteger(mode.maxPlayers)) {
    throw new Error(`mode ${mode.id}: minPlayers/maxPlayers must be integers`);
  }
  return mode;
}
