import { test } from 'node:test';
import assert from 'node:assert/strict';
import mode, { setup, onAction, onTimer, getView, isOver, checkWinner } from '../src/modes/classic.js';

const ctx = (now = 0, seed = 1) => {
  let x = seed;
  return { now, random: () => ((x = (x * 16807) % 2147483647) / 2147483647) };
};
const players = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, nickname: '플레이어' + i }));
const byRole = (s, role) => s.players.filter((p) => p.role === role && p.alive).map((p) => p.id);
const nonMafia = (s) => s.players.filter((p) => p.role !== 'mafia' && p.alive).map((p) => p.id);

function toVote(s) {
  s = onTimer(s, ctx(1e12)); // roleReveal -> discussion
  assert.equal(s.phase, 'discussion');
  s = onTimer(s, ctx(2e12)); // discussion -> vote
  assert.equal(s.phase, 'vote');
  return s;
}

test('역할 배분', () => {
  for (const n of [4, 5, 6, 8, 9, 12]) {
    const s = setup(players(n), {}, ctx());
    assert.equal(s.players.length, n);
    assert.equal(byRole(s, 'doctor').length, 1);
    assert.equal(byRole(s, 'police').length, 1);
    assert.equal(byRole(s, 'mafia').length, n <= 5 ? 1 : n <= 8 ? 2 : 3);
    assert.equal(s.phase, 'roleReveal');
  }
  assert.throws(() => setup(players(3), {}, ctx()));
});

test('남의 역할은 안 보이고, 마피아끼리는 보인다', () => {
  const s = setup(players(8), {}, ctx());
  const [m1, m2] = byRole(s, 'mafia');
  const cit = nonMafia(s)[0];
  const vc = getView(s, cit);
  assert.equal(vc.players.filter((p) => p.role).length, 1);
  const vm = getView(s, m1);
  assert.equal(vm.players.find((p) => p.id === m2).role, 'mafia');
  assert.equal(vm.players.filter((p) => p.role).length, 2);
});

test('전원 투표 시 바로 처형, 동률이면 처형 없음', () => {
  let s = toVote(setup(players(6), {}, ctx()));
  const target = nonMafia(s)[0];
  for (const p of s.players) s = onAction(s, p.id, { type: 'vote', target }, ctx(2e12 + 1));
  assert.equal(s.phase, 'dayResult');
  assert.equal(s.players.find((p) => p.id === target).alive, false);

  let t = toVote(setup(players(6), {}, ctx()));
  const ids = t.players.map((p) => p.id);
  ids.forEach((id, i) => (t = onAction(t, id, { type: 'vote', target: ids[i % 2] }, ctx(2e12 + 1))));
  assert.equal(t.phase, 'dayResult');
  assert.equal(t.lastVote.executed, null);
  assert.ok(t.players.every((p) => p.alive));
});

test('바로 투표 제안: 과반이 동의하면 투표로', () => {
  let s = onTimer(setup(players(5), {}, ctx()), ctx(1e12));
  assert.equal(getView(s, 'p1').voteProposer, null);
  s = onAction(s, 'p0', { type: 'skip' }, ctx(1e12));
  assert.equal(getView(s, 'p1').voteProposer, '플레이어0');
  assert.equal(getView(s, 'p1').skipNeeded, 3);
  s = onAction(s, 'p0', { type: 'skip' }, ctx(1e12)); // 중복 동의는 무시
  s = onAction(s, 'p1', { type: 'skip' }, ctx(1e12));
  assert.equal(s.phase, 'discussion');
  s = onAction(s, 'p2', { type: 'skip' }, ctx(1e12));
  assert.equal(s.phase, 'vote');
});

function toNight(s) {
  s = toVote(s);
  s = onTimer(s, ctx(3e12)); // 기권 -> dayResult
  s = onTimer(s, ctx(4e12)); // -> night
  assert.equal(s.phase, 'night');
  return s;
}

test('밤: 의사가 살리면 아무도 안 죽고, 경찰은 조사 결과를 혼자 본다', () => {
  let s = toNight(setup(players(6), {}, ctx()));
  const [m1, m2] = byRole(s, 'mafia');
  const [doc] = byRole(s, 'doctor');
  const [pol] = byRole(s, 'police');
  const victim = doc;
  s = onAction(s, m1, { type: 'night', target: victim }, ctx(4e12));
  s = onAction(s, m2, { type: 'night', target: victim }, ctx(4e12));
  s = onAction(s, doc, { type: 'night', target: doc }, ctx(4e12));
  assert.equal(s.phase, 'night');
  s = onAction(s, pol, { type: 'night', target: m1 }, ctx(4e12));
  assert.equal(s.phase, 'nightResult');
  assert.ok(s.players.every((p) => p.alive));
  assert.equal(s.lastNight.saved, true);
  assert.deepEqual(getView(s, pol).investigations[0].isMafia, true);
  assert.equal(getView(s, m1).investigations.length, 0);
  assert.ok(!getView(s, m1).log.some((l) => l.text.includes('조사 결과')));
});

test('밤: 마피아 지목 대상이 죽는다, 마피아는 동료를 못 고른다', () => {
  let s = toNight(setup(players(6), {}, ctx()));
  const [m1, m2] = byRole(s, 'mafia');
  const victim = byRole(s, 'citizen')[0];
  assert.throws(() => onAction(s, m1, { type: 'night', target: m2 }, ctx(4e12)), /동료/);
  assert.throws(() => onAction(s, victim, { type: 'night', target: m1 }, ctx(4e12)), /능력이 없습니다/);
  s = onAction(s, m1, { type: 'night', target: victim }, ctx(4e12));
  s = onTimer(s, ctx(5e12));
  assert.equal(s.phase, 'nightResult');
  assert.equal(s.players.find((p) => p.id === victim).alive, false);
});

