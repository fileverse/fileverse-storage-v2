jest.mock("../../config", () => ({ config: { SLACK_FEEDBACK_WEBHOOK: "" } }));
jest.mock("../../infra/logger", () => ({ logger: { warn: jest.fn(), error: jest.fn() } }));
jest.mock("../../infra/database/models", () => ({ Feedback: { create: jest.fn() } }));

import { Feedback } from "../../infra/database/models";
import { reportFeedback } from "./report";

const create = Feedback.create as unknown as jest.Mock;

const body = {
  topic: "Bug",
  feedback: " it broke ",
  contactPreference: "",
  wantContact: false,
  isLLMRequest: false,
  source: "owner-help-menu" as const,
  app: "ddocs" as const,
};

describe("reportFeedback", () => {
  beforeEach(() => {
    create.mockReset();
    create.mockImplementation(async (row: Record<string, unknown>) => ({ ...row, _id: "id1", toObject: () => row, save: jest.fn() }));
  });

  it("stores the platform of an app report and a dDrive file's assetId", async () => {
    await reportFeedback({ ...body, platform: "ios", assetId: "a5set", portalAddress: "0xAbC0000000000000000000000000000000000001" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ platform: "ios", assetId: "a5set", portalAddress: "0xabc0000000000000000000000000000000000001", feedback: "it broke" }),
    );
  });

  it("stores a report without a platform as a web report", async () => {
    await reportFeedback(body);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ platform: "web" }));
  });
});
