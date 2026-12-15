import { randomUUID } from 'node:crypto';
import { GameError } from './engine/GameError.js';
import { listModes } from './modes/index.js';

/**
 * 클라이언트 → 서버 이벤트는 모두 (payload, ack) 형태이고 ack 로 { ok, error?, ... } 를 돌려준다.
 * 서버 → 클라이언트는 'room:state' (사람마다 다른 상태) 와 'room:left' 뿐.
 */
export function registerSocketHandlers(io, manager) {
  io.on('connection', (socket) => {
    // 이 소켓이 지금 있는 방
    let session = null; // { room, playerId }

    socket.emit('modes', listModes());

    const handle = (event, fn) => {
      socket.on(event, (payload, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          reply({ ok: true, ...(fn(payload ?? {}) || {}) });
        } catch (err) {
          if (!(err instanceof GameError)) console.error(`[${event}]`, err);
          reply({ ok: false, error: err instanceof GameError ? err.message : '서버 오류가 발생했습니다.' });
        }
      });
    };

    const enter = (room, { token, nickname }) => {
      leaveCurrent();
      const playerToken = typeof token === 'string' && token.length >= 8 ? token : randomUUID();
      const player = room.join({ token: playerToken, nickname, newId: manager.newPlayerId() });
      session = { room, playerId: player.id };
      socket.join(`player:${room.code}:${player.id}`);
      // join 이 이미 브로드캐스트했지만 이 소켓이 룸에 들어간 뒤이므로 한 번 더 보낸다
      socket.emit('room:state', room.stateFor(player.id));
      return { code: room.code, playerId: player.id, token: playerToken };
    };

    const leaveCurrent = ({ remove = false } = {}) => {
      if (!session) return;
      const { room, playerId } = session;
      socket.leave(`player:${room.code}:${playerId}`);
      session = null;
      if (remove) room.remove(playerId);
      else room.disconnect(playerId);
    };

    const requireSession = () => {
      if (!session) throw new GameError('방에 들어가 있지 않습니다.');
      return session;
    };

    // 클라이언트가 리스너를 붙이기 전에 위 emit 이 도착할 수 있으므로 요청형도 둔다
    handle('modes:list', () => ({ modes: listModes() }));

    handle('room:create', ({ token, nickname }) => {
      const room = manager.create();
      try {
        return enter(room, { token, nickname });
      } catch (err) {
        manager.rooms.delete(room.code);
        throw err;
      }
    });

    handle('room:join', ({ code, token, nickname }) => enter(manager.get(code), { token, nickname }));

    handle('room:leave', () => {
      leaveCurrent({ remove: true });
      socket.emit('room:left', { reason: 'left' });
    });

    handle('room:kick', ({ playerId }) => {
      const { room, playerId: me } = requireSession();
      room.kick(me, playerId);
      io.to(`player:${room.code}:${playerId}`).emit('room:left', { reason: 'kicked' });
      io.in(`player:${room.code}:${playerId}`).socketsLeave(`player:${room.code}:${playerId}`);
    });

    handle('room:setMode', ({ modeId, options }) => {
      const { room, playerId } = requireSession();
      room.setMode(playerId, modeId, options);
    });

    handle('game:start', () => {
      const { room, playerId } = requireSession();
      room.start(playerId);
    });

    handle('game:action', (action) => {
      const { room, playerId } = requireSession();
      room.act(playerId, action);
    });

    handle('game:end', () => {
      const { room, playerId } = requireSession();
      room.endGame(playerId);
    });

    socket.on('disconnect', () => {
      // 같은 플레이어가 다른 소켓(새 탭/재접속)으로 이미 붙어 있으면 끊김 처리하지 않는다
      if (!session) return;
      const { room, playerId } = session;
      const stillHere = io.sockets.adapter.rooms.get(`player:${room.code}:${playerId}`)?.size > 0;
      session = null;
      if (!stillHere) room.disconnect(playerId);
    });
  });
}
