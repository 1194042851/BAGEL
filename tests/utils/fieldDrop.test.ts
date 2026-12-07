import { describe, expect, it } from 'vitest';
import { addFieldToPlot } from '../../src/utils/fieldDrop';
import { DEFAULT_TIMESERIES_SETTINGS, useTimeSeriesPanelStore } from '../../src/store/panelUiStores';

const PLOT = 'plot:/a';

function reset() {
  useTimeSeriesPanelStore.setState({ byId: {} });
}

describe('addFieldToPlot', () => {
  it('adds one field with an alias derived from topic and field', () => {
    reset();
    addFieldToPlot(PLOT, { bagId: 'b1', topic: '/odom', field: 'twist.linear.x' }, 'twist.linear.x');
    const s = useTimeSeriesPanelStore.getState().byId[PLOT]!;
    expect(s.extraSeries).toHaveLength(1);
    expect(s.extraSeries[0]).toMatchObject({ bagId: 'b1', topic: '/odom', field: 'twist.linear.x' });
    expect(s.extraSeries[0].alias).toBe('odom_x');
  });

  it('de-duplicates the alias against an existing extra on the same panel', () => {
    reset();
    useTimeSeriesPanelStore.getState().update(PLOT, {
      extraSeries: [{ id: 'x', bagId: 'b1', topic: '/odom', field: 'twist.linear.x', alias: 'odom_x' }],
    });
    addFieldToPlot(PLOT, { bagId: 'b2', topic: '/odom', field: 'twist.linear.x' }, 'twist.linear.x');
    const s = useTimeSeriesPanelStore.getState().byId[PLOT]!;
    expect(s.extraSeries).toHaveLength(2);
    expect(s.extraSeries[1].alias).toBe('odom_x_2');
  });

  it('de-duplicates against expression ids too', () => {
    reset();
    useTimeSeriesPanelStore.getState().update(PLOT, {
      expressions: [{ id: 'odom_x', expr: 'x', label: 'x' }],
    });
    addFieldToPlot(PLOT, { bagId: 'b1', topic: '/odom', field: 'twist.linear.x' }, 'twist.linear.x');
    const s = useTimeSeriesPanelStore.getState().byId[PLOT]!;
    expect(s.extraSeries[0].alias).toBe('odom_x_2');
  });

  it('appends to whatever is already on the panel', () => {
    reset();
    useTimeSeriesPanelStore.setState({ byId: {} });
    addFieldToPlot(PLOT, { bagId: 'b1', topic: '/a', field: 'v' }, 'v');
    addFieldToPlot(PLOT, { bagId: 'b1', topic: '/b', field: 'v' }, 'v');
    const s = useTimeSeriesPanelStore.getState().byId[PLOT]!;
    expect(s.extraSeries.map((d) => d.alias)).toEqual(['a_v', 'b_v']);
    // Defaults untouched otherwise.
    expect(s.xyX).toBe(DEFAULT_TIMESERIES_SETTINGS.xyX);
  });
});
