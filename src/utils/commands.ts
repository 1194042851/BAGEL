/**
 * The command list behind the palette.
 *
 * Kept separate from the component so the assembly is pure and testable, and
 * so the list can be reasoned about without rendering anything. Every entry
 * calls an existing store action: the palette adds **discovery**, not
 * behaviour. If a command here does something the toolbar does not already do,
 * that is a bug in the command, not a gap in the palette.
 */

import { useBagStore, resolveBagEntry } from '../store/bagStore';
import { useLayoutStore } from '../store/layoutStore';
import { usePlayheadStore } from '../store/playheadStore';
import { useThemeStore } from '../store/themeStore';
import { useUiStore } from '../store/uiStore';
import { useAnnotationStore } from '../store/annotationStore';
import { usePresetStore } from '../store/presetStore';
import { panelOptionsFor, KIND_PALETTE_LABEL } from '../utils/panelOptions';
import { exportLabels } from './labelsExport';
import { BUNDLED_TOURS, SAMPLE_FILE_NAME, startTourFromUrl } from './tourRunner';

export type CommandGroup = '话题' | '操作' | '跳转' | '导览';

export interface Command {
  id: string;
  /** Primary text. */
  label: string;
  /** Secondary text shown right-aligned. */
  hint?: string;
  group: CommandGroup;
  /** Extra text the fuzzy matcher searches but that is not displayed. */
  keywords?: string[];
  run: () => void;
}

/**
 * Seconds parsed out of a typed query, so `12.5` jumps the playhead.
 *
 * Only when the query is *nothing but* a number, otherwise every command
 * containing a digit would grow a time-jump twin.
 */
