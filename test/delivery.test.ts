import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createDelivery } from "../src/core/delivery.js";
import type { ConsentRecord } from "../src/core/types.js";

const record = (id: string): ConsentRecord => ({ v: 1, at: 1, choices: { analytics: true }, covered: ["analytics:Google"], id });

const reply = (status: number) => new Response(null, { status });
const queue = () => JSON.parse(localStorage.getItem("key-outbox") ?? "[]");
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("sends the record as JSON and survives a page change", async () => {
  fetchMock.mockResolvedValue(reply(204));
  await createDelivery("key", "/consents").send(record("1"));
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  expect(url).toBe("/consents");
  expect(init).toMatchObject({ method: "POST", keepalive: true, credentials: "same-origin" });
  expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  expect(JSON.parse(String(init?.body))).toEqual(record("1"));
  expect(queue()).toEqual([]);
});

test("applies the method, headers, credentials and transform of the site", async () => {
  fetchMock.mockResolvedValue(reply(200));
  const delivery = createDelivery("key", {
    url: "https://api.example.com/c",
    method: "PUT",
    headers: { "X-CSRF-Token": "t" },
    credentials: "include",
    transform: (value) => ({ consent: value.id }),
  });
  await delivery.send(record("1"));
  const init = fetchMock.mock.calls[0]?.[1];
  expect(init).toMatchObject({ method: "PUT", credentials: "include", body: '{"consent":"1"}' });
  expect(new Headers(init?.headers).get("x-csrf-token")).toBe("t");
});

test.each([
  ["the network is down", () => Promise.reject(new TypeError("offline"))],
  ["the server fails", () => Promise.resolve(reply(503))],
  ["the server is busy", () => Promise.resolve(reply(429))],
  ["the server times out", () => Promise.resolve(reply(408))],
])("keeps the record for later when %s", async (_label, answer) => {
  fetchMock.mockImplementationOnce(answer);
  await createDelivery("key", "/c").send(record("1"));
  expect(queue()).toHaveLength(1);

  fetchMock.mockResolvedValue(reply(200));
  await createDelivery("key", "/c").flush();
  expect(queue()).toEqual([]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("drops a record the server rejects for good, and tells the developer", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockResolvedValue(reply(422));
  await createDelivery("key", "/c").send(record("1"));
  expect(queue()).toEqual([]);
  expect(error).toHaveBeenCalledWith(expect.stringContaining("422"));
});

test("sends in order, and never sends a record twice when choices overlap", async () => {
  const release: Array<(value: Response) => void> = [];
  fetchMock.mockImplementation(() => new Promise((resolve) => release.push(resolve)));
  const delivery = createDelivery("key", "/c");
  const first = delivery.send(record("1"));
  const second = delivery.send(record("2"));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  release[0]?.(reply(200));
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  release[1]?.(reply(200));
  await Promise.all([first, second]);
  const ids = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).id);
  expect(ids).toEqual(["1", "2"]);
  expect(queue()).toEqual([]);
});

test("keeps at most the 20 latest records while the endpoint is unreachable", async () => {
  fetchMock.mockRejectedValue(new TypeError("offline"));
  const delivery = createDelivery("key", "/c");
  for (let index = 1; index <= 25; index += 1) await delivery.send(record(String(index)));
  expect(queue().map((item: ConsentRecord) => item.id)).toEqual(
    Array.from({ length: 20 }, (_, index) => String(index + 6)),
  );
});

test("starts again from an empty queue when the stored one is corrupted", async () => {
  fetchMock.mockResolvedValue(reply(200));
  for (const value of ["{oops", '{"not":"a list"}']) {
    localStorage.setItem("key-outbox", value);
    await createDelivery("key", "/c").flush();
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

test("without an endpoint, nothing is queued or sent", async () => {
  const delivery = createDelivery("key", undefined);
  await delivery.send(record("1"));
  await delivery.flush();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(localStorage.getItem("key-outbox")).toBeNull();
});
