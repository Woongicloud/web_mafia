import { useEffect, useRef, useState } from 'react';
import Countdown from '../components/Countdown.jsx';
import './classic.css';

const ROLE_LABEL = { mafia: '마피아', doctor: '의사', police: '경찰', citizen: '시민' };

const PHASE_LABEL = {
  roleReveal: '역할 확인',
  discussion: '낮 · 토론',
  vote: '낮 · 지목 투표',
  defense: '낮 · 최후 변론',
  verdict: '낮 · 찬반 투표',
  dayResult: '투표 결과',
  night: '밤',
  nightResult: '아침',
  ended: '게임 종료',
};

// 밤에는 직업과 상관없이 모두 한 명을 고른다 (같은 방에서 누가 능력자인지 티 나지 않게)
const NIGHT_VERB = { mafia: '제거할 사람', doctor: '살릴 사람', police: '조사할 사람', citizen: '의심 가는 사람' };

/** 단계가 바뀌면 짧게 진동 */
function usePhaseBuzz(phase, day) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    try {
      navigator.vibrate?.(phase === 'night' ? [120, 80, 120] : 150);
    } catch {
      /* 진동 미지원 */
    }
  }, [phase, day]);
}

/** 게임 중에는 화면이 꺼지지 않게 요청 (지원하는 브라우저만) */
function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return undefined;
    let lock = null;
    let stopped = false;
    const acquire = async () => {
      try {
        if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
      } catch {
        /* 거절되면 그냥 둔다 */
      }
    };
    const onVisible = () => !stopped && document.visibilityState === 'visible' && acquire();
    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release?.().catch(() => {});
    };
  }, [active]);
}

/** 누르고 있는 동안만 보이는 내 직업 */
function HoldToReveal({ me, mafiaMates, big = false }) {
  const [shown, setShown] = useState(false);
  const show = (e) => {
    e.preventDefault();
    setShown(true);
  };
  const hide = () => setShown(false);
  return (
    <button
      type="button"
      className={`classic__hold ${big ? 'classic__hold--big' : ''} ${shown ? `classic__role--${me.role}` : ''}`}
      onPointerDown={show}
      onPointerUp={hide}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onContextMenu={(e) => e.preventDefault()}
    >
      {shown ? (
        <>
          <strong>{me.alive ? '' : '👻 '}{me.roleName}</strong>
          {big && <span className="classic__hold-desc">{me.roleDesc}</span>}
          {big && me.role === 'mafia' && <span className="classic__hold-desc">동료: {mafiaMates || '없음'}</span>}
        </>
      ) : (
        <span>{big ? '꾹 누르고 있으면 내 직업이 보여요' : '내 직업 (꾹)'}</span>
      )}
    </button>
  );
}

function VoteSummary({ lastVote, nameOf }) {
  if (!lastVote) return null;
  const rows = Object.entries(lastVote.votes || {});
  return (
    <section className="classic__card classic__summary">
      <h3>지목 투표</h3>
      <ul>
        {rows.map(([voter, target]) => (
          <li key={voter}>
            {nameOf(voter)} → {target ? nameOf(target) : '기권'}
          </li>
        ))}
      </ul>
      {lastVote.verdict && (
        <p>
          찬반: 찬성 {lastVote.verdict.yes.length} · 반대 {lastVote.verdict.no.length} →{' '}
          <b>{lastVote.verdict.passed ? '처형' : '생존'}</b>
        </p>
      )}
    </section>
  );
}

