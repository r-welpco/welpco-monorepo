import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Palette } from "lucide-react";
import { useTranslations } from "next-intl";
import { calendarColors, calendarKinds, paletteNames, type CalendarPalette } from "@welpco/domain";
import { saveCalendarPalette } from "@/lib/services/profile-service";
import { Btn } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";

export function CalendarColors({ saved, draft, setDraft, dark, queryKey }: {
  saved: CalendarPalette;
  draft: CalendarPalette | null;
  setDraft: (name: CalendarPalette | null) => void;
  dark: boolean;
  queryKey: readonly string[];
}) {
  const t = useTranslations("next.profile.panels.availability");
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: saveCalendarPalette,
    onSuccess: (name) => {
      client.setQueryData(queryKey, name);
      setDraft(null);
    },
  });
  const name = draft ?? saved;
  const colors = calendarColors(name, dark);

  function close() {
    setDraft(null);
    save.reset();
  }

  return <>
    <Btn size="sm" variant="secondary" aria-haspopup="dialog" aria-label={t("palette.title")}
      title={t("palette.title")} onClick={() => setDraft(saved)}>
      <Palette size={17} aria-hidden /><span className="nx-palette-name">{t(`palette.${name}`)}</span>
    </Btn>
    <Dialog size="sm" title={t("palette.title")} open={draft !== null} busy={save.isPending} onOpenChange={close}
      footer={<>
        <Btn variant="secondary" disabled={save.isPending || name === "classic"}
          onClick={() => setDraft("classic")}>{t("palette.reset")}</Btn>
        <Btn loading={save.isPending} onClick={() => name === saved ? close() : save.mutate(name)}>
          {t("palette.done")}
        </Btn>
      </>}>
      <div className="nx-palette-grid">
        {paletteNames.map((id) => {
          const tones = calendarColors(id, dark);
          return <button type="button" key={id} disabled={save.isPending} aria-pressed={name === id}
            onClick={() => setDraft(id)}>
            <span className="nx-palette-sample" aria-hidden>
              {calendarKinds.map((kind) => <i key={kind} style={{
                backgroundColor: tones[kind].background, borderColor: tones[kind].accent,
              }} />)}
            </span>
            {t(`palette.${id}`)}{id === name && <Check size={17} aria-hidden />}
          </button>;
        })}
      </div>
      <div className="nx-palette-grid nx-palette-status">
        {calendarKinds.map((kind) => <span key={kind} style={{
          backgroundColor: colors[kind].background, color: colors[kind].text, borderColor: colors[kind].accent,
        }}>{t(`grid.${kind}`)}</span>)}
      </div>
      {save.isError && <p role="alert" className="nx-error">{t("palette.error")}</p>}
    </Dialog>
  </>;
}
