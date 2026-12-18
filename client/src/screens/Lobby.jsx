import { useState } from 'react';
import { request, saved } from '../socket.js';
import { modeOptionComponents } from '../modes/index.js';

export default function Lobby({ room, modes, onError }) {
  const isHost = room.hostId === room.meId;
  const mode = modes.find((m) => m.id === room.modeId);
  const connected = room.players.filter((p) => p.connected).length;
  const [copied, setCopied] = useState(false);

  const call = (event, payload) => request(event, payload).catch(onError);
  const link = `${window.location.origin}/${room.code}`;

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: '웹 마피아', text: `방 코드 ${room.code}`, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      /* 공유 취소 */
    }
  };

  const Options = modeOptionComponents[room.modeId];

  const enough = mode && connected >= mode.minPlayers && connected <= mode.maxPlayers;

  return (
    <main className="screen lobby">
      <header className="room-head">
        <span className="muted">방 코드</span>
        <strong className="room-code">{room.code}</strong>
        <button className="ghost small" onClick={share}>{copied ? '복사됨!' : '초대 링크 공유'}</button>
      </header>

      <section className="card">
        <h2>게임 모드</h2>
        {isHost ? (
          <select value={room.modeId} onChange={(e) => call('room:setMode', { modeId: e.target.value })}>
            {modes.map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({m.minPlayers}~{m.maxPlayers}명)</option>
            ))}
          </select>
        ) : (
          <p className="mode-name">{mode?.name ?? room.modeId}</p>
        )}
        {mode?.description && <p className="muted small">{mode.description}</p>}
        {Options && mode && (
          <Options
            options={room.options || {}}
            defaultOptions={mode.defaultOptions || {}}
            playerCount={connected}
            editable={isHost}
            onChange={(options) => call('room:setMode', { modeId: room.modeId, options })}
          />
        )}
      </section>

      <section className="card">
        <h2>참가자 {connected}명</h2>
        <ul className="players">
          {room.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'offline'}>
              <span>
                {p.nickname}
                {p.id === room.hostId && <span className="tag host">방장</span>}
                {p.id === room.meId && <span className="tag">나</span>}
                {!p.connected && <span className="tag">끊김</span>}
              </span>
              {isHost && p.id !== room.meId && (
                <button className="ghost small" onClick={() => call('room:kick', { playerId: p.id })}>내보내기</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <footer className="actions">
        {isHost ? (
          <button className="primary" disabled={!enough} onClick={() => call('game:start')}>
            {enough ? '게임 시작' : mode ? `${mode.minPlayers}명 이상 모이면 시작` : '게임 시작'}
          </button>
        ) : (
          <p className="muted center">방장이 게임을 시작하길 기다리는 중…</p>
        )}
        <button
          className="ghost"
          onClick={() => request('room:leave').then(() => (saved.room = '')).catch(onError)}
        >
          방 나가기
        </button>
      </footer>
    </main>
  );
}
