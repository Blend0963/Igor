import { afterEach, describe, expect, it } from "vitest";
import { getVmSshOptionsFromEnv, sshArgs } from "./vmSsh.js";

describe("la Sandbox par SSH", () => {
  const avant = { ...process.env };
  afterEach(() => {
    for (const k of ["VM_SSH_HOST", "VM_SSH_USER", "VM_SSH_KEY_PATH", "VM_SSH_KNOWN_HOSTS"]) {
      if (avant[k] === undefined) delete process.env[k];
      else process.env[k] = avant[k];
    }
  });

  it("garde les clés des hôtes dans un fichier persistant, à côté de la clé (le dossier des secrets)", () => {
    process.env.VM_SSH_HOST = "sandbox.example.invalid";
    process.env.VM_SSH_KEY_PATH = "/data/secrets/sandbox_ed25519";
    delete process.env.VM_SSH_KNOWN_HOSTS;
    const args = sshArgs(getVmSshOptionsFromEnv(), "ls");
    expect(args).toContain("UserKnownHostsFile=/data/secrets/known_hosts");
    expect(args).toContain("StrictHostKeyChecking=accept-new");
    expect(args.slice(-2)).toEqual(["sandbox@sandbox.example.invalid", "ls"]);
  });

  it("aucune adresse par défaut : sans VM_SSH_HOST, pas d'hôte", () => {
    delete process.env.VM_SSH_HOST;
    expect(getVmSshOptionsFromEnv().host).toBe("");
  });
});
