import { io } from 'socket.io-client';

// 같은 주소의 서버에 붙는다. 클라이언트를 따로 호스팅하면 VITE_SERVER_URL 지정.
export const socket = io(import.meta.env.VITE_SERVER_URL || undefined, { autoConnect: true });

const TOKEN_KEY = 'webMafia.token';
const NICK_KEY = 'webMafia.nickname';
const ROOM_KEY = 'webMafia.room';

/** 새로고침/화면 꺼짐 후에도 같은 사람으로 재접속하기 위한 토큰. */
export function getToken() {
  let t = localStorage.getItem(TOKEN_KEY);
  if (!t) {
    t = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(TOKEN_KEY, t);
  }
  return t;
}

export const saved = {
  get nickname() { return localStorage.getItem(NICK_KEY) || ''; },
  set nickname(v) { localStorage.setItem(NICK_KEY, v); },
  get room() { return localStorage.getItem(ROOM_KEY) || ''; },
  set room(v) { v ? localStorage.setItem(ROOM_KEY, v) : localStorage.removeItem(ROOM_KEY); },
};

/** ack 를 Promise 로. 실패하면 서버가 준 한국어 메시지로 throw. */
export function request(event, payload) {
  return new Promise((resolve, reject) => {
    socket.timeout(8000).emit(event, payload, (err, res) => {
      if (err) return reject(new Error('서버 응답이 없습니다. 연결을 확인해 주세요.'));
      if (!res?.ok) return reject(new Error(res?.error || '요청이 실패했습니다.'));
      resolve(res);
    });
  });
}
