import { Router, type IRouter } from "express";
import healthRouter from "./health";
import articlesRouter from "./articles";
import meRouter from "./me";
import adminRouter from "./admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/articles", articlesRouter);
router.use("/me", meRouter);
router.use("/admin", adminRouter);

export default router;
