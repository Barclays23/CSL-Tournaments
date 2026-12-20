import { z } from "zod";

export const profileEmailSchema = z
  .email("Enter a valid email address")
  .trim()
  .toLowerCase();
