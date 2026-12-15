import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/rooms/Room.js';
import { GameError } from '../src/engine/GameError.js';

function lobby(n) {
  const room = new Room({ code: 'TEST', defaultModeId: 'demo' });
  const ids = [];
  for (let i = 0; i < n; i++) ids.push(room.join({ token: `token-${i}-xxxx`, nickname: `p${i}`, newId: `id${i}` }).id);
  return { room, ids };
}

test('first player is host, only host can start', () => {
  const { room, ids } = lobby(3);
  assert.equal(room.hostId, ids[0]);
  assert.throws(() => room.start(ids[1]), GameError);
  room.start(ids[0]);
  assert.equal(room.status, 'playing');
  room.game.stop();
});

test('min players enforced', () => {
  const { room, ids } = lobby(2);
  assert.throws(() => room.start(ids[0]), /최소 3명/);
});

test('duplicate nickname rejected, same token rejoins', () => {
  const { room } = lobby(2);
  assert.throws(() => room.join({ token: 'other-token', nickname: 'p0', newId: 'x' }), /닉네임/);
  room.disconnect('id1');
  const again = room.join({ token: 'token-1-xxxx', nickname: 'p1', newId: 'zzz' });
  assert.equal(again.id, 'id1');
  assert.equal(again.connected, true);
});

test('host leaving passes host to next player', () => {
  const { room, ids } = lobby(3);
  room.remove(ids[0]);
  assert.equal(room.hostId, ids[1]);
});

test('demo mode: secrets hidden, vote resolves, result shown', () => {
  const { room, ids } = lobby(3);
  room.start(ids[0]);
  const views = ids.map((id) => room.stateFor(id).game.view);
  assert.equal(views.filter((v) => v.myRole === 'culprit').length, 1);
  assert.ok(views.every((v) => v.roles === null));

  assert.throws(() => room.act(ids[0], { type: 'vote', targetId: ids[1] }), /투표 시간이 아닙니다/);
  room.game.fireTimer(); // 토론 시간 종료 → 투표
  assert.equal(room.stateFor(ids[0]).game.view.phase, 'vote');

  const culprit = ids[views.findIndex((v) => v.myRole === 'culprit')];
  for (const id of ids) room.act(id, { type: 'vote', targetId: culprit });
  const s = room.stateFor(ids[0]);
  assert.equal(s.game.result.winnerLabel, '시민');
  assert.ok(!s.game.result.winners.includes(culprit));
  assert.equal(s.game.view.roles[culprit], 'culprit');

  room.endGame(ids[0]);
  assert.equal(room.status, 'lobby');
});
