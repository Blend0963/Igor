import { describe, it, expect } from "vitest";
import express from "express";
import { igorVersion } from "./igor-version.js";
import { createRouter } from "./routes.js";
import type { IChatEngine } from "../llm/interface.js";
import type { IMemoryStore } from "../memory/interface.js";

describe("igorVersion (version donnée par /api/health)", () => {
  it("IGOR_VERSION l'emporte (la version de l'image)", () => {
    expect(igorVersion({ IGOR_VERSION: "0.69.0" }, "0.38.0")).toBe("0.69.0");
    expect(igorVersion({ IGOR_VERSION: " 0.69.0-rc.1 " }, "0.38.0")).toBe("0.69.0-rc.1");
  });

  it("repli : la version du paquet (absente, vide ou mal formée)", () => {
    expect(igorVersion({}, "0.38.0")).toBe("0.38.0");
    expect(igorVersion({ IGOR_VERSION: "" }, "0.38.0")).toBe("0.38.0");
    expect(igorVersion({ IGOR_VERSION: "<script>" }, "0.38.0")).toBe("0.38.0");
    expect(igorVersion({ IGOR_VERSION: "1".repeat(41) }, "0.38.0")).toBe("0.38.0");
  });

  it("GET /api/health rend IGOR_VERSION", async () => {
    const app = express();
    app.use("/api", createRouter({} as IChatEngine, {} as IMemoryStore, "shodh", igorVersion({ IGOR_VERSION: "0.69.0" }, "0.38.0")));
    const server = app.listen(0);
    try {
      const port = (server.address() as { port: number }).port;
      const body = (await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()) as { version: string };
      expect(body.version).toBe("0.69.0");
    } finally {
      server.close();
    }
  });
});
