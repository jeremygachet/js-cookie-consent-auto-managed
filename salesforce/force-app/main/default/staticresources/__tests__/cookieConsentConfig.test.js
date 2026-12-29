const PATH = "../cookieConsentConfig.js";

describe("cookieConsentConfig", () => {
  let start;
  let createCookieConsent;
  const load = () =>
    jest.isolateModules(() => {
      require(PATH);
    });
  const library = () => {
    window.CookieConsent = { createCookieConsent };
  };

  beforeEach(() => {
    jest.useFakeTimers();
    start = jest.fn();
    createCookieConsent = jest.fn(() => ({ start }));
  });
  afterEach(() => {
    jest.useRealTimers();
    delete window.CookieConsent;
  });

  it("starts at once when the library is there, without deleting anything", () => {
    library();
    load();
    expect(createCookieConsent).toHaveBeenCalledWith(expect.objectContaining({ mode: "observe" }));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("waits for a library loaded after it", () => {
    load();
    jest.advanceTimersByTime(100);
    expect(start).not.toHaveBeenCalled();
    library();
    jest.advanceTimersByTime(25);
    expect(start).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("gives up with an error when the library never comes", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    load();
    jest.advanceTimersByTime(20000);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("cookieConsent"));
    expect(jest.getTimerCount()).toBe(0);
    error.mockRestore();
  });
});
