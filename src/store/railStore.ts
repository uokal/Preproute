import { create } from "zustand";

export type RailQuestion = {
  id: number;
  status: "pending" | "current" | "completed";
};

const buildQuestions = (completedCount: number, totalQuestions: number): RailQuestion[] =>
  Array.from({ length: Math.max(totalQuestions, completedCount) }, (_, i) => ({
    id: i + 1,
    status: i < completedCount ? "completed" : i === completedCount ? "current" : "pending"
  }));

type RailState = {
  visible: boolean;
  totalQuestions: number;
  doneCount: number;
  activeIndex: number | null;
  hasUnsavedForm: boolean;
  questions: RailQuestion[];
  set: (data: Partial<Pick<RailState, "visible" | "totalQuestions" | "doneCount">>) => void;
  setActiveIndex: (index: number | null) => void;
  setHasUnsavedForm: (hasUnsavedForm: boolean) => void;
  clear: () => void;
};

export const useRailStore = create<RailState>((set) => ({
  visible: false,
  totalQuestions: 0,
  doneCount: 0,
  activeIndex: null,
  hasUnsavedForm: false,
  questions: [],
  set: (data) =>
    set((s) => {
      const next = { ...s, ...data };
      if (data.doneCount !== undefined || data.totalQuestions !== undefined) {
        next.questions = buildQuestions(next.doneCount, next.totalQuestions);
      }
      return next;
    }),
  setActiveIndex: (activeIndex) => set({ activeIndex }),
  setHasUnsavedForm: (hasUnsavedForm) => set({ hasUnsavedForm }),
  clear: () => set({ visible: false, totalQuestions: 0, doneCount: 0, activeIndex: null, hasUnsavedForm: false, questions: [] }),
}));
