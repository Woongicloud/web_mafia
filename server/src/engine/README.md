# 게임 모드 플러그인 인터페이스

새 모드는 **서버 파일 1개 + 클라이언트 화면 1개**로 추가한다.

1. `server/src/modes/<id>.js` 에 모드 객체를 `export default`
2. `server/src/modes/index.js` 의 `MODES` 배열에 추가
3. `client/src/modes/<id>.jsx` 에 화면 컴포넌트를 만들고 `client/src/modes/index.js` 에 등록

예시는 `server/src/modes/demo.js` / `client/src/modes/demo.jsx` (연습: 범인 찾기).

## 서버: 모드 객체

```js
export default {
  id: 'classic',              // 고유 id (클라이언트와 동일하게)
  name: '일반 마피아',          // 로비에 보이는 이름
  description: '...',
  minPlayers: 4,
  maxPlayers: 12,
  defaultOptions: { dayTime: 180 }, // 방장이 고른 options 와 합쳐져 setup 에 들어감

  setup(players, options, ctx) { return state },          // 필수
  onAction(state, playerId, action, ctx) { return state }, // 필수
  onTimer(state, ctx) { return state },                    // 선택: state.phaseEndsAt 이 지나면 호출
  getView(state, playerId) { return view },                // 필수: 그 사람에게 보여줄 것만
  isOver(state) { return null | { winners, winnerLabel, reason } }, // 필수
};
```

- `players`: `[{ id, nickname }]` (자리 순서). 게임 시작 시점에 접속 중인 사람만.
- `ctx`: `{ now, random, shuffle(arr) }` — 시간·난수는 꼭 ctx 로 (테스트에서 고정 가능).
- **순수 함수**: state 는 JSON 으로 표현 가능한 평범한 객체. 새 state 를 돌려준다 (`undefined` 면 그대로).
- **잘못된 행동**은 `throw new GameError('한국어 메시지')` (`engine/GameError.js`). 메시지가 그 사람 화면에 토스트로 뜬다.
- **action**: 클라이언트가 보낸 `{ type, ...payload }` 그대로. 투표, 밤 행동, 스파이 정답 맞히기 등 모두 action.
- **타이머**: `state.phaseEndsAt` (epoch ms) 를 넣으면 서버가 그때 `onTimer` 를 부른다. `null` 이면 타이머 없음.
  행동으로 단계가 일찍 끝나면 새 `phaseEndsAt` 을 넣으면 이전 타이머는 자동 취소된다.
- **비밀 정보**: state 에는 전부 넣고, `getView` 에서 `playerId` 본인 것만 노출. 다른 사람 역할을 실수로 보내지 않도록 주의.
- **종료**: `isOver` 가 값을 돌려주면 서버가 결과를 모두에게 보여 주고 이후 행동/타이머를 막는다.
  `winners` 는 플레이어 id 배열, `winnerLabel` 은 "시민", "마피아" 같은 팀 이름.

상태가 바뀔 때마다(행동, 타이머) 서버가 각 플레이어에게 `getView` 결과를 다시 보낸다.

## 클라이언트: 화면 컴포넌트

```jsx
export default function ClassicMode({ view, me, players, sendAction, isHost, result }) { ... }
```

- `view`: 서버 `getView(state, me)` 결과
- `players`: `[{ id, nickname, connected }]` (이번 판 참가자)
- `sendAction({ type, ... })`: 서버 `onAction` 호출. 실패하면 공통 토스트로 에러 표시.
- 공용 부품: `components/Countdown.jsx` (`<Countdown endsAt={view.phaseEndsAt} />`), `components/PlayerPicker.jsx` (투표/지목 버튼 목록)
- 결과 박스와 "대기실로 돌아가기/게임 중단" 버튼은 공통 화면(`screens/GameScreen.jsx`)이 그린다.
