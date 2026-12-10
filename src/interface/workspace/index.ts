import express from "express";
import fileUpload from "express-fileupload";
import { asyncHandler, asyncHandlerArray } from "../../infra/asyncHandler";
import { canCheckLimitUse, canPrivateUpload, canUpload } from "../middleware";
import upload from "../upload/upload";
import batchUpload from "../upload/batchUpload";
import privateUpload from "../privateRoute/privateUpload";
import privateBatchUpload from "../privateRoute/privateBatchUpload";
import use from "../limit/use";
import useV2 from "../v2/limit/use";

// Contract-mode Portals: same handlers as the old routes behind verifyWorkspace.
const router = express.Router();

router.post("/upload", asyncHandler(canUpload), fileUpload(), asyncHandlerArray(upload));
router.post("/upload/batch", asyncHandler(canUpload), fileUpload(), asyncHandlerArray(batchUpload));
router.post("/private/upload", asyncHandler(canPrivateUpload), fileUpload(), asyncHandlerArray(privateUpload));
router.post("/private/batch", asyncHandler(canPrivateUpload), fileUpload(), asyncHandlerArray(privateBatchUpload));
router.get("/limit/use", asyncHandler(canCheckLimitUse), asyncHandlerArray(use));
router.get("/api/v2/limit/use", asyncHandler(canCheckLimitUse), asyncHandlerArray(useV2));

export default router;
