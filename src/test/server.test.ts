import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { consumeLastCapturedError, describeError } from "@/lib/error-capture";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import server from "@/server";

const handler = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tanstack/react-start/server-entry", () => ({ default: handler }));

const request = new Request("http://localhost/");

beforeEach(() => {
  consumeLastCapturedError();
});

afterEach(() => {
  vi.restoreAllMocks();
  delete window.__lovableEvents;
  delete window.__lovableReportRuntimeError;
});

describe("the server", () => {
  it("passes a normal response through, and an API's own error", async () => {
    for (const response of [
      new Response("fine"),
      Response.json({ message: "no" }, { status: 503 }),
      new Response("plain", { status: 500 }),
    ]) {
      handler.fetch.mockResolvedValueOnce(response);

      expect(await server.fetch(request, {}, {})).toBe(response);
    }
  });

  it("shows the error page, without the details, when a page throws", async () => {
    handler.fetch.mockRejectedValueOnce(new Error("secret detail"));

    const response = await server.fetch(request, {}, {});
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(body).toContain("This page didn't load");
    expect(body).not.toContain("secret detail");
  });

  it("shows the error page when the framework has swallowed the error", async () => {
    handler.fetch.mockResolvedValueOnce(
      Response.json({ unhandled: true, message: "HTTPError" }, { status: 500 }),
    );

    const response = await server.fetch(request, {}, {});

    expect(await response.text()).toContain("This page didn't load");
  });

  it("leaves a 500 JSON body alone when it is not the swallowed framework error", async () => {
    const broken = new Response("{", {
      status: 500,
      headers: { "content-type": "application/json" },
    });
    handler.fetch.mockResolvedValueOnce(broken);

    expect(await server.fetch(request, {}, {})).toBe(broken);
  });
});

describe("error capture", () => {
  it("describes an error with its status and its causes", () => {
    const cause = Object.assign(new Error("inner"), { status: 502 });

    const text = describeError(new Error("outer", { cause }));

    expect(text).toContain("outer");
    expect(text).toMatch(/caused by: .*inner/);
    expect(text).toContain("(status 502)");
    expect(describeError("text")).toBe("text");
    expect(describeError({ code: 7 })).toBe('{"code":7}');
  });

  it("hands over the last logged error once, and only while it is fresh", () => {
    const error = new Error("logged");
    console.error(error);
    expect(consumeLastCapturedError()).toBe(error);
    expect(consumeLastCapturedError()).toBeUndefined();

    console.error(error);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 5_001);
    expect(consumeLastCapturedError()).toBeUndefined();
  });

  it("records an unhandled rejection", () => {
    const reason = new Error("rejected");
    window.dispatchEvent(
      new PromiseRejectionEvent("unhandledrejection", { promise: Promise.resolve(), reason }),
    );

    expect(consumeLastCapturedError()).toBe(reason);
  });
});

describe("error reporting to Lovable", () => {
  it("does nothing outside the Lovable editor", () => {
    expect(() => reportLovableError(new Error("x"))).not.toThrow();
  });

  it.each([
    [new Error("broken"), "broken"],
    ["text", "text"],
    [{ message: "from a service" }, "from a service"],
    [{ code: 1 }, '{"code":1}'],
    [new Response(null, { status: 404 }), "Response 404"],
  ])("reports %s as %s", (error, message) => {
    const captureException = vi.fn();
    const report = vi.fn();
    window.__lovableEvents = { captureException };
    window.__lovableReportRuntimeError = report;

    reportLovableError(error, { boundary: "test" });

    expect(captureException.mock.calls[0]?.[0]).toBe(error);
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({ boundary: "test", route: "/" });
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message }));
  });
});
