import Countdown from '../components/Countdown.jsx';
import PlayerPicker from '../components/PlayerPicker.jsx';

const ROLE_LABEL = { culprit: '범인', citizen: '시민' };

export default function DemoMode({ view, me, players, sendAction }) {
  const name = (id) => players.find((p) => p.id === id)?.nickname ?? '?';
  return (
    <>
      <section className={`card role role-${view.myRole}`}>
        <span className="muted small">내 역할</span>
        <strong>{ROLE_LABEL[view.myRole]}</strong>
        <span className="muted small">
          {view.myRole === 'culprit' ? '들키지 않게 시민인 척하세요.' : '대화로 범인을 찾아내세요.'}
        </span>
      </section>

      {view.phase === 'discussion' && (
        <section className="card">
          <h2>토론 시간 <Countdown endsAt={view.phaseEndsAt} /></h2>
          <p className="muted">서로 이야기하며 범인을 추리하세요.</p>
          <button onClick={() => sendAction({ type: 'skipDiscussion' })}>바로 투표하기</button>
        </section>
      )}

      {view.phase === 'vote' && (
        <section className="card">
          <h2>투표 <Countdown endsAt={view.phaseEndsAt} /></h2>
          <p className="muted small">{view.votedCount}/{players.length}명 투표함</p>
          <PlayerPicker
            players={players}
            meId={me}
            selectedId={view.myVote}
            onPick={(targetId) => sendAction({ type: 'vote', targetId })}
          />
        </section>
      )}

      {view.phase === 'ended' && (
        <section className="card">
          <h2>투표 결과</h2>
          <ul className="players">
            {players.map((p) => (
              <li key={p.id}>
                <span>{p.nickname} <span className="tag">{ROLE_LABEL[view.roles[p.id]]}</span></span>
                <span className="muted small">{view.outcome.tally[p.id] || 0}표 · {view.votes[p.id] ? `→ ${name(view.votes[p.id])}` : '기권'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
