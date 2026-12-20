import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.middleware.js";
import { requireAdmin } from "../../middlewares/authorizeAdmin.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { organizingCommitteeController } from "../../container/dependencies.js";
import { organizingCommitteeCreateSchema, organizingCommitteeQuerySchema, organizingCommitteeUpdateSchema } from "./organizingCommittee.schema.js";

export const organizingCommitteeRouter = Router();

organizingCommitteeRouter.use(authenticate, requireAdmin);
organizingCommitteeRouter.get("/", validate(organizingCommitteeQuerySchema, "query"), organizingCommitteeController.list);
organizingCommitteeRouter.get("/:id", organizingCommitteeController.get);
organizingCommitteeRouter.post("/", validate(organizingCommitteeCreateSchema), organizingCommitteeController.create);
organizingCommitteeRouter.patch("/:id", validate(organizingCommitteeUpdateSchema), organizingCommitteeController.update);
organizingCommitteeRouter.delete("/:id", organizingCommitteeController.delete);
