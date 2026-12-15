import { useEffect, useState, useCallback } from 'react';
import { socket, getToken, saved, request } from './socket.js';
import Home from './screens/Home.jsx';
import Lobby from './screens/Lobby.jsx';
import GameScreen from './screens/GameScreen.jsx';
import Toast from './components/Toast.jsx';

export default function App() {
  const [connected, setConnected] = useState(socket.connected);
  const [room, setRoom] = useState(null);
  const [modes, setModes] = useState([]);
  const [toast, setToast] = useState('');

  const showError = useCallback((err) => setToast(err?.message || String(err)), []);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      request('modes:list').then((res) => setModes(res.modes)).catch(() => {});
      // 재접속: 이전에 있던 방이 있으면 자동으로 다시 들어간다
      const code = saved.room;
      if (code) {
        request('room:join', { code, token: getToken(), nickname: saved.nickname }).catch(() => {
          saved.room = '';
          setRoom(null);
        });
      }
    };
    const onDisconnect = () => setConnected(false);
    const onState = (state) => {
      setRoom(state);
      saved.room = state.code;
    };
    const onLeft = ({ reason }) => {
      saved.room = '';
      setRoom(null);
      if (reason === 'kicked') setToast('방장이 방에서 내보냈습니다.');
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:left', onLeft);
    socket.on('modes', setModes);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:left', onLeft);
      socket.off('modes', setModes);
    };
  }, []);

  let screen;
  if (!room) screen = <Home onError={showError} />;
  else if (room.status === 'lobby') screen = <Lobby room={room} modes={modes} onError={showError} />;
  else screen = <GameScreen room={room} modes={modes} onError={showError} />;

  return (
    <div className="app">
      {!connected && <div className="banner">서버에 다시 연결하는 중…</div>}
      {screen}
      <Toast message={toast} onDone={() => setToast('')} />
    </div>
  );
}
