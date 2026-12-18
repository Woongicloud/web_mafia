// 일반 마피아 모드
// 사회자 없이 자동으로 진행되는 순수 로직. 소켓/React 의존성 없음.
// 모든 함수는 상태(state)를 직접 바꾸지 않고 새 상태를 돌려준다.
// 시간과 난수는 ctx({ now, random })로 받는다.
//
// 한 판의 흐름:
//   역할 확인 → [낮 토론 → 지목 투표 → (최후 변론 → 찬반 투표) → 처형 결과 → 밤 → 아침 결과] 반복
//   처형 결과와 아침 결과 직후에만 승리 조건을 확인한다.

import { GameError } from '../engine/GameError.js';

export const ROLES = {
  mafia: { name: '마피아', team: 'mafia', desc: '밤마다 동료 마피아와 함께 한 명을 지목해 제거합니다.' },
  doctor: { name: '의사', team: 'citizen', desc: '밤마다 한 명을 골라 마피아의 공격에서 살립니다. 자신도 고를 수 있습니다.' },
  police: { name: '경찰', team: 'citizen', desc: '밤마다 한 명을 조사해 마피아인지 알아냅니다.' },
  citizen: { name: '시민', team: 'citizen', desc: '토론과 투표로 마피아를 찾아내세요. 밤에는 의심 가는 사람을 표시합니다.' },
};

export const DEFAULT_OPTIONS = {
  // 초 단위
  roleRevealSec: 15,
  discussionSec: 180,
  voteSec: 45,
  defenseSec: 30,
  verdictSec: 20,
  nightSec: 45,
  resultSec: 8,
  // 토론 연장 카드: 1인 1회, 이만큼 늘어남
  extendCard: true,
  extendSec: 60,
  // 토론 중 바로 투표 제안 (생존자 과반 동의)
  earlyVote: true,
  // 지목 투표 뒤 최후 변론 + 찬반 투표
  trial: true,
  // null 이면 인원수에 맞춰 자동 결정
  mafiaCount: null,
  doctor: true,
  police: true,
  // 의사가 같은 사람을 이틀 연속 살릴 수 없음
  doctorNoRepeat: false,
  // 죽은 사람(처형, 밤 사망)의 직업을 바로 공개
  revealOnDeath: false,
  // 죽은 사람이 모든 역할을 볼 수 있는지
  deadSeeRoles: true,
};

// 이 날수 동안 아무도 죽지 않으면 다음 지목 투표에서 기권을 막는다
export const STALL_DAYS = 3;

export function defaultMafiaCount(n) {
  if (n <= 5) return 1;
  if (n <= 8) return 2;
  return 3;
}

