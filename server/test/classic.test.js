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

const NO_TRIAL = { trial: false };

test('최후 변론 끔: 전원 투표 시 바로 처형, 동률이면 처형 없음', () => {
  let s = toVote(setup(players(6), NO_TRIAL, ctx()));
  const target = nonMafia(s)[0];
  for (const p of s.players) s = onAction(s, p.id, { type: 'vote', target }, ctx(2e12 + 1));
  assert.equal(s.phase, 'dayResult');
  assert.equal(s.players.find((p) => p.id === target).alive, false);

  let t = toVote(setup(players(6), NO_TRIAL, ctx()));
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
  s = onAction(s, pol, { type: 'night', target: m1 }, ctx(4e12));
  assert.equal(s.phase, 'night'); // 시민이 아직 의심 표시를 안 함
  for (const c of byRole(s, 'citizen')) s = onAction(s, c, { type: 'night', target: m1 }, ctx(4e12));
  assert.equal(s.phase, 'nightResult');
  assert.match(s.log.at(-1).text + s.log.map((l) => l.text).join(), /의사가 살려냈습니다/);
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
  assert.throws(() => onAction(s, victim, { type: 'night', target: victim }, ctx(4e12)), /자기 자신/);
  s = onAction(s, victim, { type: 'night', target: m1 }, ctx(4e12)); // 시민 의심 표시는 결과에 영향 없음
  s = onAction(s, m1, { type: 'night', target: victim }, ctx(4e12));
  s = onTimer(s, ctx(5e12));
  assert.equal(s.phase, 'nightResult');
  assert.equal(s.players.find((p) => p.id === victim).alive, false);
});

