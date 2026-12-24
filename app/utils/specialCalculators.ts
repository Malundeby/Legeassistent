export type SpecialCalcTab = "date" | "med" | "pregnancy";

export const specialCalcIdToTab: Record<string, SpecialCalcTab> = {
  "date-calculator": "date",
  "medication-calculator": "med",
  "pregnancy-calculator": "pregnancy"
};

export const specialCalcTabTitle: Record<SpecialCalcTab, string> = {
  date: "Datokalkulator",
  med: "Legemiddelberegner",
  pregnancy: "Svangerskapsmodulen"
};

export const getSpecialCalcTab = (id: string): SpecialCalcTab | null => {
  return specialCalcIdToTab[id] ?? null;
};
