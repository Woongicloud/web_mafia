// 대기실에서 방장이 고르는 일반 마피아 설정
const autoMafia = (n) => (n <= 5 ? 1 : n <= 8 ? 2 : 3);

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (!m) return `${s}초`;
  return s ? `${m}분 ${s}초` : `${m}분`;
}

// 켜고 끄는 규칙들 (서버 DEFAULT_OPTIONS 와 이름을 맞춘다)
const TOGGLES = [
  { key: 'trial', label: '최후 변론 + 찬반 투표', hint: '지목된 사람이 변론한 뒤 과반이 찬성해야 처형' },
  { key: 'extendCard', label: '토론 연장 카드', hint: '1인 1회, 토론 +1분' },
  { key: 'earlyVote', label: '바로 투표 제안', hint: '살아 있는 사람 과반이 동의하면 바로 투표' },
  { key: 'revealOnDeath', label: '죽으면 직업 공개', hint: '처형되거나 밤에 죽은 사람의 직업을 바로 알림' },
  { key: 'doctorNoRepeat', label: '의사 연속 보호 금지', hint: '같은 사람을 이틀 연속 살릴 수 없음' },
  { key: 'deadSeeRoles', label: '죽은 사람은 모든 직업 보기', hint: '관전하는 재미용' },
];

// 시간 설정: [키, 이름, 최소, 최대, 단위]
const TIMES = [
  ['discussionSec', '토론', 60, 600, 10],
  ['voteSec', '지목 투표', 20, 120, 5],
  ['defenseSec', '최후 변론', 10, 120, 5],
  ['verdictSec', '찬반 투표', 10, 60, 5],
  ['nightSec', '밤', 20, 120, 5],
];

function Stepper({ label, value, min, max, step, onChange }) {
  return (
    <div className="classic-opts__time">
      <span>{label}</span>
      <button className="small" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −{step}초
      </button>
      <strong>{fmt(value)}</strong>
      <button className="small" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +{step}초
      </button>
    </div>
  );
}

export default function ClassicOptions({ options, defaultOptions, playerCount, editable, onChange }) {
  const o = { ...defaultOptions, ...options };
  const set = (patch) => onChange({ ...o, ...patch });
  const maxMafia = Math.max(1, Math.ceil(Math.max(playerCount, 4) / 2) - 1);
  const mafiaLabel = o.mafiaCount == null ? `자동 (${autoMafia(playerCount)}명)` : `${o.mafiaCount}명`;
  const num = (k) => Number(o[k]) || Number(defaultOptions[k]) || 0;

  if (!editable) {
    const on = TOGGLES.filter((t) => o[t.key]).map((t) => t.label);
    return (
      <ul className="classic-opts__summary muted small">
        <li>마피아 {mafiaLabel} · 경찰 {o.police ? '있음' : '없음'} · 의사 {o.doctor ? '있음' : '없음'}</li>
        <li>
          토론 {fmt(num('discussionSec'))} · 투표 {fmt(num('voteSec'))} · 밤 {fmt(num('nightSec'))}
        </li>
        <li>{on.length ? on.join(', ') : '추가 규칙 없음'}</li>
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
        <span>직업</span>
        <label className="classic-opts__check">
          <input type="checkbox" checked={!!o.police} onChange={(e) => set({ police: e.target.checked })} /> 경찰
        </label>
        <label className="classic-opts__check">
          <input type="checkbox" checked={!!o.doctor} onChange={(e) => set({ doctor: e.target.checked })} /> 의사
        </label>
      </div>

      <div className="classic-opts__group">
        <h3>시간</h3>
        {TIMES.filter(([k]) => o.trial || (k !== 'defenseSec' && k !== 'verdictSec')).map(([k, label, min, max, step]) => (
          <Stepper key={k} label={label} value={num(k)} min={min} max={max} step={step} onChange={(v) => set({ [k]: v })} />
        ))}
      </div>

      <div className="classic-opts__group">
        <h3>규칙</h3>
        {TOGGLES.map((t) => (
          <label key={t.key} className="classic-opts__toggle">
            <input type="checkbox" checked={!!o[t.key]} onChange={(e) => set({ [t.key]: e.target.checked })} />
            <span>
              <b>{t.label}</b>
              <small>{t.hint}</small>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
