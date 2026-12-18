import { validateMode } from '../engine/validateMode.js';
import demo from './demo.js';
import classic from './classic.js';

/**
 * 게임 모드 등록부. 새 모드는 이 폴더에 파일을 만들고 아래 배열에 추가하면 된다.
 * 인터페이스는 server/src/engine/README.md 참고.
 */
const MODES = [classic, demo];

export const modes = new Map(MODES.map((m) => [validateMode(m).id, m]));

export function getMode(id) {
  return modes.get(id);
}

/** 클라이언트에 보낼 모드 목록 (함수 제외). */
export function listModes() {
  return [...modes.values()].map((m) => ({
    id: m.id,
    name: m.name,
    description: m.description || '',
    minPlayers: m.minPlayers,
    maxPlayers: m.maxPlayers,
    defaultOptions: m.defaultOptions || {},
  }));
}
