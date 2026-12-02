jest.mock("../../infra/redis", () => ({ redis: null }));
jest.mock("../../infra/logger", () => ({ logger: { warn: jest.fn(), error: jest.fn() } }));

import { docIdForLimit } from "./rateLimit";

describe("docIdForLimit", () => {
  it("counts a report against its document, dDrive files (assetId) included", () => {
    expect(docIdForLimit({ ddocId: "doc1" })).toBe("doc1");
    expect(docIdForLimit({ dsheetId: "sheet1" })).toBe("sheet1");
    expect(docIdForLimit({ assetId: "a5set" })).toBe("a5set");
    expect(docIdForLimit({ assetId: "has space" })).toBeUndefined();
    expect(docIdForLimit({})).toBeUndefined();
  });
});
