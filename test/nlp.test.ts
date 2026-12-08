/**
 * `POST /v1/nlp`: a transcript searches ten foods, and a recording is the
 * multipart field whisper.cpp transcribes.
 */

import { describe, expect, it } from "vitest";

import { TrackCore } from "../src/client.js";
import { Decimal } from "../src/decimal.js";
import type { FetchLike } from "../src/transport.js";

const SECRET = `tc_sk_live_${"7kQ2mF4xT9bR3vN8pL5wC1yH6zJ0dG7sA4eU2iO9kM3"}`;

const RESULT =
  '{"text":"chicken salad","items":[{"phrase":"chicken salad","quantity":1.5,"unit":"cup","status":"matched","food":{"food_id":"tc_food_1","servings":[{"serving_id":"fs:1:1","nutrition":{"energy":{"value":138.000}}}]},"serving_id":"fs:1:1","consumed_quantity":1.5,"consumed_nutrition":{"energy":{"value":207.000,"unit":"kcal"},"vitamin_d":null}},{"phrase":"zorblax","quantity":null,"unit":null,"status":"no_match","food":null,"serving_id":null,"consumed_quantity":null,"consumed_nutrition":null}],"query":"chicken salad","search_type":"keyword","page":0,"page_size":10,"page_size_clamped":false,"total_results":1,"has_more":false,"results":[{"servings":[{"nutrition":{"energy":{"value":138.000}}}]}]}';

const OLD_RESULT =
  '{"text":"chicken salad","query":"chicken salad","search_type":"keyword","page":0,"page_size":10,"page_size_clamped":false,"total_results":1,"has_more":false,"results":[]}';

describe("nlp", () => {
  it("posts the transcript and keeps 138.000", async () => {
    let url = "";
    let sent = "";
    const fetchImpl: FetchLike = async (input, init) => {
      url = String(input);
      sent = String(init.body);
      return {
        status: 200,
        headers: new Headers({ "Content-Type": "application/json", "X-Request-Id": "req_test" }),
        text: async () => RESULT,
      } as unknown as Response;
    };
    const client = new TrackCore({ apiKey: SECRET, fetch: fetchImpl });
    const result = await client.nlp.search("chicken salad");
    expect(url).toContain("/v1/nlp");
    expect(sent).toBe('{"text":"chicken salad"}');
    // Counters are numbers, nutrients and quantities are Decimal with their scale.
    expect(result.page_size).toBe(10);
    expect(result.results[0]?.servings[0]?.nutrition["energy"]?.value).toEqual(new Decimal("138.000"));

    expect(result.items).toHaveLength(2);
    const matched = result.items[0]!;
    expect(matched.status).toBe("matched");
    expect(matched.quantity).toEqual(new Decimal("1.5"));
    expect(matched.unit).toBe("cup");
    expect(matched.serving_id).toBe("fs:1:1");
    expect(matched.consumed_quantity).toEqual(new Decimal("1.5"));
    expect(matched.consumed_nutrition?.["energy"]?.value).toEqual(new Decimal("207.000"));
    // null is kept apart from absent and from zero, in the scaled document too.
    expect(matched.consumed_nutrition?.["vitamin_d"]).toBeNull();

    const miss = result.items[1]!;
    expect(miss.status).toBe("no_match");
    expect(miss.phrase).toBe("zorblax");
    expect(miss.food).toBeNull();
    expect(miss.quantity).toBeNull();
    expect(miss.consumed_nutrition).toBeNull();
  });

  it("sends the locale as a query parameter, for text and for a recording", async () => {
    const urls: string[] = [];
    const fetchImpl: FetchLike = async (input) => {
      urls.push(String(input));
      return {
        status: 200,
        headers: new Headers({ "Content-Type": "application/json", "X-Request-Id": "req_test" }),
        text: async () => RESULT,
      } as unknown as Response;
    };
    const client = new TrackCore({ apiKey: SECRET, fetch: fetchImpl });
    await client.nlp.search("a pint of milk", { locale: "en-GB" });
    await client.nlp.search("a pint of milk", { locale: "en-GB", cookingMethod: "grilled" });
    await client.nlp.fromSpeech({ bytes: new Uint8Array([1, 2, 3]) }, { locale: " en-GB " });
    await client.nlp.search("a pint of milk", { locale: "  " });
    await client.nlp.search("a pint of milk");

    expect(new URL(urls[0]!).searchParams.get("locale")).toBe("en-GB");
    expect(new URL(urls[1]!).searchParams.get("locale")).toBe("en-GB");
    expect(new URL(urls[1]!).searchParams.get("cooking_method")).toBe("grilled");
    expect(new URL(urls[2]!).searchParams.get("locale")).toBe("en-GB");
    // A blank locale is no locale, and no locale sends no parameter at all.
    expect(new URL(urls[3]!).search).toBe("");
    expect(new URL(urls[4]!).search).toBe("");
  });

  it("reads a response from before itemisation as empty items", async () => {
    const fetchImpl: FetchLike = async () =>
      ({
        status: 200,
        headers: new Headers({ "Content-Type": "application/json" }),
        text: async () => OLD_RESULT,
      }) as unknown as Response;
    const client = new TrackCore({ apiKey: SECRET, fetch: fetchImpl });
    const result = await client.nlp.search("chicken salad");
    expect(result.items).toEqual([]);
    expect(result.text).toBe("chicken salad");
  });

  it("posts a recording as audio", async () => {
    let saw = false;
    const fetchImpl: FetchLike = async (_input, init) => {
      const form = init.body;
      if (!(form instanceof FormData)) throw new Error("expected FormData");
      const audio = form.get("audio");
      if (!(audio instanceof Blob)) throw new Error("expected a file");
      const bytes = new Uint8Array(await audio.arrayBuffer());
      saw = bytes.length === 4 && bytes[0] === 0x52;
      return {
        status: 200,
        headers: new Headers({ "Content-Type": "application/json" }),
        text: async () => RESULT,
      } as unknown as Response;
    };
    const client = new TrackCore({ apiKey: SECRET, fetch: fetchImpl });
    await client.nlp.fromSpeech({ bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46]), filename: "speech.wav" });
    expect(saw).toBe(true);
  });
});

