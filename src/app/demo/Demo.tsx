import { Icon } from '../components/Icon.tsx';
import { nextDemoStep, stopDemo, useDemo } from './script.ts';

export function DemoOverlay() {
  const running = useDemo((s) => s.running);
  const step = useDemo((s) => s.step);
  const total = useDemo((s) => s.total);
  const caption = useDemo((s) => s.caption);
  const title = useDemo((s) => s.title);
  if (!running) return null;
  return (
    <div className="demo" role="region" aria-label="Guided demo" aria-live="polite">
      <div className="demo__progress" aria-hidden="true">
        <span style={{ width: `${((step + 1) / total) * 100}%` }} />
      </div>
      <p className="demo__step mono">
        {step + 1} / {total} · {title}
      </p>
      <p className="demo__caption">{caption}</p>
      <div className="demo__actions">
        <button type="button" className="btn btn--sm" onClick={nextDemoStep}>
          Next <Icon name="forward" size={14} />
        </button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={stopDemo}>
          Exit demo
        </button>
      </div>
    </div>
  );
}
