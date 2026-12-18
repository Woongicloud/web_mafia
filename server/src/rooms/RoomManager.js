import { randomUUID, randomInt } from 'node:crypto';
import { GameError } from '../engine/GameError.js';
import { Room } from './Room.js';

// 헷갈리는 글자(I, O, 0, 1) 제외
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const EMPTY_ROOM_TTL_MS = 10 * 60 * 1000;
const LOBBY_DISCONNECT_GRACE_MS = 2 * 60 * 1000;

export class RoomManager {
  constructor({ defaultModeId, onRoomChange }) {
    this.rooms = new Map();
    this.defaultModeId = defaultModeId;
    this.onRoomChange = onRoomChange;
  }

  create() {
    let code;
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    } while (this.rooms.has(code));
    const room = new Room({ code, defaultModeId: this.defaultModeId, onChange: (r) => this.onRoomChange?.(r) });
    this.rooms.set(code, room);
    return room;
  }

  get(code) {
    const room = this.rooms.get(String(code ?? '').trim().toUpperCase());
    if (!room) throw new GameError('없는 방 코드입니다.');
    return room;
  }

  newPlayerId() {
    return randomUUID().slice(0, 8);
  }

  /** 주기적으로 빈 방과 로비에서 오래 끊긴 사람을 정리. */
  sweep(now = Date.now()) {
    for (const [code, room] of this.rooms) {
      if (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) {
        room.destroy();
        this.rooms.delete(code);
        continue;
      }
      room.passHostIfAway(now);
      if (room.status === 'lobby') {
        for (const p of [...room.players]) {
          if (!p.connected && p.lastSeen && now - p.lastSeen > LOBBY_DISCONNECT_GRACE_MS) room.remove(p.id);
        }
      }
    }
  }
}