function defaultCtx() {
  return { now: Date.now(), random: Math.random };
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function clone(s) {
  return structuredClone(s);
}

export function alivePlayers(state) {
  return state.players.filter((p) => p.alive);
}

function player(state, id) {
  return state.players.find((p) => p.id === id);
}

function addLog(state, text, to = 'all') {
  state.log.push({ day: state.day, phase: state.phase, text, to });
}

function roleSuffix(state, p) {
  return state.options.revealOnDeath ? ` (직업: ${ROLES[p.role].name})` : '';
}

function kill(state, p) {
  p.alive = false;
  p.diedDay = state.day;
  state.lastDeathDay = state.day;
}

const PHASE_SEC = {
  roleReveal: 'roleRevealSec',
  discussion: 'discussionSec',
  vote: 'voteSec',
  defense: 'defenseSec',
  verdict: 'verdictSec',
  night: 'nightSec',
  dayResult: 'resultSec',
  nightResult: 'resultSec',
};

function enterPhase(state, phase, now) {
  state.phase = phase;
  const key = PHASE_SEC[phase];
  const sec = key ? state.options[key] : null;
  state.phaseEndsAt = sec == null ? null : now + sec * 1000;
  state.skips = [];
  if (phase === 'vote') state.votes = {};
  if (phase === 'verdict') state.trial.ballots = {};
  if (phase === 'night') {
    state.night = { mafiaVotes: {}, mafiaOrder: [], heal: null, investigate: null, suspects: {} };
  }
}

/** 오늘 기록 (게임 종료 화면용). 없으면 만든다. */
function today(state) {
  let h = state.history.find((x) => x.day === state.day);
  if (!h) {
    h = { day: state.day, votes: null, executed: null, verdict: null, night: null };
    state.history.push(h);
  }
  return h;
}

/** 방장이 고른 옵션을 안전한 값으로 정리 */
export function normalizeOptions(options = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const int = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
  const clamp = (v, lo, hi, d, step = 1) => Math.min(hi, Math.max(lo, Math.round(int(v, d) / step) * step));
  const bool = (v, d) => (v === undefined || v === null ? d : v !== false && v !== 'false' && v !== 0);
  // 토론 시간: 10초 단위, 1분~10분
  o.discussionSec = clamp(o.discussionSec, 60, 600, 180, 10);
  o.voteSec = clamp(o.voteSec, 20, 120, 45, 5);
  o.nightSec = clamp(o.nightSec, 20, 120, 45, 5);
  o.defenseSec = clamp(o.defenseSec, 10, 120, 30, 5);
  o.verdictSec = clamp(o.verdictSec, 10, 60, 20, 5);
  o.roleRevealSec = clamp(o.roleRevealSec, 5, 60, 15);
  o.resultSec = clamp(o.resultSec, 3, 30, 8);
  o.extendSec = clamp(o.extendSec, 10, 180, 60, 10);
  o.mafiaCount =
    o.mafiaCount === null || o.mafiaCount === '' || o.mafiaCount === 'auto' ? null : Math.max(1, int(o.mafiaCount, 1));
  for (const k of ['doctor', 'police', 'extendCard', 'earlyVote', 'trial', 'doctorNoRepeat', 'revealOnDeath', 'deadSeeRoles']) {
    o[k] = bool(o[k], DEFAULT_OPTIONS[k]);
  }
  return o;
}

/**
 * players: [{ id, nickname }] (자리 순서)
 * 반환: 새 게임 상태
 */
export function setup(players, options = {}, ctx = defaultCtx()) {
  const now = ctx.now;
  const rng = ctx.random;
  const opts = normalizeOptions(options);
  const n = players.length;
  if (n < 4) throw new GameError('일반 마피아는 최소 4명이 필요합니다.');
  const mafiaCount = opts.mafiaCount ?? defaultMafiaCount(n);
  const roles = [];
  for (let i = 0; i < mafiaCount; i++) roles.push('mafia');
  if (opts.doctor) roles.push('doctor');
  if (opts.police) roles.push('police');
  if (mafiaCount * 2 >= n) {
    throw new GameError(`${n}명이면 마피아는 최대 ${Math.ceil(n / 2) - 1}명까지 가능합니다.`);
  }
  if (roles.length > n) throw new GameError('인원에 비해 특수 직업이 너무 많습니다.');
  while (roles.length < n) roles.push('citizen');
  const dealt = shuffle(roles, rng);

  const state = {
    mode: 'classic',
    options: opts,
    players: players.map((p, i) => ({ id: p.id, name: p.nickname ?? p.name, role: dealt[i], alive: true, diedDay: null })),
    day: 0,
    phase: 'roleReveal',
    phaseEndsAt: null,
    votes: {},
    skips: [],
    trial: null, // { accused, ballots: { voterId: true|false } }
    night: null,
    investigations: {}, // 경찰 id -> [{ target, isMafia, day }]
    lastHeal: null, // 의사가 지난밤 살린 사람 (연속 보호 금지용)
    extendUsed: [], // 토론 연장 카드를 쓴 사람 (게임당 1회)
    lastNight: null, // { killed: id|null, saved: bool }
    lastVote: null, // { votes, tally, top, executed, verdict }
    lastDeathDay: 0,
    history: [], // 날짜별 기록 (게임 종료 후 공개)
    chat: [],
    log: [],
    winner: null,
  };
  enterPhase(state, 'roleReveal', now);
  addLog(state, '게임이 시작되었습니다. 자신의 역할을 확인하세요.');
  return state;
}

export function checkWinner(state) {
  const alive = alivePlayers(state);
  const mafia = alive.filter((p) => ROLES[p.role].team === 'mafia').length;
  const others = alive.length - mafia;
  if (mafia === 0) return 'citizen';
  if (mafia >= others) return 'mafia';
  return null;
}

function finishIfOver(state) {
  const w = checkWinner(state);
  if (!w) return false;
  state.winner = w;
  state.phase = 'ended';
  state.phaseEndsAt = null;
  addLog(state, w === 'mafia' ? '마피아가 승리했습니다!' : '시민이 승리했습니다!');
  return true;
}

/** 지금 지목 투표에서 기권을 막는지 (오래 아무도 안 죽었을 때) */
export function abstainBlocked(state) {
  return state.day - state.lastDeathDay > STALL_DAYS;
}

// ---------- 단계별 처리 ----------

function tallyVotes(votes) {
  const tally = {};
  for (const target of Object.values(votes)) {
    if (target) tally[target] = (tally[target] || 0) + 1;
  }
  const entries = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  let top = null;
  // 최다 득표자가 한 명일 때만 지목, 동률이거나 아무도 표가 없으면 없음
  if (entries.length && (entries.length === 1 || entries[0][1] > entries[1][1])) top = entries[0][0];
  return { tally, top };
}

function resolveVote(state, now) {
  const { tally, top } = tallyVotes(state.votes);
  state.lastVote = { votes: { ...state.votes }, tally, top, executed: null, verdict: null };
  today(state).votes = { ...state.votes };
  if (!top) {
    addLog(state, '최다 득표자가 없어(동률 또는 기권) 아무도 처형되지 않았습니다.');
    enterPhase(state, 'dayResult', now);
    return;
  }
  const p = player(state, top);
  if (state.options.trial) {
    state.trial = { accused: top, ballots: {} };
    addLog(state, `${p.name}님이 최다 득표로 지목되었습니다. 최후 변론을 들어 보세요.`);
    enterPhase(state, 'defense', now);
    return;
  }
  execute(state, p);
  enterPhase(state, 'dayResult', now);
}

function execute(state, p) {
  kill(state, p);
  state.lastVote.executed = p.id;
  today(state).executed = p.id;
  addLog(state, `${p.name}님이 투표로 처형되었습니다.${roleSuffix(state, p)}`);
}

/** 찬반 투표권자: 지목된 사람을 뺀 생존자 */
function verdictVoters(state) {
  return alivePlayers(state).filter((p) => p.id !== state.trial.accused);
}

function resolveVerdict(state, now) {
  const { accused, ballots } = state.trial;
  const voters = verdictVoters(state);
  const yes = voters.filter((p) => ballots[p.id] === true).map((p) => p.id);
  const no = voters.filter((p) => ballots[p.id] === false).map((p) => p.id);
  const passed = yes.length > voters.length / 2;
  state.lastVote.verdict = { yes, no, passed };
  today(state).verdict = { accused, yes, no, passed };
  const p = player(state, accused);
  if (passed) execute(state, p);
  else addLog(state, `찬성 ${yes.length}, 반대 ${no.length}. ${p.name}님은 살아남았습니다.`);
  state.trial = null;
  enterPhase(state, 'dayResult', now);
}

function mafiaTarget(state) {
  // 살아있는 마피아들의 지목 중 최다 득표, 동률이면 가장 최근 지목
  const aliveMafia = alivePlayers(state).filter((p) => p.role === 'mafia').map((p) => p.id);
  const picks = state.night.mafiaVotes;
  const count = {};
  let last = null;
  for (const m of aliveMafia) {
    const t = picks[m];
    if (!t) continue;
    count[t] = (count[t] || 0) + 1;
  }
  for (const t of state.night.mafiaOrder) if (count[t]) last = t;
  let best = null;
  for (const [t, c] of Object.entries(count)) {
    if (!best || c > count[best] || (c === count[best] && t === last)) best = t;
  }
  return best;
}

function resolveNight(state, now) {
  const n = state.night;
  const target = mafiaTarget(state);
  // 결과는 밤이 시작될 때 기준: 조사는 대상이 이번 밤 죽어도 나온다
  const inv = n.investigate;
  let killed = null;
  let saved = false;
  if (target) {
    if (n.heal === target) saved = true;
    else killed = target;
  }
  today(state).night = {
    mafia: { ...n.mafiaVotes },
    target,
    heal: n.heal,
    investigate: inv ? inv.target : null,
    suspects: { ...n.suspects },
    killed,
    saved,
  };
  if (killed) {
    const p = player(state, killed);
    kill(state, p);
    addLog(state, `밤사이 ${p.name}님이 마피아에게 살해당했습니다.${roleSuffix(state, p)}`);
  } else if (saved) {
    addLog(state, '마피아의 공격이 있었지만 의사가 살려냈습니다.');
  } else {
    addLog(state, '조용한 밤이 지나갔습니다.');
  }
  if (inv) {
    const t = player(state, inv.target);
    const isMafia = t.role === 'mafia';
    (state.investigations[inv.by] ||= []).push({ target: t.id, isMafia, day: state.day });
    addLog(state, `조사 결과: ${t.name}님은 마피아${isMafia ? '입니다' : '가 아닙니다'}.`, inv.by);
  }
  state.lastHeal = n.heal;
  state.lastNight = { killed, saved };
  state.night = null;
  enterPhase(state, 'nightResult', now);
}

function startDay(state, now) {
  state.day += 1;
  enterPhase(state, 'discussion', now);
  addLog(state, `${state.day}일차 낮이 밝았습니다. 토론을 시작하세요.`);
}

function startVote(state, now) {
  enterPhase(state, 'vote', now);
  addLog(
    state,
    abstainBlocked(state)
      ? `${STALL_DAYS}일 동안 아무도 죽지 않아 이번 투표는 기권할 수 없습니다.`
      : '투표 시간입니다. 처형할 사람을 고르세요.',
  );
}

function startNight(state, now) {
  enterPhase(state, 'night', now);
  addLog(state, `${state.day}일차 밤이 되었습니다. 각자 폰에서 대상을 고르세요.`);
}

// 밤에 살아있는 모두가 골랐는지 (시민도 의심 표시를 하므로 모두가 누른다)
function nightDone(state) {
  const n = state.night;
  for (const p of alivePlayers(state)) {
    if (p.role === 'mafia' && !n.mafiaVotes[p.id]) return false;
    if (p.role === 'doctor' && !n.heal) return false;
    if (p.role === 'police' && !n.investigate) return false;
    if (p.role === 'citizen' && !n.suspects[p.id]) return false;
  }
  return true;
}

/** 다음 단계로 진행 (타이머 만료 또는 조기 종료 조건) */
function advance(state, now) {
  switch (state.phase) {
    case 'roleReveal':
      startDay(state, now);
      break;
    case 'discussion':
      startVote(state, now);
      break;
    case 'vote':
      resolveVote(state, now);
      break;
    case 'defense':
      enterPhase(state, 'verdict', now);
      addLog(state, `${player(state, state.trial.accused).name}님을 처형할지 찬반 투표를 합니다.`);
      break;
    case 'verdict':
      resolveVerdict(state, now);
      break;
    case 'dayResult':
      if (!finishIfOver(state)) startNight(state, now);
      break;
    case 'night':
      resolveNight(state, now);
      break;
    case 'nightResult':
      if (!finishIfOver(state)) startDay(state, now);
      break;
    default:
      break;
  }
}

/** 단계 시간이 끝나면 다음 단계로 */
export function onTimer(state, ctx = defaultCtx()) {
  const now = ctx.now;
  // 서버가 phaseEndsAt 이 지났을 때(또는 테스트에서 fireTimer 로) 부른다.
  if (state.phase === 'ended' || state.phaseEndsAt == null) return state;
  const s = clone(state);
  // 시간 안에 안 찍은 사람은 기권으로 친다 (기권 불가인 날에도 마찬가지)
  advance(s, now);
  return s;
}

/**
 * action 종류:
 *  { type: 'skip' }                    역할 확인 단계에선 '확인', 토론에선 바로 투표 제안/동의
 *  { type: 'extend' }                  토론 연장 카드 (1인 1회)
 *  { type: 'vote', target: id|null }   지목 투표 (null = 기권)
 *  { type: 'endDefense' }              최후 변론 끝 (지목된 사람만)
 *  { type: 'verdict', agree: bool }    처형 찬반
 *  { type: 'night', target: id }       밤 선택 (마피아 지목, 의사 보호, 경찰 조사, 시민 의심 표시)
 *  { type: 'chat', text }              채팅 (밤에는 마피아끼리만, 죽은 사람은 죽은 사람끼리)
 * 잘못된 행동이면 GameError 를 던진다.
 */
export function onAction(state, playerId, action, ctx = defaultCtx()) {
  const now = ctx.now;
  const s = clone(state);
  const me = player(s, playerId);
  if (!me) throw new GameError('게임 참가자가 아닙니다.');
  if (s.phase === 'ended') throw new GameError('게임이 끝났습니다.');

  if (action.type === 'chat') {
    const text = String(action.text || '').trim().slice(0, 300);
    if (!text) return state;
    let channel;
    if (!me.alive) channel = 'dead';
    else if (s.phase === 'night') {
      if (me.role !== 'mafia') throw new GameError('밤에는 대화할 수 없습니다.');
      channel = 'mafia';
    } else channel = 'all';
    s.chat.push({ from: me.id, name: me.name, text, channel, day: s.day, at: now });
    return s;
  }

  if (!me.alive) throw new GameError('죽은 사람은 행동할 수 없습니다.');

  const isAliveTarget = (id) => {
    const t = player(s, id);
    return t && t.alive;
  };

  switch (action.type) {
    case 'skip': {
      if (s.phase === 'roleReveal') {
        if (!s.skips.includes(me.id)) s.skips.push(me.id);
        if (s.skips.length >= alivePlayers(s).length) advance(s, now);
        return s;
      }
      if (s.phase !== 'discussion') throw new GameError('지금은 넘길 수 없습니다.');
      if (!s.options.earlyVote) throw new GameError('이 방은 바로 투표 제안을 쓰지 않습니다.');
      if (s.skips.includes(me.id)) return s;
      if (s.skips.length === 0) {
        addLog(s, `${me.name}님이 바로 투표하자고 제안했습니다. 과반이 동의하면 투표로 넘어갑니다.`);
      }
      s.skips.push(me.id);
      if (s.skips.length > alivePlayers(s).length / 2) {
        addLog(s, '과반이 동의해 바로 투표로 넘어갑니다.');
        advance(s, now);
      }
      return s;
    }
    case 'extend': {
      if (s.phase !== 'discussion') throw new GameError('토론 시간에만 연장할 수 있습니다.');
      if (!s.options.extendCard) throw new GameError('이 방은 연장 카드를 쓰지 않습니다.');
      if (s.extendUsed.includes(me.id)) throw new GameError('연장 카드는 한 게임에 한 번만 쓸 수 있습니다.');
      s.extendUsed.push(me.id);
      s.phaseEndsAt = Math.max(s.phaseEndsAt ?? now, now) + s.options.extendSec * 1000;
      addLog(s, `${me.name}님이 토론 연장 카드를 사용했습니다. (+${s.options.extendSec}초)`);
      return s;
    }
    case 'vote': {
      if (s.phase !== 'vote') throw new GameError('지금은 투표 시간이 아닙니다.');
      const target = action.target ?? null;
      if (target === null && abstainBlocked(s)) throw new GameError('이번 투표는 기권할 수 없습니다.');
      if (target !== null && !isAliveTarget(target)) throw new GameError('살아있는 사람에게만 투표할 수 있습니다.');
      s.votes[me.id] = target;
      if (alivePlayers(s).every((p) => p.id in s.votes)) advance(s, now);
      return s;
    }
    case 'endDefense': {
      if (s.phase !== 'defense') throw new GameError('지금은 최후 변론 시간이 아닙니다.');
      if (s.trial.accused !== me.id) throw new GameError('지목된 사람만 변론을 끝낼 수 있습니다.');
      advance(s, now);
      return s;
    }
    case 'verdict': {
      if (s.phase !== 'verdict') throw new GameError('지금은 찬반 투표 시간이 아닙니다.');
      if (s.trial.accused === me.id) throw new GameError('지목된 사람은 찬반 투표를 하지 않습니다.');
      s.trial.ballots[me.id] = !!action.agree;
      if (verdictVoters(s).every((p) => p.id in s.trial.ballots)) advance(s, now);
      return s;
    }
    case 'night': {
      if (s.phase !== 'night') throw new GameError('지금은 밤이 아닙니다.');
      const target = action.target;
      if (!isAliveTarget(target)) throw new GameError('살아있는 사람만 고를 수 있습니다.');
      if (me.role === 'mafia') {
        if (player(s, target).role === 'mafia') throw new GameError('동료 마피아는 고를 수 없습니다.');
        s.night.mafiaVotes[me.id] = target;
        s.night.mafiaOrder.push(target);
      } else if (me.role === 'doctor') {
        if (s.options.doctorNoRepeat && s.lastHeal === target) {
          throw new GameError('같은 사람을 이틀 연속 살릴 수 없습니다.');
        }
        s.night.heal = target;
      } else if (me.role === 'police') {
        if (target === me.id) throw new GameError('자기 자신은 조사할 수 없습니다.');
        s.night.investigate = { by: me.id, target };
      } else {
        if (target === me.id) throw new GameError('자기 자신은 고를 수 없습니다.');
        s.night.suspects[me.id] = target;
      }
      if (nightDone(s)) advance(s, now);
      return s;
    }
    default:
      throw new GameError('알 수 없는 행동입니다.');
  }
}

/** 한 사람에게 보여줄 화면 정보. 남의 역할 등 비밀은 숨긴다. */
export function getView(state, playerId) {
  const me = player(state, playerId);
  const ended = state.phase === 'ended';
  const seeAll = ended || (me && !me.alive && state.options.deadSeeRoles);
  const iAmMafia = me && me.role === 'mafia';

  const players = state.players.map((p) => {
    let role = null;
    if (seeAll || p.id === playerId) role = p.role;
    else if (iAmMafia && p.role === 'mafia') role = 'mafia';
    else if (!p.alive && state.options.revealOnDeath) role = p.role;
    return { id: p.id, name: p.name, alive: p.alive, role };
  });

  const chat = state.chat.filter((c) => {
    if (seeAll && me && !me.alive) return true;
    if (c.channel === 'all') return true;
    if (c.channel === 'mafia') return iAmMafia || ended;
    if (c.channel === 'dead') return (me && !me.alive) || ended;
    return false;
  });

  const log = state.log.filter((l) => l.to === 'all' || l.to === playerId || ended);
  const o = state.options;
  const trial = state.trial;

  const view = {
    mode: 'classic',
    phase: state.phase,
    phaseEndsAt: state.phaseEndsAt,
    day: state.day,
    players,
    me: me
      ? {
          id: me.id,
          alive: me.alive,
          role: me.role,
          roleName: ROLES[me.role].name,
          roleDesc: ROLES[me.role].desc,
          team: ROLES[me.role].team,
        }
      : null,
    options: {
      extendCard: o.extendCard,
      extendSec: o.extendSec,
      earlyVote: o.earlyVote,
      trial: o.trial,
      revealOnDeath: o.revealOnDeath,
      doctorNoRepeat: o.doctorNoRepeat,
    },
    skips: state.skips.length,
    skipNeeded: Math.floor(alivePlayers(state).length / 2) + 1,
    iSkipped: state.skips.includes(playerId),
    voteProposer: state.phase === 'discussion' && state.skips.length ? player(state, state.skips[0]).name : null,
    canExtend: !!me && me.alive && o.extendCard && !state.extendUsed.includes(me.id),
    extendSec: o.extendSec,
    abstainBlocked: state.phase === 'vote' && abstainBlocked(state),
    votedCount: Object.keys(state.votes).length,
    myVote: state.phase === 'vote' ? state.votes[playerId] : undefined,
    accused: trial ? trial.accused : null,
    verdictCount: trial ? Object.keys(trial.ballots).length : 0,
    verdictNeeded: trial ? verdictVoters(state).length : 0,
    myVerdict: trial ? trial.ballots[playerId] : undefined,
    // 지목 투표 결과(누가 누구를 찍었는지)는 투표가 끝난 뒤 모두에게 공개
    lastVote: ['defense', 'verdict', 'dayResult'].includes(state.phase) || ended ? state.lastVote : null,
    lastNight: state.lastNight,
    investigations: (me && state.investigations[me.id]) || [],
    lastHeal: me && me.role === 'doctor' && o.doctorNoRepeat ? state.lastHeal : null,
    chat,
    log,
    winner: state.winner,
    history: ended ? state.history : null,
  };

  if (state.phase === 'night' && me && me.alive && state.night) {
    const n = state.night;
    if (me.role === 'mafia') {
      view.mafiaPicks = n.mafiaVotes;
      view.myNightTarget = n.mafiaVotes[me.id] ?? null;
    } else if (me.role === 'doctor') view.myNightTarget = n.heal;
    else if (me.role === 'police') view.myNightTarget = n.investigate?.target ?? null;
    else view.myNightTarget = n.suspects[me.id] ?? null;
  }
  return view;
}

export function isOver(state) {
  if (state.phase !== 'ended') return null;
  const winners = state.players.filter((p) => ROLES[p.role].team === state.winner).map((p) => p.id);
  return {
    winners,
    winnerLabel: state.winner === 'mafia' ? '마피아 팀' : '시민 팀',
    reason: state.winner === 'mafia' ? '마피아 수가 시민 수 이상이 되었습니다.' : '마피아가 모두 제거되었습니다.',
  };
}

export default {
  id: 'classic',
  name: '일반 마피아',
  description: '마피아, 의사, 경찰, 시민. 낮에는 토론과 투표, 밤에는 각자 폰으로 능력을 씁니다.',
  minPlayers: 4,
  maxPlayers: 12,
  defaultOptions: DEFAULT_OPTIONS,
  setup,
  onAction,
  onTimer,
  getView,
  isOver,
};
