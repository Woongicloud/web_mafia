// 클래식 마피아 모드
// 사회자 없이 자동으로 진행되는 순수 로직. 소켓/React 의존성 없음.
// 모든 함수는 상태(state)를 직접 바꾸지 않고 새 상태를 돌려준다.
// 시간과 난수는 ctx({ now, random, shuffle })로 받는다.

import { GameError } from '../engine/GameError.js';

export const ROLES = {
  mafia: { name: '마피아', team: 'mafia', desc: '밤마다 동료 마피아와 함께 한 명을 지목해 제거합니다.' },
  doctor: { name: '의사', team: 'citizen', desc: '밤마다 한 명을 골라 마피아의 공격에서 살립니다. 자신도 고를 수 있습니다.' },
  police: { name: '경찰', team: 'citizen', desc: '밤마다 한 명을 조사해 마피아인지 알아냅니다.' },
  citizen: { name: '시민', team: 'citizen', desc: '토론과 투표로 마피아를 찾아내세요.' },
};

export const DEFAULT_OPTIONS = {
  // 초 단위
  roleRevealSec: 15,
  discussionSec: 180,
  voteSec: 45,
  nightSec: 45,
  resultSec: 8,
  // 토론 연장 카드: 1인 1회, 이만큼 늘어남
  extendSec: 60,
  // null 이면 인원수에 맞춰 자동 결정
  mafiaCount: null,
  doctor: true,
  police: true,
  // 죽은 사람이 모든 역할을 볼 수 있는지
  deadSeeRoles: true,
};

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

function enterPhase(state, phase, now) {
  state.phase = phase;
  const sec = {
    roleReveal: state.options.roleRevealSec,
    discussion: state.options.discussionSec,
    vote: state.options.voteSec,
    night: state.options.nightSec,
    dayResult: state.options.resultSec,
    nightResult: state.options.resultSec,
  }[phase];
  state.phaseEndsAt = sec == null ? null : now + sec * 1000;
  state.skips = [];
  state.votes = {};
  if (phase === 'night') {
    state.night = { mafiaVotes: {}, heal: null, investigate: null };
  }
}

/**
 * players: [{ id, nickname }] (자리 순서)
 * 반환: 새 게임 상태
 */
/** 방장이 고른 옵션을 안전한 값으로 정리 */
export function normalizeOptions(options = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const int = (v, d) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
  // 토론 시간: 10초 단위, 1분~10분
  o.discussionSec = Math.min(600, Math.max(60, Math.round(int(o.discussionSec, 180) / 10) * 10));
  o.mafiaCount = o.mafiaCount === null || o.mafiaCount === '' || o.mafiaCount === 'auto' ? null : Math.max(1, int(o.mafiaCount, 1));
  o.doctor = o.doctor !== false && o.doctor !== 'false';
  o.police = o.police !== false && o.police !== 'false';
  return o;
}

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
    players: players.map((p, i) => ({ id: p.id, name: p.nickname ?? p.name, role: dealt[i], alive: true })),
    day: 0,
    phase: 'roleReveal',
    phaseEndsAt: null,
    votes: {},
    skips: [],
    night: null,
    investigations: {}, // 경찰 id -> [{ target, isMafia, day }]
    extendUsed: [], // 토론 연장 카드를 쓴 사람 (게임당 1회)
    lastNight: null, // { killed: id|null, saved: bool }
    lastVote: null, // { executed: id|null, tally: {id: n} }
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

// ---------- 단계별 처리 ----------

function resolveVote(state, now) {
  const tally = {};
  for (const target of Object.values(state.votes)) {
    if (target) tally[target] = (tally[target] || 0) + 1;
  }
  const entries = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  let executed = null;
  // 최다 득표자가 한 명이면 처형, 동률이거나 아무도 표가 없으면 처형 없음
  if (entries.length && (entries.length === 1 || entries[0][1] > entries[1][1])) {
    executed = entries[0][0];
  }
  state.lastVote = { executed, tally };
  if (executed) {
    const p = player(state, executed);
    p.alive = false;
    addLog(state, `${p.name}님이 투표로 처형되었습니다.`);
  } else {
    addLog(state, '최다 득표자가 없어(동률 또는 기권) 아무도 처형되지 않았습니다.');
  }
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
  const order = state.night.mafiaOrder || [];
  for (const t of order) if (count[t]) last = t;
  let best = null;
  for (const [t, c] of Object.entries(count)) {
    if (!best || c > count[best] || (c === count[best] && t === last)) best = t;
  }
  return best;
}

function resolveNight(state, now) {
  const target = mafiaTarget(state);
  const heal = state.night.heal;
  let killed = null;
  let saved = false;
  if (target) {
    if (heal === target) saved = true;
    else killed = target;
  }
  if (killed) {
    const p = player(state, killed);
    p.alive = false;
    addLog(state, `밤사이 ${p.name}님이 마피아에게 살해당했습니다.`);
  } else if (saved) {
    addLog(state, '마피아의 공격이 있었지만 의사가 살려냈습니다.');
  } else {
    addLog(state, '조용한 밤이 지나갔습니다.');
  }
  const inv = state.night.investigate;
  if (inv) {
    const target = player(state, inv.target);
    const isMafia = target.role === 'mafia';
    (state.investigations[inv.by] ||= []).push({ target: target.id, isMafia, day: state.day });
    addLog(state, `조사 결과: ${target.name}님은 마피아${isMafia ? '입니다' : '가 아닙니다'}.`, inv.by);
  }
  state.lastNight = { killed, saved };
  state.night = null;
  enterPhase(state, 'nightResult', now);
}

function startDay(state, now) {
  state.day += 1;
  enterPhase(state, 'discussion', now);
  addLog(state, `${state.day}일차 낮이 밝았습니다. 토론을 시작하세요.`);
}

