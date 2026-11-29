import type { ComponentProps } from "react";
import { Drawer } from "@/components/ui/Drawer";
import { SeasonMatchForm } from "@/components/forms/SeasonMatchForm";

interface MatchFixtureEditDrawerProps { open: boolean; saving: boolean; onClose: () => void; formProps: ComponentProps<typeof SeasonMatchForm>; }
export function MatchFixtureEditDrawer({ open, saving, onClose, formProps }: MatchFixtureEditDrawerProps) {
  return (
    <Drawer open={open} title="Edit fixture" onClose={onClose} loading={saving} loadingLabel="Saving fixture...">
      <SeasonMatchForm {...formProps} />
    </Drawer>
  );
}
