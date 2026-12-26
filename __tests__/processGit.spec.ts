/** @jest-environment node */
import fs from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { request } from "isomorphic-git/http/node";
import processGit from "components/apps/Terminal/processGit";

jest.mock("components/apps/Terminal/functions", () => ({ help: jest.fn() }));
jest.mock("isomorphic-git/http/node", () => ({ request: jest.fn() }));

const url = "https://example.org/repo.git";
const refs = "/info/refs?service=git-upload-pack";
const print = jest.fn();
let dir: string;

const run = (...args: string[]): Promise<void> =>
  processGit(
    args,
    dir,
    print,
    fs as unknown as Parameters<typeof processGit>[3],
    jest.fn()
  );

beforeEach(() => {
  dir = fs.mkdtempSync(join(tmpdir(), "lif-os-git-"));
  jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("proxy offline"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test("clone uses the CORS proxy by default", async () => {
  await run("clone", url);
  expect(fetch).toHaveBeenCalledWith(
    "https://cors.isomorphic-git.org/example.org/repo.git" + refs,
    expect.anything()
  );
  expect(request).not.toHaveBeenCalled();
});

test("clone --lifnet uses the Node client without a proxy", async () => {
  jest.mocked(request).mockRejectedValueOnce(new Error("lifnet offline"));
  await run("clone", "--lifnet", url);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({ method: "GET", url: url + refs })
  );
  expect(print).toHaveBeenCalledWith("lifnet offline");
  expect(fetch).not.toHaveBeenCalled();
});

test("lifnet rejects login options before sending a request", async () => {
  await run(
    "clone",
    url,
    "--lifnet",
    "--username",
    "user",
    "--password",
    "test"
  );
  expect(print).toHaveBeenCalledWith(
    "Git over lifnet does not support credentials"
  );
  expect(request).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("fetch --lifnet overrides a saved proxy for this command only", async () => {
  const config = join(dir, ".git", "config");
  await run("init");
  const saved = `[remote "origin"]
url = ${url}
[http]
corsProxy = https://proxy.example.org
`;
  fs.writeFileSync(config, saved);
  jest.mocked(request).mockRejectedValueOnce(new Error("lifnet offline"));
  await run("fetch", "--lifnet");
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({ url: url + refs })
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(fs.readFileSync(config, "utf8")).toBe(saved);
});