function startNight(state, now) {
  enterPhase(state, 'night', now);
  addLog(state, `${state.day}일차 밤이 되었습니다. 능력자는 대상을 고르세요.`);
}

// 밤에 행동해야 하는 사람이 모두 행동했는지
function nightDone(state) {
  const alive = alivePlayers(state);
  const n = state.night;
  for (const p of alive) {
    if (p.role === 'mafia' && !n.mafiaVotes[p.id]) return false;
    if (p.role === 'doctor' && !n.heal) return false;
    if (p.role === 'police' && !n.investigate) return false;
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
      enterPhase(state, 'vote', now);
      addLog(state, '투표 시간입니다. 처형할 사람을 고르세요.');
      break;
    case 'vote':
      resolveVote(state, now);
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
  advance(s, now);
  return s;
}

/**
 * action 종류:
 *  { type: 'skip' }                    바로 투표 제안/동의 (생존자 과반이면 투표로). 역할 확인 단계에선 '확인'
 *  { type: 'extend' }                  토론 연장 카드 (1인 1회, 기본 +60초)
 *  { type: 'vote', target: id|null }   투표 (null = 기권)
 *  { type: 'night', target: id }       밤 능력 사용 (역할에 따라 처리)
 *  { type: 'chat', text }              채팅 (밤에는 마피아끼리만, 죽은 사람은 죽은 사람끼리)
 * 잘못된 행동이면 Error 를 던진다.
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
      if (s.phase !== 'discussion' && s.phase !== 'roleReveal') throw new GameError('지금은 넘길 수 없습니다.');
      if (s.skips.includes(me.id)) return s;
      if (s.phase === 'discussion' && s.skips.length === 0) {
        addLog(s, `${me.name}님이 바로 투표하자고 제안했습니다. 과반이 동의하면 투표로 넘어갑니다.`);
      }
      s.skips.push(me.id);
      if (s.phase === 'roleReveal') {
        if (s.skips.length >= alivePlayers(s).length) advance(s, now);
      } else if (s.skips.length > alivePlayers(s).length / 2) {
        addLog(s, '과반이 동의해 바로 투표로 넘어갑니다.');
        advance(s, now);
      }
      return s;
    }
    case 'extend': {
      if (s.phase !== 'discussion') throw new GameError('토론 시간에만 연장할 수 있습니다.');
      if (s.extendUsed.includes(me.id)) throw new GameError('연장 카드는 한 게임에 한 번만 쓸 수 있습니다.');
      s.extendUsed.push(me.id);
      s.phaseEndsAt = Math.max(s.phaseEndsAt ?? now, now) + s.options.extendSec * 1000;
      addLog(s, `${me.name}님이 토론 연장 카드를 사용했습니다. (+${s.options.extendSec}초)`);
      return s;
    }
    case 'vote': {
      if (s.phase !== 'vote') throw new GameError('지금은 투표 시간이 아닙니다.');
      const target = action.target ?? null;
      if (target !== null && !isAliveTarget(target)) throw new GameError('살아있는 사람에게만 투표할 수 있습니다.');
      s.votes[me.id] = target;
      if (alivePlayers(s).every((p) => p.id in s.votes)) advance(s, now);
      return s;
    }
    case 'night': {
      if (s.phase !== 'night') throw new GameError('지금은 밤이 아닙니다.');
      const target = action.target;
      if (!isAliveTarget(target)) throw new GameError('살아있는 사람만 고를 수 있습니다.');
      if (me.role === 'mafia') {
        if (player(s, target).role === 'mafia') throw new GameError('동료 마피아는 고를 수 없습니다.');
        s.night.mafiaVotes[me.id] = target;
        (s.night.mafiaOrder ||= []).push(target);
      } else if (me.role === 'doctor') {
        s.night.heal = target;
      } else if (me.role === 'police') {
        if (target === me.id) throw new GameError('자기 자신은 조사할 수 없습니다.');
        s.night.investigate = { by: me.id, target };
      } else {
        throw new GameError('밤에 사용할 능력이 없습니다.');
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
    // 처형/사망한 사람의 역할은 공개하지 않는다(클래식 규칙). 끝나면 모두 공개.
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
    skips: state.skips.length,
    skipNeeded: Math.floor(alivePlayers(state).length / 2) + 1,
    iSkipped: state.skips.includes(playerId),
    voteProposer: state.phase === 'discussion' && state.skips.length ? player(state, state.skips[0]).name : null,
    canExtend: !!me && me.alive && !state.extendUsed.includes(me.id),
    extendSec: state.options.extendSec,
    votedCount: Object.keys(state.votes).length,
    myVote: state.votes[playerId],
    lastVote: state.phase === 'dayResult' || state.phase === 'night' || ended ? state.lastVote : null,
    lastNight: state.lastNight,
    investigations: (me && state.investigations[me.id]) || [],
    chat,
    log,
    winner: state.winner,
  };

  if (state.phase === 'night' && me && me.alive && state.night) {
    if (me.role === 'mafia') {
      view.mafiaPicks = state.night.mafiaVotes;
      view.myNightTarget = state.night.mafiaVotes[me.id] ?? null;
    } else if (me.role === 'doctor') view.myNightTarget = state.night.heal;
    else if (me.role === 'police') view.myNightTarget = state.night.investigate?.target ?? null;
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
  description: '마피아, 의사, 경찰, 시민. 낮에는 토론과 투표, 밤에는 능력을 씁니다.',
  minPlayers: 4,
  maxPlayers: 12,
  defaultOptions: DEFAULT_OPTIONS,
  setup,
  onAction,
  onTimer,
  getView,
  isOver,
};