test('승리 판정과 isOver', () => {
  let s = toVote(setup(players(4), NO_TRIAL, ctx()));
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
  let s = toVote(setup(players(4), NO_TRIAL, ctx()));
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
  let s = toVote(setup(players(6), NO_TRIAL, ctx()));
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
  assert.equal(room.stateFor(ids[0]).game.view.phase, 'defense');
  room.act(mafia, { type: 'endDefense' });
  for (const id of ids) if (id !== mafia) room.act(id, { type: 'verdict', agree: true });
  assert.equal(room.stateFor(ids[0]).game.view.phase, 'dayResult');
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

// ---------- 최후 변론과 찬반 투표 ----------

function voteFor(s, target, at = 2e12 + 1) {
  for (const p of s.players.filter((x) => x.alive)) s = onAction(s, p.id, { type: 'vote', target }, ctx(at));
  return s;
}

test('지목 → 최후 변론 → 찬반 투표: 과반 찬성이면 처형', () => {
  let s = toVote(setup(players(6), {}, ctx()));
  const t = nonMafia(s)[0];
  s = voteFor(s, t);
  assert.equal(s.phase, 'defense');
  assert.equal(getView(s, 'p0').accused, t);
  // 투표 내역은 지목 후 모두에게 공개
  assert.equal(Object.keys(getView(s, 'p0').lastVote.votes).length, 6);
  const other = s.players.find((p) => p.id !== t).id;
  assert.throws(() => onAction(s, other, { type: 'endDefense' }, ctx(2e12)), /지목된 사람만/);
  s = onAction(s, t, { type: 'endDefense' }, ctx(2e12));
  assert.equal(s.phase, 'verdict');
  assert.throws(() => onAction(s, t, { type: 'verdict', agree: false }, ctx(2e12)), /하지 않습니다/);
  const voters = s.players.filter((p) => p.id !== t).map((p) => p.id); // 5명
  voters.forEach((id, i) => (s = onAction(s, id, { type: 'verdict', agree: i < 3 }, ctx(2e12))));
  assert.equal(s.phase, 'dayResult');
  assert.equal(s.players.find((p) => p.id === t).alive, false);
  assert.deepEqual(s.lastVote.verdict.passed, true);
  assert.equal(s.lastVote.executed, t);
});

test('찬반 투표: 동수이거나 미투표가 많으면 살아남는다', () => {
  let s = toVote(setup(players(5), {}, ctx()));
  const t = nonMafia(s)[0];
  s = voteFor(s, t);
  s = onTimer(s, ctx(3e12)); // 변론 시간 끝
  assert.equal(s.phase, 'verdict');
  const voters = s.players.filter((p) => p.id !== t).map((p) => p.id); // 4명
  s = onAction(s, voters[0], { type: 'verdict', agree: true }, ctx(3e12));
  s = onAction(s, voters[1], { type: 'verdict', agree: true }, ctx(3e12));
  s = onAction(s, voters[2], { type: 'verdict', agree: false }, ctx(3e12));
  s = onTimer(s, ctx(4e12)); // 1명 미투표, 2:1 이지만 과반(3) 아님
  assert.equal(s.phase, 'dayResult');
  assert.ok(s.players.find((p) => p.id === t).alive);
  assert.equal(s.lastVote.verdict.passed, false);
  assert.ok(s.log.at(-1).text.includes('살아남았습니다'));
});

test('최다 득표자가 없으면 변론 없이 바로 결과', () => {
  let s = toVote(setup(players(6), {}, ctx()));
  s = onTimer(s, ctx(3e12)); // 아무도 투표 안 함
  assert.equal(s.phase, 'dayResult');
  assert.equal(s.trial, null);
});

// ---------- 방 시작 옵션 ----------

test('죽으면 직업 공개 옵션', () => {
  for (const reveal of [false, true]) {
    let s = toVote(setup(players(6), { trial: false, revealOnDeath: reveal }, ctx()));
    const t = byRole(s, 'citizen')[0];
    s = voteFor(s, t);
    const viewer = s.players.find((p) => p.alive && p.role === 'citizen').id;
    const seen = getView(s, viewer).players.find((p) => p.id === t).role;
    assert.equal(seen, reveal ? 'citizen' : null);
    assert.equal(s.log.at(-1).text.includes('직업: 시민'), reveal);
  }
});

test('의사 연속 보호 금지 옵션', () => {
  let s = toNight(setup(players(6), { doctorNoRepeat: true }, ctx()));
  const [doc] = byRole(s, 'doctor');
  s = onAction(s, doc, { type: 'night', target: doc }, ctx(4e12));
  s = onTimer(s, ctx(5e12)); // 아침
  s = onTimer(s, ctx(6e12)); // 2일차 토론
  s = onTimer(s, ctx(7e12)); // 투표
  s = onTimer(s, ctx(8e12)); // 결과
  s = onTimer(s, ctx(9e12)); // 밤
  assert.equal(s.phase, 'night');
  assert.throws(() => onAction(s, doc, { type: 'night', target: doc }, ctx(9e12)), /이틀 연속/);
  const other = nonMafia(s).find((id) => id !== doc);
  s = onAction(s, doc, { type: 'night', target: other }, ctx(9e12));
  assert.equal(s.night.heal, other);
});

test('연장 카드, 바로 투표 제안을 끌 수 있다', () => {
  const s = onTimer(setup(players(5), { extendCard: false, earlyVote: false }, ctx()), ctx(1000));
  assert.throws(() => onAction(s, 'p0', { type: 'extend' }, ctx(2000)), /연장 카드를 쓰지/);
  assert.throws(() => onAction(s, 'p0', { type: 'skip' }, ctx(2000)), /바로 투표/);
  assert.equal(getView(s, 'p0').canExtend, false);
});

test('옵션 정리: 범위 밖 값은 잘라낸다', () => {
  const s = setup(players(5), { voteSec: 5, nightSec: 999, trial: 'false', revealOnDeath: 'true' }, ctx());
  assert.equal(s.options.voteSec, 20);
  assert.equal(s.options.nightSec, 120);
  assert.equal(s.options.trial, false);
  assert.equal(s.options.revealOnDeath, true);
});

test('오래 아무도 안 죽으면 기권 불가', () => {
  let s = setup(players(6), {}, ctx());
  let t = 1e12;
  const next = () => (s = onTimer(s, ctx((t += 1e9))));
  next(); // 1일차 토론
  for (let day = 1; day <= 3; day++) {
    assert.equal(s.phase, 'discussion');
    next(); // 투표
    assert.equal(getView(s, 'p0').abstainBlocked, false);
    next(); // 결과 (아무도 안 죽음)
    next(); // 밤
    next(); // 아침 (아무도 안 죽음)
    next(); // 다음 날 토론
  }
  assert.equal(s.day, 4);
  next(); // 4일차 투표
  assert.equal(getView(s, 'p0').abstainBlocked, true);
  assert.throws(() => onAction(s, 'p0', { type: 'vote', target: null }, ctx(t)), /기권할 수 없습니다/);
});

// ---------- 비밀 정보 ----------

test('밤 화면: 모든 생존자가 고를 수 있고, 남의 선택은 안 보인다', () => {
  let s = toNight(setup(players(7), {}, ctx()));
  const cit = byRole(s, 'citizen');
  const [m] = byRole(s, 'mafia');
  s = onAction(s, cit[0], { type: 'night', target: m }, ctx(4e12));
  assert.equal(getView(s, cit[0]).myNightTarget, m);
  assert.equal(getView(s, cit[1]).myNightTarget, null);
  assert.equal(getView(s, cit[1]).mafiaPicks, undefined);
  assert.equal(getView(s, cit[0]).history, null);
});

// ---------- 자동 대전: 무작위로 끝까지 ----------

function playRandom(n, seed, options = {}) {
  let rng = ctx(0, seed).random;
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  let s = setup(players(n), options, ctx(0, seed));
  let t = 1;
  for (let step = 0; step < 5000 && s.phase !== 'ended'; step++) {
    // 비밀 정보 검사: 끝나기 전, 산 시민은 자기 역할만 본다
    for (const p of s.players) {
      const v = getView(s, p.id);
      if (p.alive && p.role !== 'mafia' && !s.options.revealOnDeath) {
        assert.equal(v.players.filter((x) => x.role).length, 1);
      }
      if (p.role !== 'mafia') assert.equal(v.mafiaPicks, undefined);
      assert.equal(v.history, null);
    }
    const alive = s.players.filter((p) => p.alive);
    const actor = pick(alive);
    const others = alive.filter((p) => p.id !== actor.id);
    const tryAct = (a) => {
      try {
        s = onAction(s, actor.id, a, ctx(t));
      } catch (e) {
        if (e.name !== 'GameError' && !(e.constructor?.name === 'GameError')) throw e;
      }
    };
    const r = rng();
    if (r < 0.15) s = onTimer(s, ctx((t += 1000)));
    else if (s.phase === 'vote') tryAct({ type: 'vote', target: rng() < 0.15 ? null : pick(alive).id });
    else if (s.phase === 'defense') tryAct({ type: 'endDefense' });
    else if (s.phase === 'verdict') tryAct({ type: 'verdict', agree: rng() < 0.6 });
    else if (s.phase === 'night') tryAct({ type: 'night', target: pick(others.length ? others : alive).id });
    else if (s.phase === 'discussion') tryAct(pick([{ type: 'skip' }, { type: 'extend' }, { type: 'chat', text: 'hi' }]));
    else tryAct({ type: 'skip' });
  }
  return s;
}

test('자동 대전: 4~12명, 옵션 조합별로 모든 판이 끝난다', () => {
  const combos = [{}, { trial: false }, { revealOnDeath: true, doctorNoRepeat: true }, { doctor: false, police: false }];
  let games = 0;
  for (let n = 4; n <= 12; n++) {
    for (const opt of combos) {
      for (let seed = 1; seed <= 25; seed++) {
        const s = playRandom(n, seed * 7919 + n, opt);
        assert.equal(s.phase, 'ended', `n=${n} seed=${seed} ${JSON.stringify(opt)}`);
        const r = isOver(s);
        assert.ok(r.winners.length > 0);
        assert.ok(getView(s, 'p0').history.length >= 1);
        games++;
      }
    }
  }
  assert.equal(games, 9 * 4 * 25);
});

test('게임 중 방장이 30초 넘게 끊기면 방장을 넘긴다', async () => {
  const { Room } = await import('../src/rooms/Room.js');
  const room = new Room({ code: 'HOST', defaultModeId: 'classic' });
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push(room.join({ token: `token-${i}-xxxx`, nickname: `p${i}`, newId: `id${i}` }).id);
  room.start(ids[0]);
  room.disconnect(ids[0]);
  const at = room.players[0].lastSeen;
  assert.equal(room.passHostIfAway(at + 10_000), false);
  assert.equal(room.hostId, ids[0]);
  assert.equal(room.passHostIfAway(at + 31_000), true);
  assert.equal(room.hostId, ids[1]);
  room.game.stop();
});
