import { useEffect, useState } from 'react';
import { useBagStore, resolveBagEntry } from '../../../store/bagStore';
import { readMessageAtTime } from '../../../parsers';
import { flattenNumeric } from '../../../utils/messages';
import { encodeFieldDrag, isTimestampField, type FieldDropPayload } from '../../../utils/fieldDrop';
import { PlotTargetPicker } from './PlotTargetPicker';

/** Loads one sample message and lists its numeric fields as draggable rows. */
export function TopicFieldsRow({
  topic,
  bagId,
}: {
  topic: string;
  bagId?: string;
}) {
  const entry = useBagStore((s) => resolveBagEntry(s, bagId));
  const [fields, setFields] = useState<string[] | null>(null);
  // Field the "+" was clicked on; opens the target-plot picker for it.
  const [pickingField, setPickingField] = useState<string | null>(null);

  useEffect(() => {
    if (!entry?.source) return;
    let cancelled = false;
    readMessageAtTime(entry.id, entry.source, entry.summary.format, topic, entry.summary.startTime)
      .then((msg) => {
        if (cancelled) return;
        const names = msg?.value ? Object.keys(flattenNumeric(msg.value)) : [];
        setFields(names.filter((f) => !isTimestampField(f)));
      })
      .catch(() => {
        if (!cancelled) setFields([]);
      });
    return () => {
      cancelled = true;
    };
  }, [entry, topic]);

  if (fields === null) {
    return <p className="px-6 py-1 text-[11px] text-text-muted mono">正在读取字段…</p>;
  }
  if (fields.length === 0) {
    return <p className="px-6 py-1 text-[11px] text-text-muted mono">没有可绘制的数值字段</p>;
  }

  return (
    <div>
      {fields.map((field) => {
        const payload: FieldDropPayload = { bagId: entry?.id, topic, field };
        return (
          <div
            key={field}
            draggable
            onDragStart={(e) => encodeFieldDrag(e.dataTransfer, payload)}
            title="拖动到曲线面板，或点 + 添加"
            role="listitem"
            aria-label={`字段 ${field}`}
            className="flex items-center gap-2 pl-6 pr-2 py-1 rounded-md text-[11px] mono text-text-secondary hover:bg-surface-hover hover:text-text-primary cursor-grab transition-colors"
          >
            <span className="truncate flex-1">{field}</span>
            <button
              onClick={() => setPickingField(field)}
              aria-label={`把 ${field} 添加到曲线`}
              title="添加到曲线"
              className="px-1.5 rounded border border-border text-text-muted hover:text-accent-blue hover:border-accent-blue/40 transition-colors"
            >
              +
            </button>
          </div>
        );
      })}
      {pickingField !== null && (
        <PlotTargetPicker
          payload={{ bagId: entry?.id, topic, field: pickingField }}
          onClose={() => setPickingField(null)}
        />
      )}
    </div>
  );
}
