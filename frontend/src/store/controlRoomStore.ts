/**
 * Zustand store for the control room. State shape: storeTypes.ts. Incoming messages go through
 * applyEnvelopes(); everything else here is a controller or UI action.
 */
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { SCENARIOS } from '@/data/scenarios/scenarioCatalog';
import type { ScenarioId } from '@/data/scenarios/scenarioTypes';
import type { DemoTrigger, Envelope, StationId } from '@/types/contracts';
import { addTimeline, addToast, applyEnvelopes, removeToastsFor } from './applyEnvelope';
import { createInitialState, createSessionState } from './initialState';
import type { ControlRoomState, DockTab, MapLayerId, Theme } from './storeTypes';
import { sendAction } from './streamBridge';

export interface ControlRoomActions {
  /** Apply a batch of validated envelopes (called by the stream bridge). */
  receive: (envelopes: Envelope[], invalidCount?: number) => void;

  // Plan
  approvePlan: () => void;
  startEditingPlan: () => void;
  setPlanEdit: (busId: string, corridorId: string | null) => void;
  finishEditingPlan: () => void;
  cancelEditingPlan: () => void;
  rejectPlan: (reason: string) => void;
  dismissPlanConflict: () => void;

  // Live operation
  respondToRebalance: (suggestionId: string, accept: boolean) => void;
  acknowledgeEscalation: (escalationId: string) => void;
  closeIncident: () => void;

  // Selection and UI
  selectStation: (id: string) => void;
  selectBus: (id: string) => void;
  clearSelection: () => void;
  setDockTab: (tab: DockTab) => void;
  toggleDock: () => void;
  setLeftCollapsed: (collapsed: boolean) => void;
  setRightCollapsed: (collapsed: boolean) => void;
  toggleStationSort: () => void;
  toggleMapLayer: (layer: MapLayerId) => void;
  setTheme: (theme: Theme) => void;
  setDemoControlsOpen: (open: boolean) => void;
  setPassengerPreviewOpen: (open: boolean, stationId?: StationId) => void;
  openPipelineStage: (stageId: string | undefined) => void;
  setRejectDialogOpen: (open: boolean) => void;
  focusBusSearch: () => void;
  locateOnMap: (kind: 'station' | 'bus', id: string) => void;
  dismissToast: (id: string) => void;

  // Demo controls (mock stream or backend demo API)
  loadScenario: (scenarioId: ScenarioId, then?: DemoTrigger) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
  setSeed: (seed: number) => void;
  triggerDemo: (trigger: DemoTrigger) => void;
}

export type ControlRoomStore = ControlRoomState & ControlRoomActions;

