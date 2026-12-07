import { useLayoutStore, panelLeafId, type LayoutNode, type PanelLeaf } from '../../../store/layoutStore';
import { useTimeSeriesPanelStore } from '../../../store/panelUiStores';
import { addFieldToPlot, type FieldDropPayload } from '../../../utils/fieldDrop';

/**
 * Choose which open plot a field goes into, or create a new one. Only used by
 * the "+" button - dragging a field onto a plot already picks the target.
 */
export function PlotTargetPicker({
  payload,
  onClose,
}: {
  payload: FieldDropPayload;
  onClose: () => void;
}) {
  const root = useLayoutStore((s) => s.root);
  const plots = collectPlots(root);
  const field = payload.field!;

  const openNew = () => {
    const { openPanel } = useLayoutStore.getState();
    openPanel({ kind: 'plot', topicName: payload.topic, type: '', bagId: payload.bagId });
    const plotId = panelLeafId('plot', payload.topic, payload.bagId);
    // Start the new plot showing only what the user adds, not every field of the
    // anchor topic. `onlyFields: []` hides all primary fields; extras added next
    // are keyed by alias and stay visible.
    useTimeSeriesPanelStore.getState().update(plotId, { onlyFields: [] });
    addFieldToPlot(plotId, payload, field);
    onClose();
  };

  return (
    <div className="ml-6 my-1 rounded-md border border-border bg-surface p-1.5 space-y-0.5" role="menu">
      <p className="px-1 text-[10px] text-text-muted mono">添加到</p>
      {plots.length === 0 && (
        <p className="px-1 text-[11px] text-text-muted">当前没有打开的曲线面板</p>
      )}
      {plots.map((leaf: PanelLeaf) => (
        <button
          key={leaf.id}
          role="menuitem"
          onClick={() => {
            addFieldToPlot(leaf.id, payload, field);
            onClose();
          }}
          className="w-full text-left px-2 py-1 rounded text-[11px] mono text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors truncate"
        >
          {leaf.topicName}
        </button>
      ))}
      <button
        role="menuitem"
        onClick={openNew}
        className="w-full text-left px-2 py-1 rounded text-[11px] mono text-accent-blue hover:bg-accent-blue/10 transition-colors"
      >
        + 新建曲线面板
      </button>
    </div>
  );
}

function collectPlots(node: LayoutNode | null): PanelLeaf[] {
  if (!node) return [];
  if (node.node === 'panel') return node.kind === 'plot' ? [node] : [];
  return node.children.flatMap(collectPlots);
}