test('승리 판정과 isOver', () => {
  let s = toVote(setup(players(4), {}, ctx()));
  const [m] = byRole(s, 'mafia');
  for (const p of s.players) s = onAction(s, p.id, { type: 'vote', target: m }, ctx(2e12));
  s = onTimer(s, ctx(3e12));
  assert.equal(s.phase, 'ended');
  const r = isOver(s);
  assert.equal(r.winnerLabel, '시민 팀');
  assert.ok(!r.winners.includes(m));
  assert.equal(r.winners.length, 3);
  // 끝나면 모두의 역할 공개
  assert.ok(getView(s, m).players.every((p) => p.role));
});

test('마피아 수가 시민 이상이면 마피아 승리', () => {
  let s = toVote(setup(players(4), {}, ctx()));
  const [m] = byRole(s, 'mafia');
  const others = nonMafia(s);
  for (const p of s.players) s = onAction(s, p.id, { type: 'vote', target: others[0] }, ctx(2e12));
  s = onTimer(s, ctx(3e12)); // night
  s = onAction(s, m, { type: 'night', target: others[1] }, ctx(3e12));
  s = onTimer(s, ctx(4e12)); // nightResult (의사/경찰 행동 안 함)
  s = onTimer(s, ctx(5e12));
  assert.equal(checkWinner(s), 'mafia');
  assert.equal(s.phase, 'ended');
  assert.equal(isOver(s).winnerLabel, '마피아 팀');
});

test('채팅 채널: 밤엔 마피아끼리, 죽은 사람끼리', () => {
  let s = toNight(setup(players(6), {}, ctx()));
  const [m1] = byRole(s, 'mafia');
  const cit = byRole(s, 'citizen')[0];
  s = onAction(s, m1, { type: 'chat', text: '누구 죽일까' }, ctx(4e12));
  assert.throws(() => onAction(s, cit, { type: 'chat', text: 'hi' }, ctx(4e12)));
  assert.equal(getView(s, cit).chat.length, 0);
  assert.equal(getView(s, m1).chat.length, 1);
});

test('죽은 사람은 행동 불가, 모드 메타데이터', () => {
  assert.equal(mode.id, 'classic');
  assert.equal(typeof mode.defaultOptions, 'object');
  let s = toVote(setup(players(6), {}, ctx()));
  const t = nonMafia(s)[0];
  for (const p of s.players) s = onAction(s, p.id, { type: 'vote', target: t }, ctx(2e12));
  s = onTimer(s, ctx(3e12));
  assert.throws(() => onAction(s, t, { type: 'night', target: 'p0' }, ctx(3e12)), /죽은/);
  assert.equal(isOver(s), null);
});

test('방(Room)에서 일반 마피아 한 판 진행', async () => {
  const { Room } = await import('../src/rooms/Room.js');
  const room = new Room({ code: 'MAFI', defaultModeId: 'classic' });
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(room.join({ token: `token-${i}-xxxx`, nickname: `p${i}`, newId: `id${i}` }).id);
  room.start(ids[0]);
  const views = ids.map((id) => room.stateFor(id).game.view);
  assert.ok(views.every((v) => v.players.filter((p) => p.role).length === 1));
  const mafia = ids[views.findIndex((v) => v.me.role === 'mafia')];
  room.game.fireTimer(); // 역할 확인 → 토론
  room.game.fireTimer(); // 토론 → 투표
  assert.equal(room.stateFor(ids[0]).game.view.phase, 'vote');
  for (const id of ids) room.act(id, { type: 'vote', target: mafia });
  room.game.fireTimer(); // 결과 → 종료 판정
  const s = room.stateFor(ids[1]);
  assert.equal(s.game.result.winnerLabel, '시민 팀');
  assert.ok(!s.game.result.winners.includes(mafia));
  room.endGame(ids[0]);
  assert.equal(room.status, 'lobby');
});

test('방장 설정: 마피아 수, 직업 선택, 토론 시간', () => {
  let s = setup(players(8), { mafiaCount: 3, doctor: false, police: true, discussionSec: 247 }, ctx());
  assert.equal(byRole(s, 'mafia').length, 3);
  assert.equal(byRole(s, 'doctor').length, 0);
  assert.equal(byRole(s, 'police').length, 1);
  assert.equal(s.options.discussionSec, 250); // 10초 단위로 맞춤
  s = onTimer(s, ctx(1000));
  assert.equal(s.phaseEndsAt, 1000 + 250 * 1000);
  assert.throws(() => setup(players(6), { mafiaCount: 3 }, ctx()), /최대 2명/);
  const d = setup(players(6), {}, ctx());
  assert.equal(d.options.discussionSec, 180);
});

test('토론 연장 카드: 1인 1회, +60초, 토론 중에만', () => {
  let s = onTimer(setup(players(5), {}, ctx()), ctx(1000));
  const end = s.phaseEndsAt;
  s = onAction(s, 'p0', { type: 'extend' }, ctx(2000));
  assert.equal(s.phaseEndsAt, end + 60000);
  assert.throws(() => onAction(s, 'p0', { type: 'extend' }, ctx(3000)), /한 번만/);
  assert.equal(getView(s, 'p0').canExtend, false);
  assert.equal(getView(s, 'p1').canExtend, true);
  s = onAction(s, 'p1', { type: 'extend' }, ctx(3000));
  assert.equal(s.phaseEndsAt, end + 120000);
  s = onTimer(s, ctx(1e12)); // 투표로
  assert.throws(() => onAction(s, 'p2', { type: 'extend' }, ctx(1e12)), /토론 시간에만/);
});