describe("nlp cooking method", () => {
  it("sends cookingMethod as the cooking_method query parameter and reads it back", async () => {
    let url = "";
    let sent = "";
    const fetchImpl: FetchLike = async (input, init) => {
      url = String(input);
      sent = String(init.body);
      return {
        status: 200,
        headers: new Headers({ "Content-Type": "application/json", "X-Request-Id": "req_test" }),
        text: async () =>
          '{"text":"chicken breast","cooking_method":"grilled","items":[],"query":"chicken breast","search_type":"keyword","page":0,"page_size":10,"page_size_clamped":false,"total_results":0,"has_more":false,"results":[]}',
      } as unknown as Response;
    };
    const client = new TrackCore({ apiKey: SECRET, fetch: fetchImpl });
    const result = await client.nlp.search("chicken breast", { cookingMethod: "grilled" });
    expect(url).toContain("/v1/nlp?cooking_method=grilled");
    expect(sent).toBe('{"text":"chicken breast"}');
    expect(result.cooking_method).toBe("grilled");
  });
});

describe("nlp follow-ups", () => {
  const MEAL =
    '{"text":"2 eggs. add 1 chicken breast","transcript":"add 1 chicken breast","cooking_method":null,"items":[{"phrase":"eggs","quantity":2,"unit":null,"status":"matched","food":null,"serving_id":null,"consumed_quantity":2,"consumed_nutrition":null},{"phrase":"chicken breast","quantity":1,"unit":null,"status":"matched","food":null,"serving_id":null,"consumed_quantity":1,"consumed_nutrition":null}],"query":"2 eggs. add 1 chicken breast","search_type":"keyword","page":0,"page_size":10,"page_size_clamped":false,"total_results":null,"has_more":false,"results":[]}';

  function answering(body: string, seen: { sent?: unknown }): FetchLike {
    return async (_input, init) => {
      seen.sent = init.body;
      return {
        status: 200,
        headers: new Headers({ "Content-Type": "application/json", "X-Request-Id": "req_test" }),
        text: async () => body,
      } as unknown as Response;
    };
  }

  it("sends the meal so far beside the text and reads both transcripts back", async () => {
    const seen: { sent?: unknown } = {};
    const client = new TrackCore({ apiKey: SECRET, fetch: answering(MEAL, seen) });
    const result = await client.nlp.search("add 1 chicken breast", { context: "2 eggs" });
    expect(String(seen.sent)).toBe('{"text":"add 1 chicken breast","context":"2 eggs"}');
    expect(result.transcript).toBe("add 1 chicken breast");
    expect(result.text).toBe("2 eggs. add 1 chicken breast");
    // The whole meal, not only what was added.
    expect(result.items.map((item) => item.phrase)).toEqual(["eggs", "chicken breast"]);
  });

  it("sends the meal so far as a form field beside a recording", async () => {
    const seen: { sent?: unknown } = {};
    const client = new TrackCore({ apiKey: SECRET, fetch: answering(MEAL, seen) });
    const result = await client.nlp.fromSpeech(
      { bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46]), filename: "speech.wav" },
      { context: "2 eggs", cookingMethod: "boiled" },
    );
    const form = seen.sent;
    if (!(form instanceof FormData)) throw new Error("expected FormData");
    expect(form.get("context")).toBe("2 eggs");
    expect(form.get("audio")).toBeInstanceOf(Blob);
    expect(result.transcript).toBe("add 1 chicken breast");
  });

  it("sends no context for a first sentence, or for a blank one", async () => {
    for (const options of [undefined, {}, { context: undefined }, { context: "" }, { context: "  \n" }]) {
      const seen: { sent?: unknown } = {};
      const client = new TrackCore({ apiKey: SECRET, fetch: answering(RESULT, seen) });
      await client.nlp.search("chicken salad", options);
      expect(String(seen.sent)).toBe('{"text":"chicken salad"}');

      await client.nlp.fromSpeech({ bytes: new Uint8Array([0x52]), filename: "speech.wav" }, options);
      const form = seen.sent;
      if (!(form instanceof FormData)) throw new Error("expected FormData");
      expect(form.has("context")).toBe(false);
    }
  });

  it("reads a response from before follow-ups as transcript equal to text", async () => {
    const seen: { sent?: unknown } = {};
    const client = new TrackCore({ apiKey: SECRET, fetch: answering(RESULT, seen) });
    const result = await client.nlp.search("chicken salad");
    expect(result.transcript).toBe("chicken salad");
    const old = new TrackCore({ apiKey: SECRET, fetch: answering(OLD_RESULT, seen) });
    expect((await old.nlp.search("chicken salad")).transcript).toBe("chicken salad");
  });

  it("keeps an empty transcript when the follow-up recording was silent", async () => {
    const silent = MEAL.replace('"transcript":"add 1 chicken breast"', '"transcript":""');
    const seen: { sent?: unknown } = {};
    const client = new TrackCore({ apiKey: SECRET, fetch: answering(silent, seen) });
    const result = await client.nlp.search("", { context: "2 eggs. add 1 chicken breast" });
    expect(result.transcript).toBe("");
    expect(result.text).toBe("2 eggs. add 1 chicken breast");
  });
});
