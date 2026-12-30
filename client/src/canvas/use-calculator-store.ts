import { create } from 'zustand';

/** The shapes the calculator is open on; null while it is closed. */
export const useCalculatorStore = create<{ ids: string[] | null }>(() => ({
  ids: null,
}));

export const openCalculator = (ids: string[]) =>
  useCalculatorStore.setState({ ids });

export const closeCalculator = () => useCalculatorStore.setState({ ids: null });
