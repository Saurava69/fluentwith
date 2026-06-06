import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { VocabUpgrade } from "@/lib/schemas/analysis";

const REGISTER_TONE: Record<VocabUpgrade["register"], "neutral" | "indigo" | "good"> = {
  casual: "neutral",
  neutral: "indigo",
  formal: "good",
};

export function VocabUpgrades({ upgrades }: { upgrades: VocabUpgrade[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {upgrades.map((u, i) => (
        <Card key={i}>
          <CardBody className="flex flex-col gap-3 pt-5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm text-[var(--color-mute)] line-through">{u.said}</div>
              <Badge tone={REGISTER_TONE[u.register]}>{u.register}</Badge>
            </div>
            <div className="text-base font-semibold leading-snug text-[var(--color-ink)]">{u.upgrade}</div>
            <div className="text-sm text-[var(--color-ink-2)]">{u.whenToUse}</div>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
