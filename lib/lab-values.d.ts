export type LabPanelId =
  | "electrolytes-abg"
  | "serum-chemistry"
  | "hematology"
  | "coagulation"
  | "urine"
  | "csf";

export type LabUnitSystem = "conventional" | "si";

export type LabPanelMeta = {
  id: LabPanelId;
  label: string;
};

export type LabMeasurement = {
  range: string;
  unit: string;
};

export type LabValueEntry = {
  id: string;
  panel: LabPanelId;
  name: string;
  aliases: readonly string[];
  conventional: LabMeasurement;
  si: LabMeasurement;
};

export declare const LAB_PANELS: readonly LabPanelMeta[];
export declare const LAB_VALUES: readonly LabValueEntry[];
export declare function filterLabValues(query: string): LabValueEntry[];
export declare function groupLabValuesByPanel(
  entries: readonly LabValueEntry[],
): Array<{ id: LabPanelId; label: string; items: LabValueEntry[] }>;
