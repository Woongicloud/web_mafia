/** 플레이어 하나를 고르는 버튼 목록 (투표, 지목 등에 공용으로 사용). */
export default function PlayerPicker({ players, selectedId, onPick, disabledIds = [], meId }) {
  return (
    <ul className="picker">
      {players.map((p) => (
        <li key={p.id}>
          <button
            className={`pick ${selectedId === p.id ? 'selected' : ''}`}
            disabled={disabledIds.includes(p.id)}
            onClick={() => onPick(p.id)}
          >
            {p.nickname}
            {p.id === meId && <span className="tag">나</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
