// 대기실에서 방장이 고르는 일반 마피아 설정
const autoMafia = (n) => (n <= 5 ? 1 : n <= 8 ? 2 : 3);

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}분 ${s}초` : `${m}분`;
}

export default function ClassicOptions({ options, defaultOptions, playerCount, editable, onChange }) {
  const o = { ...defaultOptions, ...options };
  const discussion = Number(o.discussionSec) || 180;
  const set = (patch) => onChange({ ...o, ...patch });
  const maxMafia = Math.max(1, Math.ceil(Math.max(playerCount, 4) / 2) - 1);
  const mafiaLabel = o.mafiaCount == null ? `자동 (${autoMafia(playerCount)}명)` : `${o.mafiaCount}명`;

  if (!editable) {
    return (
      <ul className="classic-opts__summary muted small">
        <li>마피아 {mafiaLabel}</li>
        <li>경찰 {o.police ? '있음' : '없음'} · 의사 {o.doctor ? '있음' : '없음'}</li>
        <li>토론 {fmt(discussion)}</li>
      </ul>
    );
  }

  return (
    <div className="classic-opts">
      <label>
        <span>마피아 수</span>
        <select
          value={o.mafiaCount ?? 'auto'}
          onChange={(e) => set({ mafiaCount: e.target.value === 'auto' ? null : Number(e.target.value) })}
        >
          <option value="auto">자동 ({autoMafia(playerCount)}명)</option>
          {Array.from({ length: Math.max(maxMafia, 3) }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}명
            </option>
          ))}
        </select>
      </label>
      <div className="classic-opts__roles">
        <span>추가 직업</span>
        <label className="classic-opts__check">
          <input type="checkbox" checked={!!o.police} onChange={(e) => set({ police: e.target.checked })} /> 경찰
        </label>
        <label className="classic-opts__check">
          <input type="checkbox" checked={!!o.doctor} onChange={(e) => set({ doctor: e.target.checked })} /> 의사
        </label>
      </div>
      <div className="classic-opts__time">
        <span>토론 시간</span>
        <button className="small" disabled={discussion <= 60} onClick={() => set({ discussionSec: discussion - 10 })}>
          −10초
        </button>
        <strong>{fmt(discussion)}</strong>
        <button className="small" disabled={discussion >= 600} onClick={() => set({ discussionSec: discussion + 10 })}>
          +10초
        </button>
      </div>
    </div>
  );
}
