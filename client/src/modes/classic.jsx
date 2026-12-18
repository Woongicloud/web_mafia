import { useState } from 'react';
import Countdown from '../components/Countdown.jsx';
import './classic.css';

const ROLE_LABEL = { mafia: '마피아', doctor: '의사', police: '경찰', citizen: '시민' };

const PHASE_LABEL = {
  roleReveal: '역할 확인',
  discussion: '낮 · 토론',
  vote: '낮 · 투표',
  dayResult: '투표 결과',
  night: '밤',
  nightResult: '아침',
  ended: '게임 종료',
};

const NIGHT_VERB = { mafia: '제거할 사람', doctor: '살릴 사람', police: '조사할 사람' };

export default function ClassicMafia({ view, sendAction }) {
  const [text, setText] = useState('');
  const { phase, me, players } = view;
  const isNight = phase === 'night' || phase === 'nightResult';
  const alive = players.filter((p) => p.alive);
  const lastLogs = view.log.slice(-4);

  const send = (action) => sendAction(action);

  const submitChat = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    send({ type: 'chat', text });
    setText('');
  };

  const canChat =
    phase !== 'ended' && (!me.alive || !isNight || (phase === 'night' && me.role === 'mafia'));
  const chatHint = !me.alive
    ? '죽은 사람끼리 대화'
    : phase === 'night'
      ? '마피아끼리 대화'
      : '모두에게';

  return (
    <div className={`classic ${isNight ? 'classic--night' : 'classic--day'}`}>
      <header className="classic__header">
        <div>
          <div className="classic__phase">
            {view.day > 0 && `${view.day}일차 · `}
            {PHASE_LABEL[phase]}
          </div>
          {view.phaseEndsAt && <Countdown endsAt={view.phaseEndsAt} />}
        </div>
        <div className={`classic__role classic__role--${me.role}`}>
          {me.alive ? '' : '👻 '}
          {me.roleName}
        </div>
      </header>

      {phase === 'roleReveal' && (
        <section className="classic__card">
          <h2>당신은 {me.roleName}입니다</h2>
          <p>{me.roleDesc}</p>
          {me.role === 'mafia' && (
            <p>
              동료 마피아:{' '}
              {players
                .filter((p) => p.role === 'mafia' && p.id !== me.id)
                .map((p) => p.name)
                .join(', ') || '없음'}
            </p>
          )}
          <button onClick={() => send({ type: 'skip' })}>확인했어요 ({view.skips}/{alive.length})</button>
        </section>
      )}

      <section className="classic__log">
        {lastLogs.map((l, i) => (
          <div key={i} className={l.to !== 'all' ? 'classic__log--secret' : ''}>
            {l.text}
          </div>
        ))}
      </section>

      {phase === 'discussion' && view.voteProposer && (
        <div className="classic__proposal">
          <span>
            🗳 <b>{view.voteProposer}</b>님이 바로 투표를 제안했어요 ({view.skips}/{view.skipNeeded})
          </span>
          {me.alive && (
            <button disabled={view.iSkipped} onClick={() => send({ type: 'skip' })}>
              {view.iSkipped ? '동의함' : '동의'}
            </button>
          )}
        </div>
      )}

      {phase === 'discussion' && me.alive && (
        <div className="classic__row">
          <button
            className="classic__wide"
            disabled={!view.canExtend}
            onClick={() => send({ type: 'extend' })}
          >
            {view.canExtend ? `⏱ 토론 연장 +${view.extendSec}초` : '연장 카드 사용함'}
          </button>
          {!view.voteProposer && (
            <button className="classic__wide" onClick={() => send({ type: 'skip' })}>
              🗳 바로 투표 제안
            </button>
          )}
        </div>
      )}

      {phase === 'vote' && (
        <p className="classic__hint">
          {me.alive ? '처형할 사람을 고르세요.' : '투표가 진행 중입니다.'} ({view.votedCount}/{alive.length})
        </p>
      )}
      {phase === 'night' && me.alive && (
        <p className="classic__hint">
          {NIGHT_VERB[me.role] ? `${NIGHT_VERB[me.role]}을 고르세요.` : '눈을 감고 아침을 기다리세요… 😴'}
        </p>
      )}

      <ul className="classic__players">
        {players.map((p) => {
          let action = null;
          let selected = false;
          if (me.alive && p.alive) {
            if (phase === 'vote') {
              action = { type: 'vote', target: p.id };
              selected = view.myVote === p.id;
            } else if (phase === 'night' && NIGHT_VERB[me.role]) {
              const blocked =
                (me.role === 'mafia' && p.role === 'mafia') || (me.role === 'police' && p.id === me.id);
              if (!blocked) action = { type: 'night', target: p.id };
              selected = view.myNightTarget === p.id;
            }
          }
          const mafiaPickers =
            view.mafiaPicks &&
            Object.entries(view.mafiaPicks)
              .filter(([, t]) => t === p.id)
              .map(([m]) => players.find((x) => x.id === m)?.name);
          const tally = view.lastVote?.tally?.[p.id];
          const checked = view.investigations?.filter((r) => r.target === p.id).at(-1);
          return (
            <li key={p.id}>
              <button
                className={[
                  'classic__player',
                  !p.alive && 'classic__player--dead',
                  selected && 'classic__player--selected',
                ]
                  .filter(Boolean)
                  .join(' ')}
                disabled={!action}
                onClick={() => action && send(action)}
              >
                <span className="classic__name">
                  {p.name}
                  {p.id === me.id && ' (나)'}
                </span>
                <span className="classic__tags">
                  {p.role && p.id !== me.id && <em>{ROLE_LABEL[p.role]}</em>}
                  {checked && <em>{checked.isMafia ? '🔴 마피아' : '🟢 시민'}</em>}
                  {mafiaPickers?.length > 0 && <em>🔪 {mafiaPickers.join(', ')}</em>}
                  {tally && <em>{tally}표</em>}
                  {!p.alive && <em>사망</em>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {phase === 'vote' && me.alive && (
        <button
          className={`classic__wide ${view.myVote === null ? 'classic__player--selected' : ''}`}
          onClick={() => send({ type: 'vote', target: null })}
        >
          기권
        </button>
      )}

      <section className="classic__chat">
        <div className="classic__messages">
          {view.chat.slice(-30).map((c, i) => (
            <div key={i} className={`classic__msg classic__msg--${c.channel}`}>
              <b>{c.name}</b> {c.text}
            </div>
          ))}
        </div>
        {canChat && (
          <form onSubmit={submitChat}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={chatHint} maxLength={300} />
            <button type="submit">보내기</button>
          </form>
        )}
      </section>
    </div>
  );
}