export const useControlRoomStore = create<ControlRoomStore>()(
  immer((set, get) => ({
    ...createInitialState(),

    receive: (envelopes, invalidCount = 0) =>
      set((s) => {
        applyEnvelopes(s, envelopes);
        s.invalidMessages += invalidCount;
        if (envelopes.length > 0) s.lastMessageAt = Date.now();
      }),

    // -----------------------------------------------------------------------
    // Plan
    // -----------------------------------------------------------------------
    approvePlan: () => {
      const plan = get().plan;
      if (!plan || (plan.status !== 'proposed' && plan.status !== 'editing')) return;
      set((s) => {
        s.plan!.status = 'approving';
        addTimeline(s, {
          ts: s.simClock.now ?? new Date().toISOString(),
          kind: 'action',
          tone: 'success',
          message: `Plan ${plan.plan_id} approved by controller (${plan.assignments.length} buses)`,
        });
      });
      sendAction({ action: 'plan.approve', payload: { plan_id: plan.plan_id } });
    },

    startEditingPlan: () =>
      set((s) => {
        if (s.plan && s.plan.status === 'proposed') {
          s.plan.status = 'editing';
          s.plan.edits = {};
        }
      }),

    setPlanEdit: (busId, corridorId) =>
      set((s) => {
        if (!s.plan || s.plan.status !== 'editing') return;
        const original = s.plan.assignments.find((a) => a.bus_id === busId)?.corridor_id ?? null;
        if (original === corridorId) delete s.plan.edits[busId];
        else s.plan.edits[busId] = corridorId;
      }),

    finishEditingPlan: () => {
      const plan = get().plan;
      if (!plan || plan.status !== 'editing') return;
      const changes = Object.entries(plan.edits).map(([bus_id, to_corridor]) => ({
        bus_id,
        to_corridor,
      }));
      set((s) => {
        s.plan!.status = 'proposed';
        s.plan!.awaitingRecalc = changes.length > 0;
        if (changes.length) {
          addTimeline(s, {
            ts: s.simClock.now ?? new Date().toISOString(),
            kind: 'action',
            tone: 'info',
            message: `Plan ${plan.plan_id} edited: ${changes.length} bus change${changes.length > 1 ? 's' : ''}`,
          });
        }
      });
      if (changes.length)
        sendAction({ action: 'plan.edit', payload: { plan_id: plan.plan_id, changes } });
    },

    cancelEditingPlan: () =>
      set((s) => {
        if (s.plan?.status === 'editing') {
          s.plan.status = 'proposed';
          s.plan.edits = {};
        }
      }),

    rejectPlan: (reason) => {
      const plan = get().plan;
      if (!plan) return;
      const text = reason.trim() || 'Controller deferred dispatch';
      set((s) => {
        s.plan!.status = 'rejected';
        s.ui.rejectDialogOpen = false;
        addTimeline(s, {
          ts: s.simClock.now ?? new Date().toISOString(),
          kind: 'action',
          tone: 'warning',
          message: `Plan ${plan.plan_id} rejected: ${text}`,
        });
        addToast(s, { tone: 'warning', title: 'Plan rejected', description: text });
      });
      sendAction({ action: 'plan.reject', payload: { plan_id: plan.plan_id, reason: text } });
    },

    dismissPlanConflict: () =>
      set((s) => {
        if (s.plan) s.plan.conflict = undefined;
      }),

    // -----------------------------------------------------------------------
    // Live operation
    // -----------------------------------------------------------------------
    respondToRebalance: (suggestionId, accept) => {
      const suggestion = get().suggestions[suggestionId];
      if (!suggestion || suggestion.status !== 'pending') return;
      set((s) => {
        s.suggestions[suggestionId].status = accept ? 'accepted' : 'dismissed';
        removeToastsFor(s, suggestionId);
        addTimeline(s, {
          ts: s.simClock.now ?? new Date().toISOString(),
          kind: 'rebalance',
          tone: accept ? 'success' : 'neutral',
          message: accept
            ? `Rebalance accepted: ${suggestion.bus_ids.length} buses ${suggestion.from} → ${suggestion.to}`
            : `Rebalance dismissed (${suggestion.from} → ${suggestion.to})`,
        });
        if (accept) {
          addToast(s, {
            tone: 'success',
            title: `${suggestion.bus_ids.length} buses rebalanced`,
            description: `Moving ${suggestion.from} → ${suggestion.to}.`,
          });
        }
      });
      sendAction({ action: 'rebalance.respond', payload: { suggestion_id: suggestionId, accept } });
    },

    acknowledgeEscalation: (escalationId) =>
      set((s) => {
        const e = s.escalations.find((x) => x.escalation_id === escalationId);
        if (e) e.acknowledged = true;
      }),

    closeIncident: () => {
      const id = get().incident.id ?? get().summary?.incident_id;
      set((s) => {
        Object.assign(s, createSessionState(), { connection: s.connection });
        s.ui.selected = undefined;
      });
      if (id) sendAction({ action: 'incident.close', payload: { incident_id: id } });
    },

    // -----------------------------------------------------------------------
    // Selection and UI
    // -----------------------------------------------------------------------
    selectStation: (id) =>
      set((s) => {
        s.ui.selected = { kind: 'station', id };
        s.ui.rightCollapsed = false;
      }),
    selectBus: (id) =>
      set((s) => {
        s.ui.selected = { kind: 'bus', id };
        s.ui.rightCollapsed = false;
      }),
    clearSelection: () =>
      set((s) => {
        s.ui.selected = undefined;
      }),
    setDockTab: (tab) =>
      set((s) => {
        s.ui.dockTab = tab;
        s.ui.dockCollapsed = false;
      }),
    toggleDock: () =>
      set((s) => {
        s.ui.dockCollapsed = !s.ui.dockCollapsed;
      }),
    setLeftCollapsed: (collapsed) =>
      set((s) => {
        s.ui.leftCollapsed = collapsed;
      }),
    setRightCollapsed: (collapsed) =>
      set((s) => {
        s.ui.rightCollapsed = collapsed;
      }),
    toggleStationSort: () =>
      set((s) => {
        s.ui.stationSort = s.ui.stationSort === 'line' ? 'severity' : 'line';
      }),
    toggleMapLayer: (layer) =>
      set((s) => {
        s.ui.mapLayers[layer] = !s.ui.mapLayers[layer];
      }),
    setTheme: (theme) =>
      set((s) => {
        s.ui.theme = theme;
      }),
    setDemoControlsOpen: (open) =>
      set((s) => {
        s.ui.demoControlsOpen = open;
      }),
    setPassengerPreviewOpen: (open, stationId) =>
      set((s) => {
        s.ui.passengerPreviewOpen = open;
        if (stationId) s.ui.passengerStationId = stationId;
      }),
    openPipelineStage: (stageId) =>
      set((s) => {
        s.ui.pipelineStageOpen = stageId;
      }),
    setRejectDialogOpen: (open) =>
      set((s) => {
        s.ui.rejectDialogOpen = open;
      }),
    focusBusSearch: () =>
      set((s) => {
        s.ui.dockTab = 'pool';
        s.ui.dockCollapsed = false;
        s.ui.busSearchFocusToken += 1;
      }),
    locateOnMap: (kind, id) =>
      set((s) => {
        s.ui.mapFocus = { kind, id, token: (s.ui.mapFocus?.token ?? 0) + 1 };
      }),
    dismissToast: (id) =>
      set((s) => {
        s.toasts = s.toasts.filter((t) => t.id !== id);
      }),

    // -----------------------------------------------------------------------
    // Demo controls
    // -----------------------------------------------------------------------
    loadScenario: (scenarioId, then) => {
      const { demo } = get();
      set((s) => {
        Object.assign(s, createSessionState(), { connection: s.connection });
        s.ui.selected = SCENARIOS[scenarioId]?.focus;
        if (s.ui.selected) s.ui.rightCollapsed = false;
        s.demo.scenarioId = scenarioId;
        s.demo.startTrigger = then;
        s.demo.playing = true;
      });
      sendAction({
        action: 'demo.control',
        payload: { action: 'reset', scenario: scenarioId, speed: demo.speed, seed: demo.seed },
      });
      if (then)
        sendAction({ action: 'demo.control', payload: { action: 'trigger', trigger: then } });
    },
    setPlaying: (playing) => {
      set((s) => {
        s.demo.playing = playing;
      });
      sendAction({ action: 'demo.control', payload: { action: playing ? 'start' : 'pause' } });
    },
    setSpeed: (speed) => {
      set((s) => {
        s.demo.speed = speed;
      });
      sendAction({
        action: 'demo.control',
        payload: { action: get().demo.playing ? 'start' : 'pause', speed },
      });
    },
    setSeed: (seed) =>
      set((s) => {
        s.demo.seed = seed;
      }),
    triggerDemo: (trigger) =>
      sendAction({ action: 'demo.control', payload: { action: 'trigger', trigger } }),
  })),
);
