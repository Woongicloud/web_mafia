import { GameError } from '../engine/GameError.js';

/**
 * 데모 모드: 엔진 인터페이스 예시용 아주 작은 게임.
 * 한 명이 몰래 "범인"이 되고, 토론 시간이 끝나면 모두 투표한다.
 * 최다 득표자가 범인이면 시민 승리, 아니면 범인 승리.
 * 비밀 정보, 타이머, 투표, 결과 판정을 모두 보여 주므로 새 모드를 만들 때 참고하면 된다.
 */
export default {
  id: 'demo',
  name: '연습: 범인 찾기',
  description: '한 명만 범인. 토론 후 투표로 범인을 찾으면 시민 승리. 엔진 테스트용 데모.',
  minPlayers: 3,
  maxPlayers: 20,
  defaultOptions: { discussionSeconds: 120, voteSeconds: 30 },

  setup(players, options, ctx) {
    const culprit = ctx.shuffle(players)[0].id;
    return {
      players: players.map((p) => p.id),
      roles: Object.fromEntries(players.map((p) => [p.id, p.id === culprit ? 'culprit' : 'citizen'])),
      options,
      phase: 'discussion',
      phaseEndsAt: ctx.now + options.discussionSeconds * 1000,
      votes: {},
      outcome: null,
    };
  },

  onAction(state, playerId, action, ctx) {
    switch (action.type) {
      case 'skipDiscussion': // 모두 준비되면 아무나 투표로 넘길 수 있다
        if (state.phase !== 'discussion') throw new GameError('지금은 토론 시간이 아닙니다.');
        return startVote(state, ctx);
      case 'vote': {
        if (state.phase !== 'vote') throw new GameError('지금은 투표 시간이 아닙니다.');
        if (!state.players.includes(action.targetId)) throw new GameError('없는 플레이어입니다.');
        const next = { ...state, votes: { ...state.votes, [playerId]: action.targetId } };
        return Object.keys(next.votes).length === state.players.length ? resolveVote(next) : next;
      }
      default:
        throw new GameError(`알 수 없는 행동: ${action.type}`);
    }
  },

  onTimer(state, ctx) {
    if (state.phase === 'discussion') return startVote(state, ctx);
    if (state.phase === 'vote') return resolveVote(state);
    return state;
  },

  getView(state, playerId) {
    const ended = state.phase === 'ended';
    return {
      phase: state.phase,
      phaseEndsAt: state.phaseEndsAt,
      myRole: state.roles[playerId] ?? null,
      myVote: state.votes[playerId] ?? null,
      votedCount: Object.keys(state.votes).length,
      // 끝나기 전엔 누가 누구를 찍었는지, 누가 범인인지 숨긴다
      votes: ended ? state.votes : null,
      roles: ended ? state.roles : null,
      outcome: state.outcome,
    };
  },

  isOver(state) {
    if (state.phase !== 'ended') return null;
    const culprit = state.players.find((id) => state.roles[id] === 'culprit');
    const citizensWin = state.outcome.accusedId === culprit;
    return {
      winners: state.players.filter((id) => (state.roles[id] === 'citizen') === citizensWin),
      winnerLabel: citizensWin ? '시민' : '범인',
      reason: state.outcome.accusedId
        ? citizensWin ? '범인을 찾아냈습니다!' : '엉뚱한 사람을 지목했습니다.'
        : '표가 갈려 아무도 지목되지 않았습니다.',
    };
  },
};

function startVote(state, ctx) {
  return { ...state, phase: 'vote', phaseEndsAt: ctx.now + state.options.voteSeconds * 1000, votes: {} };
}

function resolveVote(state) {
  const tally = {};
  for (const target of Object.values(state.votes)) tally[target] = (tally[target] || 0) + 1;
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter((id) => tally[id] === max);
  return {
    ...state,
    phase: 'ended',
    phaseEndsAt: null,
    outcome: { tally, accusedId: top.length === 1 ? top[0] : null },
  };
}
