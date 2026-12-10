import { describe, it, expect } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { AttachmentStore } from "./attachments.js";

const dataUrl = (s: string) => `data:application/octet-stream;base64,${Buffer.from(s).toString("base64")}`;

describe("AttachmentStore", () => {
  it("saves and reads back an attached file", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "att-"));
    const store = new AttachmentStore(dir);
    expect(await store.save("thread-abc123", "notes.txt", dataUrl("bonjour"))).toBe(true);
    expect((await store.read("thread-abc123", "notes.txt"))?.toString()).toBe("bonjour");
  });

  it("refuses ids and names that are not plain thread ids / safe names", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "att-"));
    const store = new AttachmentStore(dir);
    expect(await store.save("../escape", "x.txt", dataUrl("x"))).toBe(false);
    expect(await store.read("thread-abc", "../x.txt")).toBeUndefined();
    expect(await store.read("thread-abc", "a/b.txt")).toBeUndefined();
  });

  it("is a no-op without a directory (in-memory conversations)", async () => {
    const store = new AttachmentStore(undefined);
    expect(await store.save("thread-abc", "x.txt", dataUrl("x"))).toBe(false);
    expect(await store.read("thread-abc", "x.txt")).toBeUndefined();
  });
});
