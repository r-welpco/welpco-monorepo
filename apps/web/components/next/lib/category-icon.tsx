import { categoryKind, type CategoryKind } from "@welpco/domain";
import { LayoutGrid } from "lucide-react";
import { ServiceSymbol, type ServiceSymbolName } from "@/components/service-symbol";

const symbols: Record<CategoryKind, ServiceSymbolName | null> = {
  pets: "paw",
  learning: "book",
  outdoors: "leaf",
  wellness: "apple",
  events: "star",
  cleaning: "home",
  home: "plug",
  care: "heart",
  other: null,
};

export function CategoryIcon({ name, size = 18 }: { name: string; size?: number }) {
  const icon = symbols[categoryKind(name)];
  return icon ? <ServiceSymbol name={icon} size={size} /> : <LayoutGrid size={size} aria-hidden />;
}
