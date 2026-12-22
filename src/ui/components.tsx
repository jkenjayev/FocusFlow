import { useEffect, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import '../i18n/messages'; // makes sure the wording is registered, even where only this file is used

// ---------- TimerRing ----------
export interface TimerRingProps {
  /** 0..1 elapsed */
  progress: number;
  size?: number;
  stroke?: number;
  color: string;
  label: string;
  children?: ReactNode;
}

export function TimerRing({ progress, size = 320, stroke = 14, color, label, children }: TimerRingProps) {
  const p = Math.min(1, Math.max(0, progress));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className="arc" data-testid="arc" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} stroke={color} strokeDasharray={c} strokeDashoffset={c * (1 - p)} />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}

// ---------- Toggle ----------
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />;
}

// ---------- Setting row ----------
export function SettingRow({ name, desc, children }: { name: string; desc?: string; children: ReactNode }) {
  return (
    <div className="setting">
      <div>
        <div className="name">{name}</div>
        {desc ? <div className="desc">{desc}</div> : null}
      </div>
      {children}
    </div>
  );
}

// ---------- Stepper ----------
export interface StepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}

export function Stepper({ label, value, min, max, step = 1, unit, onChange }: StepperProps) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  const commit = () => {
    const n = Number(draft);
    if (!Number.isFinite(n) || draft.trim() === '') return setDraft(String(value));
    const v = clamp(n);
    setDraft(String(v));
    if (v !== value) onChange(v);
  };
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={t('shell.stepper.decrease', { label })} disabled={value <= min} onClick={() => onChange(clamp(value - step))}>−</button>
      <input
        aria-label={label}
        className="tnum"
        inputMode="numeric"
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {unit ? <span className="unit">{unit}</span> : null}
      <button type="button" aria-label={t('shell.stepper.increase', { label })} disabled={value >= max} onClick={() => onChange(clamp(value + step))}>+</button>
    </div>
  );
}

// ---------- BarChart ----------
export interface Bar {
  label: string;
  value: number;
  tooltip: string;
  highlight?: boolean;
}

/** `width`: the width it is drawn for. Give a phone its own, or the labels shrink with the chart. */
export function BarChart({ data, color, height = 180, width: W = 640, ariaLabel }: { data: Bar[]; color: string; height?: number; width?: number; ariaLabel: string }) {
  const pad = { t: 10, b: 24, l: 4, r: 4 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const slot = (W - pad.l - pad.r) / Math.max(1, data.length);
  const barW = Math.min(34, slot * 0.62);
  const ih = height - pad.t - pad.b;
  const labelEvery = Math.ceil(data.length / (W / 80));
  return (
    <svg className="bars" viewBox={`0 0 ${W} ${height}`} width="100%" role="img" aria-label={ariaLabel}>
      <line x1={pad.l} x2={W - pad.r} y1={height - pad.b} y2={height - pad.b} stroke="var(--border)" />
      {data.map((d, i) => {
        const h = d.value <= 0 ? 0 : Math.max(4, (d.value / max) * ih);
        const x = pad.l + i * slot + (slot - barW) / 2;
        return (
          <g key={`${d.label}-${i}`}>
            <rect className="bar" data-testid="bar" x={x} y={height - pad.b - h} width={barW} height={h} rx={6} fill={color} opacity={d.highlight ? 1 : 0.55}>
              <title>{d.tooltip}</title>
            </rect>
            {(data.length - 1 - i) % labelEvery === 0 ? (
              <text x={i === data.length - 1 ? W - pad.r : x + barW / 2} y={height - 7} textAnchor={i === data.length - 1 ? 'end' : 'middle'}>{d.label}</text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
