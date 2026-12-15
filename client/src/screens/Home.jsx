import { useState } from 'react';
import { getToken, saved, request } from '../socket.js';

function codeFromUrl() {
  const m = window.location.pathname.match(/^\/([A-Za-z]{4})$/);
  return m ? m[1].toUpperCase() : '';
}

export default function Home({ onError }) {
  const [nickname, setNickname] = useState(saved.nickname);
  const [code, setCode] = useState(codeFromUrl());
  const [busy, setBusy] = useState(false);

  const go = async (event, extra) => {
    if (!nickname.trim()) return onError(new Error('닉네임을 입력해 주세요.'));
    setBusy(true);
    try {
      saved.nickname = nickname.trim();
      await request(event, { nickname: nickname.trim(), token: getToken(), ...extra });
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="screen home">
      <h1 className="logo">웹 마피아</h1>
      <p className="muted">한 방에 모여 폰으로 하는 마피아 게임</p>

      <label className="field">
        <span>닉네임</span>
        <input value={nickname} maxLength={12} placeholder="예: 철수" onChange={(e) => setNickname(e.target.value)} />
      </label>

      <button className="primary" disabled={busy} onClick={() => go('room:create')}>방 만들기</button>

      <div className="divider"><span>또는</span></div>

      <form
        className="join"
        onSubmit={(e) => {
          e.preventDefault();
          go('room:join', { code });
        }}
      >
        <input
          className="code-input"
          value={code}
          maxLength={4}
          placeholder="방 코드"
          autoCapitalize="characters"
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
        />
        <button type="submit" disabled={busy || code.length !== 4}>참가</button>
      </form>
    </main>
  );
}