function History({ history, nameOf }) {
  if (!history?.length) return null;
  const pickList = (obj) =>
    Object.entries(obj || {})
      .map(([a, b]) => `${nameOf(a)}→${nameOf(b)}`)
      .join(', ') || '없음';
  return (
    <section className="classic__card classic__history">
      <h3>게임 기록</h3>
      {history.map((h) => (
        <div key={h.day} className="classic__history-day">
          <h4>{h.day}일차</h4>
          {h.votes && (
            <p>
              <b>낮 투표</b> {Object.entries(h.votes).map(([a, b]) => `${nameOf(a)}→${b ? nameOf(b) : '기권'}`).join(', ') || '없음'}
            </p>
          )}
          {h.verdict && (
            <p>
              <b>찬반</b> {nameOf(h.verdict.accused)}: 찬성 {h.verdict.yes.map(nameOf).join(', ') || '없음'} / 반대{' '}
              {h.verdict.no.map(nameOf).join(', ') || '없음'}
            </p>
          )}
          <p>
            <b>처형</b> {h.executed ? nameOf(h.executed) : '없음'}
          </p>
          {h.night && (
            <>
              <p>
                <b>마피아</b> {pickList(h.night.mafia)} {h.night.saved ? '(의사가 살림)' : h.night.killed ? `→ ${nameOf(h.night.killed)} 사망` : ''}
              </p>
              <p>
                <b>의사</b> {h.night.heal ? nameOf(h.night.heal) : '선택 안 함'} · <b>경찰</b>{' '}
                {h.night.investigate ? nameOf(h.night.investigate) : '선택 안 함'}
              </p>
              <p>
                <b>시민 의심</b> {pickList(h.night.suspects)}
              </p>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

export default function ClassicMafia({ view, sendAction }) {
  const [text, setText] = useState('');
  const { phase, me, players } = view;
  const isNight = phase === 'night' || phase === 'nightResult';
  const alive = players.filter((p) => p.alive);
  const lastLogs = view.log.slice(-4);
  const nameOf = (id) => players.find((p) => p.id === id)?.name ?? '?';
  const opts = view.options || {};
  const iAmAccused = view.accused === me.id;

  usePhaseBuzz(phase, view.day);
  useWakeLock(phase !== 'ended');

  const send = (action) => sendAction(action);

  const submitChat = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    send({ type: 'chat', text });
    setText('');
  };

  const canChat = phase !== 'ended' && (!me.alive || !isNight || (phase === 'night' && me.role === 'mafia'));
  const chatHint = !me.alive ? '죽은 사람끼리 대화' : phase === 'night' ? '마피아끼리 대화' : '모두에게';
  const mafiaMates = players
    .filter((p) => p.role === 'mafia' && p.id !== me.id)
    .map((p) => p.name)
    .join(', ');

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
        {phase === 'ended' ? (
          <div className={`classic__role classic__role--${me.role}`}>{me.roleName}</div>
        ) : (
          phase !== 'roleReveal' && <HoldToReveal me={me} />
        )}
      </header>

      {!me.alive && phase !== 'ended' && (
        <p className="classic__dead-note">👻 관전 중이에요. 토론에서는 말하지 말아 주세요.</p>
      )}

      {phase === 'roleReveal' && (
        <section className="classic__card">
          <HoldToReveal me={me} mafiaMates={mafiaMates} big />
          <button onClick={() => send({ type: 'skip' })} disabled={view.iSkipped}>
            {view.iSkipped ? '확인함' : '확인했어요'} ({view.skips}/{alive.length})
          </button>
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

      {phase === 'discussion' && me.alive && (opts.extendCard || (opts.earlyVote && !view.voteProposer)) && (
        <div className="classic__row">
          {opts.extendCard && (
            <button className="classic__wide" disabled={!view.canExtend} onClick={() => send({ type: 'extend' })}>
              {view.canExtend ? `⏱ 토론 연장 +${view.extendSec}초` : '연장 카드 사용함'}
            </button>
          )}
          {opts.earlyVote && !view.voteProposer && (
            <button className="classic__wide" onClick={() => send({ type: 'skip' })}>
              🗳 바로 투표 제안
            </button>
          )}
        </div>
      )}

      {phase === 'vote' && (
        <p className="classic__hint">
          {me.alive ? '처형 후보를 고르세요.' : '투표가 진행 중입니다.'} ({view.votedCount}/{alive.length})
          {view.abstainBlocked && ' · 이번엔 기권 불가'}
        </p>
      )}

      {(phase === 'defense' || phase === 'verdict') && view.accused && (
        <section className="classic__card classic__trial">
          <h2>{nameOf(view.accused)}</h2>
          {phase === 'defense' ? (
            iAmAccused ? (
              <>
                <p>지목되었어요. 소리 내어 최후 변론을 하세요.</p>
                <button onClick={() => send({ type: 'endDefense' })}>변론 끝</button>
              </>
            ) : (
              <p>최후 변론 중이에요. 잘 들어 보세요.</p>
            )
          ) : iAmAccused || !me.alive ? (
            <p>
              찬반 투표 중이에요 ({view.verdictCount}/{view.verdictNeeded})
            </p>
          ) : (
            <>
              <p>
                처형할까요? ({view.verdictCount}/{view.verdictNeeded})
              </p>
              <div className="classic__row">
                <button
                  className={`classic__wide classic__yes ${view.myVerdict === true ? 'classic__player--selected' : ''}`}
                  onClick={() => send({ type: 'verdict', agree: true })}
                >
                  찬성 (처형)
                </button>
                <button
                  className={`classic__wide classic__no ${view.myVerdict === false ? 'classic__player--selected' : ''}`}
                  onClick={() => send({ type: 'verdict', agree: false })}
                >
                  반대 (살림)
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {phase === 'dayResult' && <VoteSummary lastVote={view.lastVote} nameOf={nameOf} />}

      {phase === 'night' && me.alive && <p className="classic__hint">{NIGHT_VERB[me.role]}을 고르세요.</p>}
      {phase === 'night' && me.alive && me.role === 'doctor' && view.lastHeal && (
        <p className="classic__hint small">어젯밤 살린 {nameOf(view.lastHeal)}님은 오늘 고를 수 없어요.</p>
      )}

      <ul className="classic__players">
        {players.map((p) => {
          let action = null;
          let selected = false;
          if (me.alive && p.alive) {
            if (phase === 'vote') {
              action = { type: 'vote', target: p.id };
              selected = view.myVote === p.id;
            } else if (phase === 'night') {
              const blocked =
                (me.role === 'mafia' && p.role === 'mafia') ||
                (me.role !== 'mafia' && me.role !== 'doctor' && p.id === me.id) ||
                (me.role === 'doctor' && view.lastHeal === p.id);
              if (!blocked) action = { type: 'night', target: p.id };
              selected = view.myNightTarget === p.id;
            }
          }
          const mafiaPickers =
            view.mafiaPicks &&
            Object.entries(view.mafiaPicks)
              .filter(([, t]) => t === p.id)
              .map(([m]) => nameOf(m));
          const tally = phase === 'dayResult' || phase === 'defense' || phase === 'verdict' ? view.lastVote?.tally?.[p.id] : null;
          const checked = view.investigations?.filter((r) => r.target === p.id).at(-1);
          return (
            <li key={p.id}>
              <button
                className={[
                  'classic__player',
                  !p.alive && 'classic__player--dead',
                  selected && 'classic__player--selected',
                  view.accused === p.id && 'classic__player--accused',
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
                  {checked && phase !== 'ended' && <em>{checked.isMafia ? '🔴 마피아' : '🟢 시민'}</em>}
                  {mafiaPickers?.length > 0 && <em>🔪 {mafiaPickers.join(', ')}</em>}
                  {tally && <em>{tally}표</em>}
                  {!p.alive && <em>사망</em>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {phase === 'vote' && me.alive && !view.abstainBlocked && (
        <button
          className={`classic__wide ${view.myVote === null ? 'classic__player--selected' : ''}`}
          onClick={() => send({ type: 'vote', target: null })}
        >
          기권
        </button>
      )}

      {phase === 'ended' && <History history={view.history} nameOf={nameOf} />}

      <section className="classic__chat">
        <div className="classic__messages">
          {view.chat.slice(-30).map((c, i) => (
            <div key={i} className={`classic__msg classic__msg--${c.channel}`}>
              <b>{c.name}</b> {c.text}
            </div>
          ))}
        </div>
        {(canChat || (phase === 'night' && me.alive)) && (
          // 밤에는 마피아가 아니어도 같은 자리에 입력칸을 보여 준다 (화면 모양으로 티 나지 않게)
          <form onSubmit={submitChat}>
            <input
              value={canChat ? text : ''}
              onChange={(e) => setText(e.target.value)}
              placeholder={canChat ? chatHint : '밤에는 대화할 수 없어요'}
              maxLength={300}
              disabled={!canChat}
            />
            <button type="submit" disabled={!canChat}>보내기</button>
          </form>
        )}
      </section>
    </div>
  );
}
