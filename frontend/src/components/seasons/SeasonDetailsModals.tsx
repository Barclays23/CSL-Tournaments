import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { SeasonConfigurationForm, type SeasonFormState } from "@/components/forms/SeasonConfigurationForm";
import type { Season, SeasonTeam } from "@/types/season.types";

interface SeasonDetailsModalsProps {
  selected: Season | null;
  editOpen: boolean;
  setEditOpen: (open: boolean) => void;
  editForm: SeasonFormState;
  setEditForm: Dispatch<SetStateAction<SeasonFormState>>;
  editable: boolean;
  saving: boolean;
  identityLocked: boolean;
  auctionRulesLocked: boolean;
  matchRulesLocked: boolean;
  hasFixtures: boolean;
  fixtureCount: number;
  handleEdit: (event: FormEvent<HTMLFormElement>) => void;
  recallTarget: SeasonTeam | null;
  setRecallTarget: Dispatch<SetStateAction<SeasonTeam | null>>;
  recallReason: string;
  setRecallReason: Dispatch<SetStateAction<string>>;
  submitRecall: (event: FormEvent<HTMLFormElement>) => void;
}

export function SeasonDetailsModals({
  selected,
  editOpen,
  setEditOpen,
  editForm,
  setEditForm,
  editable,
  saving,
  identityLocked,
  auctionRulesLocked,
  matchRulesLocked,
  hasFixtures,
  fixtureCount,
  handleEdit,
  recallTarget,
  setRecallTarget,
  recallReason,
  setRecallReason,
  submitRecall,
}: SeasonDetailsModalsProps) {
  return (
    <>
      <Modal
        open={editOpen && Boolean(selected)}
        title="Edit season configuration"
        description={
          selected
            ? "Update " +
              selected.name +
              ". Locked settings are explained in their respective sections."
            : undefined
        }
        onClose={() => setEditOpen(false)}
      >
        <SeasonConfigurationForm
          value={editForm}
          mode="edit"
          disabled={!editable || saving}
          identityLocked={identityLocked}
          auctionLocked={auctionRulesLocked}
          matchRulesLocked={matchRulesLocked}
          matchRulesLockReason={
            hasFixtures
              ? `Match and standings defaults are locked because this season already has ${fixtureCount} fixture(s). Existing match records will not be recalculated under changed rules.`
              : "Match and standings defaults are unavailable for editing in this Season lifecycle state."
          }
          onChange={(key, value) =>
            setEditForm((current) => ({ ...current, [key]: value }))
          }
          onSubmit={handleEdit}
          submitLabel="Save configuration"
          submitDisabled={
            !editForm.standingsTieBreakers.length ||
            editForm.iconPlayerLimit > editForm.teamSquadSize ||
            editForm.goalkeeperLimit > editForm.teamSquadSize ||
            (!matchRulesLocked &&
              (!Number.isSafeInteger(editForm.defaultMatchDurationMinutes) ||
                editForm.defaultMatchDurationMinutes < 10 ||
                editForm.defaultMatchDurationMinutes > 120 ||
                editForm.defaultMatchDurationMinutes % 2 !== 0 ||
                !Number.isSafeInteger(editForm.extraTimeDurationMinutes) ||
                editForm.extraTimeDurationMinutes <= 0 ||
                editForm.extraTimeDurationMinutes % 2 !== 0))
          }
        />
      </Modal>
      <Modal
        open={Boolean(recallTarget)}
        title="Recall / reinstate team"
        description={
          recallTarget
            ? `Enter the reason for reinstating ${recallTarget.displayName}. This reason will be saved in the team's participation history.`
            : undefined
        }
        onClose={() => setRecallTarget(null)}
      >
        <form className="grid gap-3" onSubmit={submitRecall}>
          <label className="grid gap-1.5 text-sm text-fg">
            Recall reason
            <Input
              autoFocus
              value={recallReason}
              onChange={(event) => setRecallReason(event.target.value)}
              placeholder="Enter a reason for recalling this team"
              required
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="surface"
              disabled={saving}
              onClick={() => setRecallTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || recallReason.trim().length < 3}
            >
              {saving ? "Saving…" : "Recall team"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}