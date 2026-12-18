import { z } from "zod";

const jerseyNumberPlayerSchema = z.object({
  auctionLotId: z.string().min(1),
  playerName: z.string().min(1),
  jerseyNo: z.string().trim().refine((value) => {
    if (!value) return true;
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 && number <= 99;
  }, "Enter a whole number from 1 to 99, or leave the field blank."),
});

export const seasonTeamJerseyNumbersFormSchema = z.object({
  players: z.array(jerseyNumberPlayerSchema),
}).superRefine(({ players }, context) => {
  const playersByJerseyNumber = new Map<number, number[]>();

  players.forEach((player, index) => {
    if (!player.jerseyNo) return;
    const number = Number(player.jerseyNo);
    if (!Number.isInteger(number) || number < 1 || number > 99) return;

    const indexes = playersByJerseyNumber.get(number) ?? [];
    indexes.push(index);
    playersByJerseyNumber.set(number, indexes);
  });

  for (const [number, indexes] of playersByJerseyNumber) {
    if (indexes.length < 2) continue;

    for (const index of indexes) {
      const otherPlayerNames = indexes
        .filter((otherIndex) => otherIndex !== index)
        .map((otherIndex) => players[otherIndex].playerName);
      context.addIssue({
        code: "custom",
        path: ["players", index, "jerseyNo"],
        message: `Jersey number ${number} is already assigned to ${otherPlayerNames.join(", ")}. Choose a different number.`,
      });
    }
  }
});

export type SeasonTeamJerseyNumbersFormValues = z.infer<typeof seasonTeamJerseyNumbersFormSchema>;
