'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEMO_CATALOG } from '@/lib/demo/catalog';
import type { LookMutation } from '@/lib/look/mutations';
import { applyLookMutation } from '@/lib/look/reducer';
import { EMPTY_LOOK, type CatalogItem, type LookState } from '@/lib/look/types';

interface LookStore {
  look: LookState;
  items: Record<string, CatalogItem>;
  hydrated: boolean;
  dispatch: (mutation: LookMutation) => void;
  addItem: (item: CatalogItem, stack?: boolean) => void;
  markHydrated: () => void;
  reset: () => void;
}

const demoItems = Object.fromEntries(DEMO_CATALOG.map((item) => [item.itemId, item]));

export const useLookStore = create<LookStore>()(
  persist(
    (set) => ({
      look: EMPTY_LOOK,
      items: demoItems,
      hydrated: false,
      dispatch: (mutation) => set((state) => ({ look: applyLookMutation(state.look, mutation) })),
      addItem: (item, stack = true) => set((state) => ({
        items: { ...state.items, [item.itemId]: item },
        look: stack && item.slot
          ? applyLookMutation(state.look, { op: 'stack_item', slot: item.slot, itemId: item.itemId })
          : state.look,
      })),
      markHydrated: () => set({ hydrated: true }),
      reset: () => set({ look: EMPTY_LOOK, items: demoItems }),
    }),
    {
      name: 'wearirl-look-v2',
      version: 2,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ look: state.look, items: state.items }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<LookStore>;
        return {
          ...current,
          ...saved,
          items: { ...(saved.items ?? {}), ...demoItems },
          hydrated: false,
        };
      },
      onRehydrateStorage: () => (state) => state?.markHydrated(),
    },
  ),
);
