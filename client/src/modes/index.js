import demo from './demo.jsx';
import classic from './classic.jsx';
import classicOptions from './classicOptions.jsx';

/**
 * 모드 id → 화면 컴포넌트. 서버의 server/src/modes/index.js 와 id 를 맞춘다.
 * 컴포넌트 props: { view, me, players, sendAction, isHost, result }
 *  - view: 서버 mode.getView(state, me) 결과 (내 것만)
 *  - players: [{ id, nickname, connected }]
 *  - sendAction({ type, ...payload }): 서버 mode.onAction 으로 전달. 실패 시 토스트로 표시.
 */
export const modeComponents = {
  classic,
  demo,
};

/**
 * 모드 id → 대기실 설정 컴포넌트 (선택).
 * props: { options, defaultOptions, playerCount, editable, onChange(newOptions) }
 */
export const modeOptionComponents = {
  classic: classicOptions,
};
