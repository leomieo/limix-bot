const origin = process.env.OMB_TEST_TELEGRAM_API;
if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin ?? "")) throw Error("Expected a loopback Telegram fixture");

const fetchApi = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (typeof input !== "string" || !input.startsWith("https://api.telegram.org/")) return fetchApi(input, init);
  return fetchApi(origin + new URL(input).pathname, init);
};
