import { useCallback } from 'react';
import { request } from '../socket.js';
import { modeComponents } from '../modes/index.js';

/** 진행 중인 게임 화면. 모드별 컴포넌트에 공통 props 를 넘기고, 결과/중단은 여기서 처리. */
export default function GameScreen({ room, modes, onError }) {
  const { game } = room;
  const isHost = room.hostId === room.meId;
  const ModeView = modeComponents[game.modeId];
  const modeName = modes.find((m) => m.id === game.modeId)?.name ?? game.modeId;

  const sendAction = useCallback(
    (action) => request('game:action', action).catch(onError),
    [onError],
  );
  const endGame = () => request('game:end').catch(onError);

  const nickname = (id) => game.players.find((p) => p.id === id)?.nickname ?? '?';
  const connectedIds = new Set(room.players.filter((p) => p.connected).map((p) => p.id));
  const players = game.players.map((p) => ({ ...p, connected: connectedIds.has(p.id) }));

  return (
    <main className="screen game">
      <header className="game-head">
        <span className="muted small">{modeName} · {room.code}</span>
      </header>

      {game.result && (
        <section className="card result">
          <h2>{game.result.winnerLabel} 승리!</h2>
          {game.result.reason && <p>{game.result.reason}</p>}
          <p className="muted small">이긴 사람: {game.result.winners.map(nickname).join(', ') || '없음'}</p>
        </section>
      )}

      {!game.view ? (
        <p className="muted center">이번 판에는 참가하지 않았습니다. 다음 판을 기다려 주세요.</p>
      ) : ModeView ? (
        <ModeView view={game.view} me={room.meId} players={players} sendAction={sendAction} isHost={isHost} result={game.result} />
      ) : (
        <pre className="card">{JSON.stringify(game.view, null, 2)}</pre>
      )}

      {isHost && (
        <footer className="actions">
          <button className={game.result ? 'primary' : 'ghost'} onClick={endGame}>
            {game.result ? '대기실로 돌아가기' : '게임 중단'}
          </button>
        </footer>
      )}
    </main>
  );
}
