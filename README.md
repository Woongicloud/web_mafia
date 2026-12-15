# web_mafia
친구들과 엠티에서 하기위한 간단한 마피아 게임

한 방에 모여 각자 폰으로 접속해서 하는 웹 게임입니다. 방장이 방을 만들고 4자리 코드(또는 링크)를 공유하면 나머지가 들어옵니다.

## 구조

```
server/   Node.js + Express + Socket.IO (방 관리, 게임 엔진, 모드)
  src/engine/   모드 플러그인을 돌리는 엔진 (인터페이스: src/engine/README.md)
  src/modes/    게임 모드들 (지금은 demo 하나)
  src/rooms/    방 생성/참가/방장/재접속
client/   Vite + React (모바일 우선 화면)
  src/screens/  첫 화면, 대기실, 게임 화면
  src/modes/    모드별 게임 화면
```

## 로컬 실행

```bash
npm install
npm run dev:server   # 터미널 1: http://localhost:3000
npm run dev:client   # 터미널 2: http://localhost:5173
```

같은 와이파이의 폰에서 `http://<PC의 IP>:5173` 으로 접속하면 바로 테스트할 수 있습니다.

테스트: `npm test`

## 배포 (무료)

서버가 빌드된 클라이언트도 같이 서빙하므로 웹 서비스 하나면 됩니다.

```bash
npm run build && npm start   # PORT 환경변수 사용 (기본 3000)
```

- **Render**: 저장소를 연결하면 `render.yaml` 대로 무료 웹 서비스가 만들어집니다. 무료 플랜은 15분간 접속이 없으면 잠들고, 다시 깨는 데 1분 정도 걸리니 게임 전에 한 번 열어 두세요.
- 다른 곳(Fly.io, Railway 등)도 `npm ci && npm run build` → `npm start` 로 동작합니다. WebSocket 을 지원해야 합니다.

방 정보는 서버 메모리에만 있어서 서버가 재시작되면 방이 사라집니다.

## 기능

- 방 만들기 / 코드·링크로 참가 / 닉네임
- 방장: 모드 선택, 내보내기, 게임 시작, 게임 중단·대기실로
- 새로고침이나 화면 꺼짐 후 자동 재접속 (같은 폰이면 같은 사람으로 복귀)
- 방장이 나가면 다음 사람에게 방장 넘김
