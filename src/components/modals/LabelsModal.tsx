import { ModalShell } from './ModalShell';
import { useUiStore } from '../../store/uiStore';
import { usePlayheadStore } from '../../store/playheadStore';
import { useAnnotationStore } from '../../store/annotationStore';
import { exportLabels } from '../../utils/labelsExport';

const seconds = (ns: bigint, startNs: bigint) => `${(Number(ns - startNs) / 1e9).toFixed(3)} s`;

/**
 * Every bookmark and labelled range on the timeline, editable, with a note per
 * label and export to JSON or CSV: the list people otherwise keep in a spreadsheet.
 */
export function LabelsModal() {
  const annotations = useAnnotationStore((s) => s.annotations);
  const update = useAnnotationStore((s) => s.updateAnnotation);
  const remove = useAnnotationStore((s) => s.removeAnnotation);
  const startNs = usePlayheadStore((s) => s.startNs);
  const close = () => useUiStore.getState().setModal(null);

  return (
    <ModalShell title="标签" subtitle="Bookmarks and labelled ranges on the timeline" onClose={close} width="lg">
      {annotations.length === 0 ? (
        <div className="p-6 text-sm text-text-secondary space-y-2">
          <p>No labels yet. Three ways to make one:</p>
          <ul className="list-disc pl-5 space-y-1 text-xs">
            <li><strong>Shift+drag</strong> 沿着时间线标记一个范围。</li>
            <li>Press <kbd className="mono">[</kbd> 在开始时和 <kbd className="mono">]</kbd> 在最后。</li>
            <li>Press <kbd className="mono">M</kbd>, or double-click the timeline, to drop a bookmark.</li>
          </ul>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border" aria-label="标签">
            {annotations.map((a) => (
              <li key={a.id} className="p-3 flex flex-col gap-1.5" data-testid="label-row">
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Label"
                    defaultValue={a.label}
                    maxLength={60}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== a.label) update(a.id, { label: v });
                      else e.target.value = a.label;
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    className="flex-1 min-w-0 bg-bg-primary border border-border rounded-md px-2 py-1 text-sm text-text-primary focus:outline-none focus:border-accent-blue/60"
                  />
                  <span className="mono text-[11px] text-text-tertiary whitespace-nowrap">
                    {seconds(a.timeNs, startNs)}
                    {a.endNs !== undefined && ` to ${seconds(a.endNs, startNs)} (${(Number(a.endNs - a.timeNs) / 1e9).toFixed(2)} s)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      usePlayheadStore.getState().seek(a.timeNs);
                      close();
                    }}
                    className="px-2 py-1 rounded-md text-xs border border-border text-text-secondary hover:border-accent-blue/40"
                    title="跳转到该标签的开头"
                  >
                    Go
                  </button>
                  {a.endNs !== undefined && (
                    <button
                      type="button"
                      onClick={() => useUiStore.getState().openFrameExport(a.id)}
                      className="px-2 py-1 rounded-md text-xs border border-border text-text-secondary hover:border-accent-blue/40"
                      title="使用 CSV 将此范围内的相机帧导出为图像文件"
                    >
                      Frames
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(a.id)}
                    aria-label={`Delete ${a.label}`}
                    className="px-2 py-1 rounded-md text-xs border border-border text-text-muted hover:text-accent-rose hover:border-accent-rose/40"
                  >
                    删除
                  </button>
                </div>
                <textarea
                  aria-label="备注"
                  defaultValue={a.note ?? ''}
                  placeholder="注意（保留在此设备上和导出中，绝不保存在共享链接中）"
                  rows={2}
                  maxLength={2000}
                  onBlur={(e) => update(a.id, { note: e.target.value.trim() })}
                  className="w-full bg-bg-primary border border-border rounded-md px-2 py-1 text-xs text-text-secondary focus:outline-none focus:border-accent-blue/60 resize-y"
                />
              </li>
            ))}
          </ul>
          <div className="p-3 flex items-center justify-between border-t border-border">
            <span className="text-xs text-text-tertiary">
              {annotations.length} {annotations.length === 1 ? 'label' : 'labels'}. Times are on the bag's own clock, in nanoseconds.
            </span>
            <div className="flex gap-2">
              <button type="button" onClick={() => useUiStore.getState().openFrameExport()} className="px-3 py-1.5 rounded-md text-xs border border-border text-text-secondary hover:border-accent-blue/40" title="将相机帧导出为图像文件">
                导出帧…
              </button>
              <button type="button" onClick={() => exportLabels('csv')} className="px-3 py-1.5 rounded-md text-xs border border-border text-text-secondary hover:border-accent-blue/40">
                导出 CSV
              </button>
              <button type="button" onClick={() => exportLabels('json')} className="px-3 py-1.5 rounded-md text-xs bg-accent-blue/20 border border-accent-blue/40 text-text-primary hover:bg-accent-blue/30">
                导出 JSON
              </button>
            </div>
          </div>
        </>
      )}
    </ModalShell>
  );
}