export function parseTimeQuery(query: string): number | null {
  const trimmed = query.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** Seek to an absolute second within the bag, clamped by the playhead store. */
function seekToSeconds(seconds: number): void {
  const playhead = usePlayheadStore.getState();
  // Absolute times in the palette are relative to the bag start, matching how
  // the timeline and the URL hash both present time.
  playhead.seek(playhead.startNs + BigInt(Math.round(seconds * 1e9)));
}

export function buildCommands(query = ''): Command[] {
  const commands: Command[] = [];
  const bagState = useBagStore.getState();
  const bag = bagState.bag;

  // Topic commands: one per (topic, panel kind) pair, matching the sidebar's
  // quick-open buttons exactly rather than inventing a second mapping.
  if (bag) {
    const focusBagId = bagState.focusBagId;
    const entry = resolveBagEntry(bagState, focusBagId);
    for (const topic of entry?.summary.topics ?? []) {
      for (const kind of panelOptionsFor(topic)) {
        commands.push({
          id: `topic:${focusBagId ?? ''}:${topic.name}:${kind}`,
          label: `在${KIND_PALETTE_LABEL[kind]}中打开 ${topic.name}`,
          hint: topic.type,
          group: '话题',
          keywords: [topic.name, topic.type, KIND_PALETTE_LABEL[kind]],
          run: () =>
            useLayoutStore.getState().openPanel({
              kind,
              topicName: topic.name,
              type: topic.type,
              bagId: focusBagId ?? undefined,
            }),
        });
      }
    }
  }

  const focusedEntry = resolveBagEntry(bagState, bagState.focusBagId);
  const bagIsLive = focusedEntry?.kind === 'live';
  const { startNs, endNs } = usePlayheadStore.getState();
  const durationSec = Number(endNs - startNs) / 1e9;

  // Navigation: typed numbers, bookmarks, and the two ends of the timeline.
  const timeTarget = parseTimeQuery(query);
  if (timeTarget !== null) {
    commands.push({
      id: 'goto:time',
      label: `跳转到 ${timeTarget} 秒`,
      hint: `共 ${durationSec.toFixed(1)} 秒`,
      group: '跳转',
      keywords: ['seek', 'time', 'jump'],
      run: () => seekToSeconds(timeTarget),
    });
  }

  for (const annotation of useAnnotationStore.getState().annotations) {
    const seconds = Number(annotation.timeNs - usePlayheadStore.getState().startNs) / 1e9;
    commands.push({
      id: `bookmark:${annotation.id}`,
      label: `跳转到书签“${annotation.label}”`,
      hint: `${seconds.toFixed(2)}s`,
      group: '跳转',
      keywords: ['bookmark', 'jump', annotation.label],
      run: () => seekToSeconds(seconds),
    });
  }

  commands.push({
    id: 'goto:start',
    label: '跳转到数据包开头',
    hint: 'Home',
    group: '跳转',
    keywords: ['begin', 'home'],
    run: () => usePlayheadStore.getState().seek(usePlayheadStore.getState().startNs),
  });
  commands.push({
    id: 'goto:end',
    label: '跳转到数据包末尾',
    hint: 'End',
    group: '跳转',
    keywords: ['finish', 'end'],
    run: () => usePlayheadStore.getState().seek(usePlayheadStore.getState().endNs),
  });

  commands.push(
    {
      id: 'action:theme',
      label: '切换浅色 / 深色主题',
      group: '操作',
      keywords: ['appearance', 'dark', 'light'],
      run: () => useThemeStore.getState().toggleTheme(),
    },
    {
      id: 'action:bookmark',
      label: '在当前播放位置添加书签',
      hint: 'M',
      group: '操作',
      keywords: ['marker', 'annotate'],
      run: () => useAnnotationStore.getState().addAnnotation(usePlayheadStore.getState().timeNs, ''),
    },
    {
      id: 'action:undo-close',
      label: '重新打开上次关闭的面板',
      hint: 'Cmd/Ctrl + Z',
      group: '操作',
      keywords: ['undo', 'restore'],
      run: () => useLayoutStore.getState().reopenLastClosed(),
    },
    {
      id: 'action:bag-edit',
      label: '编辑数据包（裁剪、筛选话题、导出 MCAP）',
      group: '操作',
      keywords: ['trim', 'clip', 'export'],
      run: () => useUiStore.getState().setModal('bag-edit'),
    },
    {
      id: 'action:clip-export',
      label: '将面板导出为视频或 PNG 压缩包',
      group: '操作',
      keywords: ['record', 'video', 'mp4', 'png'],
      run: () => useUiStore.getState().setModal('clip-export'),
    },
    {
      id: 'action:urdf',
      label: '加载机器人模型（URDF）',
      group: '操作',
      keywords: ['robot', 'mesh'],
      run: () => useUiStore.getState().setModal('urdf-load'),
    },
    {
      id: 'action:share',
      label: '分享当前视图（链接或徽章）',
      hint: '数据集徽章',
      group: '操作',
      keywords: ['link', 'url', 'embed', 'badge'],
      run: () => useUiStore.getState().setModal('share'),
    },
    {
      id: 'action:health',
      label: '打开数据包健康面板',
      group: '操作',
      keywords: ['diagnostics', 'hz', 'jitter', 'gaps'],
      run: () =>
        useLayoutStore.getState().openPanel({
          kind: 'health',
          topicName: '__health__',
          type: '',
          bagId: useBagStore.getState().focusBagId ?? undefined,
        }),
    },
    {
      id: 'action:play-pause',
      label: '播放 / 暂停',
      hint: 'Space',
      group: '操作',
      keywords: ['playback', 'run'],
      run: () => usePlayheadStore.getState().setPlaying(!usePlayheadStore.getState().playing),
    },
    {
      id: 'action:close-all',
      label: '关闭所有面板',
      hint: 'Shift + Esc',
      group: '操作',
      keywords: ['clear', 'reset'],
      run: () => useLayoutStore.getState().closeAllPanels(),
    },
    {
      id: 'action:shortcuts',
      label: '显示键盘快捷键',
      hint: '?',
      group: '操作',
      keywords: ['help', 'keys', 'hotkeys'],
      run: () => useUiStore.getState().setModal('shortcuts'),
    },
  );

  // Presets are user data, so they are appended after the built-ins rather than
  // hard-coded: an empty preset list contributes nothing.
  for (const preset of usePresetStore.getState().presets) {
    commands.push({
      id: `preset:${preset.id}`,
      label: `应用布局预设“${preset.name}”`,
      group: '操作',
      keywords: ['layout', 'preset', preset.name],
      run: () => usePresetStore.getState().applyPreset(preset.id),
    });
  }

  // Loading another bag returns to the landing page, which owns file and URL
  // input. Doing it from here means the palette cannot get stuck on a workspace
  // the user wants to leave.
  commands.push({
    id: 'action:open-bag',
    label: '打开其他数据包',
    group: '操作',
    keywords: ['load', 'file', 'browse'],
    run: () => useBagStore.getState().clearAll(),
  });

  // Driving only makes sense for a live connection, so it is offered only then.
  if (bagState.bags.get(bagState.focusBagId ?? '')?.kind === 'live') {
    commands.push({
      id: 'action:control',
      label: '机器人控制：从浏览器驾驶',
      hint: '启用后才生效',
      group: '操作',
      keywords: ['teleop', 'drive', 'joystick', 'cmd_vel', 'publish', 'twist'],
      run: () => useUiStore.getState().setControlOpen(true),
    });
  }

  commands.push(
    {
      id: 'action:labels',
      label: '标签：列表、标注与导出',
      hint: '书签与时间区间',
      group: '操作',
      keywords: ['label', 'annotate', 'bookmark', 'range', 'note', 'training'],
      run: () => useUiStore.getState().setModal('labels'),
    },
    {
      id: 'action:frames',
      label: '将视频帧导出为图片',
      hint: 'PNG 或 JPEG 压缩包，附时间 CSV',
      group: '操作',
      keywords: ['frames', 'images', 'export', 'dataset', 'training', 'png', 'jpeg', 'pcd'],
      run: () => useUiStore.getState().openFrameExport(),
    },
    {
      id: 'action:labels-csv',
      label: '将标签导出为 CSV',
      group: '操作',
      keywords: ['label', 'export', 'spreadsheet', 'annotations'],
      run: () => exportLabels('csv'),
    },
    {
      id: 'action:labels-json',
      label: '将标签导出为 JSON',
      group: '操作',
      keywords: ['label', 'export', 'annotations'],
      run: () => exportLabels('json'),
    },
  );

  if (!bagIsLive) {
    commands.push({
      id: 'action:connect-live',
      label: '连接实时机器人',
      hint: 'ws:// or wss://',
      group: '操作',
      keywords: ['websocket', 'live', 'bridge', 'rosbridge'],
      run: () => requestLiveTab(),
    });
  }

  // Guided tours run on the sample bag, so offer them only where that is safe:
  // with the sample open, or with nothing open (the tour then opens the sample).
  // Never over a bag the person opened themselves.
  if (!bag || bag.fileName === SAMPLE_FILE_NAME) {
    for (const tour of BUNDLED_TOURS) {
      commands.push({
        id: `tour:${tour.id}`,
        label: `引导教程：${tour.title}`,
        hint: tour.description,
        group: '导览',
        keywords: ['tour', 'learn', 'tutorial', 'teach', 'guide', tour.title],
        run: () => void startTourFromUrl(tour.id),
      });
    }
  }

  return commands;
}

/**
 * Clear the workspace so the landing page returns, remembering that the live
 * tab was the one asked for.
 *
 * The live input lives on the landing page rather than in a modal, so the
 * palette cannot open it directly. A one-shot sessionStorage flag lets
 * LandingPage pick the right tab on mount without threading a cross-component
 * prop through the store, and it is consumed rather than left to expire so a
 * later visit does not reopen on the live tab by accident.
 */
export const PENDING_LIVE_TAB_KEY = 'bagel:pending-live-tab';

export function requestLiveTab(): void {
  useBagStore.getState().clearAll();
  try {
    window.sessionStorage.setItem(PENDING_LIVE_TAB_KEY, '1');
  } catch {
    // sessionStorage can throw in sandboxed iframes; the landing page then
    // opens on its default tab, which is not a failure worth surfacing.
  }
}

/** Read and clear the flag. Returns false when there was nothing pending. */
export function consumePendingLiveTab(): boolean {
  try {
    if (window.sessionStorage.getItem(PENDING_LIVE_TAB_KEY) !== '1') return false;
    window.sessionStorage.removeItem(PENDING_LIVE_TAB_KEY);
    return true;
  } catch {
    return false;
  }
}
