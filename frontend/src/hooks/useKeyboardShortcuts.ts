import { useEffect } from 'react';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectRightPanelMode } from '@/store/selectors';

/**
 * Keyboard shortcuts (brief 7.6): A approve · E edit · Esc close · / search buses ·
 * 1/2/3 dock tabs.
 */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      const s = useControlRoomStore.getState();

      if (e.key === 'Escape') {
        if (s.ui.rejectDialogOpen) s.setRejectDialogOpen(false);
        else if (s.ui.pipelineStageOpen) s.openPipelineStage(undefined);
        else if (s.ui.passengerPreviewOpen) s.setPassengerPreviewOpen(false);
        else if (s.ui.demoControlsOpen) s.setDemoControlsOpen(false);
        else if (s.plan?.status === 'editing') s.cancelEditingPlan();
        else if (s.ui.selected) s.clearSelection();
        if (typing) (target as HTMLElement).blur();
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const anyModal =
        s.ui.rejectDialogOpen ||
        s.ui.pipelineStageOpen ||
        s.ui.passengerPreviewOpen ||
        s.ui.demoControlsOpen;
      if (anyModal) return;

      const mode = selectRightPanelMode(s);
      switch (e.key.toLowerCase()) {
        case 'a':
          if (mode === 'plan-review' || mode === 'plan-edit') {
            if (mode === 'plan-edit') s.finishEditingPlan();
            s.approvePlan();
          }
          break;
        case 'e':
          if (mode === 'plan-review') s.startEditingPlan();
          else if (mode === 'plan-edit') s.finishEditingPlan();
          break;
        case '/':
          e.preventDefault();
          s.focusBusSearch();
          break;
        case '1':
          s.setDockTab('timeline');
          break;
        case '2':
          s.setDockTab('pipeline');
          break;
        case '3':
          s.setDockTab('pool');
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
