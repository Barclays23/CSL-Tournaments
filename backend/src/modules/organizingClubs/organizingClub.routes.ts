import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.middleware.js";
import { requireAdmin } from "../../middlewares/authorizeAdmin.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { organizingClubController } from "../../container/dependencies.js";
import { organizingClubCreateSchema, organizingClubQuerySchema, organizingClubUpdateSchema } from "./organizingClub.schema.js";

export const organizingClubRouter = Router();

organizingClubRouter.use(authenticate, requireAdmin);
organizingClubRouter.get("/", validate(organizingClubQuerySchema, "query"), organizingClubController.list);
organizingClubRouter.get("/:id", organizingClubController.get);
organizingClubRouter.post("/", validate(organizingClubCreateSchema), organizingClubController.create);
organizingClubRouter.patch("/:id", validate(organizingClubUpdateSchema), organizingClubController.update);
organizingClubRouter.delete("/:id", organizingClubController.delete);
