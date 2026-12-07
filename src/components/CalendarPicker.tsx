import { useMemo, useState } from 'react';
import { Icon } from './Icons';

interface CalendarPickerProps {
  markedDays: Set<string>;
  selectedDay: string | null;
  rangeStart: string;
  rangeEnd: string;
  onSelectDay: (dayKey: string | null) => void;
  onChangeRange: (start: string, end: string) => void;
  onClose: () => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export function CalendarPicker({
  markedDays,
  selectedDay,
  rangeStart,
  rangeEnd,
  onSelectDay,
  onChangeRange,
  onClose
}: CalendarPickerProps) {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const initialMonth = useMemo(() => new Date().getMonth(), []);
  const [viewYear, setViewYear] = useState(currentYear);
  const [viewMonth, setViewMonth] = useState(initialMonth); // 0..11

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    for (const day of markedDays) {
      const y = Number(day.slice(0, 4));
      if (Number.isFinite(y)) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [markedDays, currentYear]);

  const cells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ dayNum: number | null; dayKey: string | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i += 1) {
      list.push({ dayNum: null, dayKey: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      list.push({ dayNum: d, dayKey: `${String(viewYear)}-${mm}-${dd}` });
    }
    return list;
  }, [viewMonth, viewYear]);

  return (
    <div className="surface-card" style={{ marginBottom: '16px' }} role="region" aria-label="Date and calendar filter">
      <div className="toolbar-row" style={{ marginBottom: '8px' }}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            aria-label="Select year"
            className="select"
            style={{ width: 'auto', minHeight: '38px' }}
            value={viewYear}
            onChange={(e) => {
              setViewYear(Number(e.target.value));
            }}
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Select month"
            className="select"
            style={{ width: 'auto', minHeight: '38px' }}
            value={viewMonth}
            onChange={(e) => {
              setViewMonth(Number(e.target.value));
            }}
          >
            {MONTH_NAMES.map((name, idx) => (
              <option key={name} value={idx}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {(selectedDay || rangeStart || rangeEnd) && (
            <button
              type="button"
              className="btn"
              style={{ minHeight: '36px' }}
              onClick={() => {
                onSelectDay(null);
                onChangeRange('', '');
              }}
            >
              Clear filter
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Close calendar picker"
            onClick={onClose}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          textAlign: 'center',
          fontSize: '11px',
          color: 'var(--text-subtle)'
        }}
      >
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>

      <div className="calendar-grid">
        {cells.map((cell, idx) => {
          if (!cell.dayKey || !cell.dayNum) {
            return <div key={`pad-${String(idx)}`} />;
          }
          const hasItems = markedDays.has(cell.dayKey);
          const isActive = selectedDay === cell.dayKey;
          return (
            <button
              key={cell.dayKey}
              type="button"
              className={`calendar-cell${hasItems ? ' calendar-cell--marked' : ''}${isActive ? ' calendar-cell--active' : ''}`}
              aria-label={`${cell.dayKey}${hasItems ? ' (has saved items)' : ''}`}
              aria-pressed={isActive}
              onClick={() => {
                onSelectDay(isActive ? null : cell.dayKey);
              }}
            >
              <span>{cell.dayNum}</span>
              {hasItems && <span className="calendar-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="field-row" style={{ marginTop: '12px' }}>
        <div className="field">
          <label className="field-label" htmlFor="range-start">
            From Date
          </label>
          <input
            id="range-start"
            type="date"
            className="input"
            value={rangeStart}
            onChange={(e) => {
              onChangeRange(e.target.value, rangeEnd);
            }}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="range-end">
            To Date
          </label>
          <input
            id="range-end"
            type="date"
            className="input"
            value={rangeEnd}
            onChange={(e) => {
              onChangeRange(rangeStart, e.target.value);
            }}
          />
        </div>
      </div>
    </div>
  );
}
