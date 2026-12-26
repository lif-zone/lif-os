/** @jest-environment node */
import fs from "fs";
import { tmpdir } from "os";
import { join } from "path";
import processGit from "components/apps/Terminal/processGit";

jest.mock("components/apps/Terminal/functions", () => ({ help: jest.fn() }));

const request = jest.fn();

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
  jest.resetModules();
  jest.doMock("isomorphic-git/http/node", () => ({ request }));
  dir = fs.mkdtempSync(join(tmpdir(), "lif-os-git-"));
  jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("proxy offline"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  Reflect.deleteProperty(globalThis, "$lif");
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test.each([false, true])("proxy outside LIF or forced (%s)", async (force) => {
  if (force) Reflect.set(globalThis, "$lif", { boot: {} });
  await run("clone", url, ...(force ? ["--no-lifnet"] : []));
  expect(fetch).toHaveBeenCalledWith(
    "https://cors.isomorphic-git.org/example.org/repo.git" + refs,
    expect.anything()
  );
  expect(request).not.toHaveBeenCalled();
});

test.each([false, true])(
  "lifnet without proxy retry (forced: %s)",
  async (force) => {
    Reflect.set(globalThis, "$lif", { boot: {} });
    request.mockRejectedValueOnce(new Error("lifnet offline"));
    await run("clone", ...(force ? ["--lifnet"] : []), url);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ method: "GET", url: url + refs })
    );
    expect(print).toHaveBeenCalledWith("lifnet offline");
    expect(fetch).not.toHaveBeenCalled();
  }
);

test("automatic mode uses the proxy if the Node client cannot load", async () => {
  Reflect.set(globalThis, "$lif", { boot: {} });
  jest.doMock("isomorphic-git/http/node", () => {
    throw new Error("missing http");
  });
  await run("clone", url);
  expect(fetch).toHaveBeenCalledWith(
    "https://cors.isomorphic-git.org/example.org/repo.git" + refs,
    expect.anything()
  );
});

test("explicit --lifnet reports import failures without using the proxy", async () => {
  Reflect.set(globalThis, "$lif", { boot: {} });
  jest.doMock("isomorphic-git/http/node", () => {
    throw new Error("missing http");
  });
  await run("clone", "--lifnet", url);
  expect(print).toHaveBeenCalledWith("missing http");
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
  request.mockRejectedValueOnce(new Error("lifnet offline"));
  await run("fetch", "--lifnet");
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({ url: url + refs })
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(fs.readFileSync(config, "utf8")).toBe(saved);
});
