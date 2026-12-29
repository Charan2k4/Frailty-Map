import { Brain, CircleHelp, Footprints, GlassWater, Moon, Utensils, Zap, type LucideIcon } from "lucide-react";
import { createElement } from "react";

const icons: Record<string, LucideIcon> = {
  mobility: Footprints,
  fatigue: Zap,
  appetite: Utensils,
  sleep: Moon,
  hydration: GlassWater,
  wellbeing: Brain,
};

/** Picture for an area of the check-in. Areas added later in Supabase get a general icon. */
export function SectionIcon({ section, className }: { section: string; className?: string }) {
  return createElement(icons[section] ?? CircleHelp, { "aria-hidden": true, className });
}
