import { useEffect, useState } from 'react';

/** 남은 시간 표시. 모드 화면에서 <Countdown endsAt={view.phaseEndsAt} /> 로 쓴다. */
export default function Countdown({ endsAt, className = '' }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  if (!endsAt) return null;
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');
  return <span className={`countdown ${left <= 10 ? 'urgent' : ''} ${className}`}>{m}:{s}</span>;
}
