import { describe, expect, it } from "vitest";
import { TrackCore } from "../src/client.js";
import { Decimal } from "../src/decimal.js";
import { RequestError, ValidationError, isErrorOfReason } from "../src/errors.js";
import type { FetchLike } from "../src/transport.js";

const SECRET = `tc_sk_live_${"7kQ2mF4xT9bR3vN8pL5wC1yH6zJ0dG7sA4eU2iO9kM3"}`;

interface Sent {
  url: string;
  method: string;
  body: string;
}

/** A client whose every call is answered with `body`, and what it sent. */
function clientRecording(body: string, status = 200): { client: TrackCore; sent: Sent } {
  const sent: Sent = { url: "", method: "", body: "" };
  const fetchImpl: FetchLike = async (input, init) => {
    sent.url = String(input);
    sent.method = String(init?.method ?? "GET");
    sent.body = typeof init?.body === "string" ? init.body : "";
    return {
      status,
      headers: new Headers({ "Content-Type": "application/json", "X-Request-Id": "req_test" }),
      text: async () => body,
    } as unknown as Response;
  };
  const client = new TrackCore({ apiKey: SECRET, fetch: fetchImpl });
  client.setUser("user_1");
  return { client, sent };
}

const FOOD =
  '{"food_id":"tc_food_1","food_type":"custom_food","name":"Protein bar","brand":null,' +
  '"image_url":"https://cdn.example.com/bar.jpg",' +
  '"servings":[{"serving_id":"tc_srv_1_0","serving_id_version":1,"description":"1 bar","household_unit":null,' +
  '"base_quantity":1,"metric_amount":60.0,"metric_unit":"g","gram_weight_per_household_unit":null,' +
  '"is_metric_default":false,"is_synthesised":false,"nutrition":{"energy":{"value":212.50,"unit":"kcal"}}}],' +
  '"default_serving_id":"tc_srv_1_0",' +
  '"measurements":[{"label":"bar","detail":null,"kind":"portion","serving_id":"tc_srv_1_0",' +
  '"consumed_quantity_per_unit":1,"default_amount":1,"weight_g":60.0,"volume_ml":null,"is_default":true,' +
  '"nutrition":{"energy":{"value":212.50,"unit":"kcal"}}}],' +
  '"data_quality":"ok","ingredients":null,"directions":null,"recipe_servings":null,' +
  '"energy_reconciliation":null,"tolerance_version":null,' +
  '"provenance":{"source":"end_user","upstream_id":null,"upstream_version":null,"fields":{}},' +
  '"updated_at":"2026-11-23T10:00:00Z","etag":"W/\\"abc\\""}';

function clientAnswering(body: string, status = 200): { client: TrackCore; seen: () => string } {
  let url = "";
  const fetchImpl: FetchLike = async (input) => {
    url = String(input);
    return {
      status,
      headers: new Headers({ "Content-Type": "application/json", "X-Request-Id": "req_test" }),
      text: async () => body,
    } as unknown as Response;
  };
  return { client: new TrackCore({ apiKey: SECRET, fetch: fetchImpl }), seen: () => url };
}

describe("the end user's own foods: list, edit, photo", () => {
  it("listOwnFoods returns whole foods and the cursor for the next page", async () => {
    const { client, sent } = clientRecording(
      `{"external_id":"user_1","foods":[${FOOD}],"next_cursor":"bmV4dA","environment":"test"}`,
    );
    const page = await client.diary.listOwnFoods({ limit: 8, cursor: "abc", type: "custom_food" });
    expect(sent.method).toBe("GET");
    expect(sent.url).toContain("/v1/diary/foods?");
    expect(sent.url).toContain("limit=8");
    expect(sent.url).toContain("cursor=abc");
    expect(sent.url).toContain("type=custom_food");
    expect(page.next_cursor).toBe("bmV4dA");
    const food = page.foods[0]!;
    // A row needs no second read: the portion, its numbers and the unit list
    // are all here, and the digits are the server's.
    expect(food.image_url).toBe("https://cdn.example.com/bar.jpg");
    expect(food.servings[0]?.nutrition["energy"]?.value?.toString()).toBe("212.50");
    expect(food.measurements[0]?.label).toBe("bar");
    expect(food.measurements[0]?.consumed_quantity_per_unit.toString()).toBe("1");
  });

  it("listOwnFoods with no parameters asks for the first page, and the last page has a null cursor", async () => {
    const { client, sent } = clientRecording('{"external_id":"user_1","foods":[],"next_cursor":null,"environment":"test"}');
    const page = await client.diary.listOwnFoods();
    expect(sent.url.endsWith("/v1/diary/foods")).toBe(true);
    expect(page.foods).toEqual([]);
    expect(page.next_cursor).toBeNull();
  });

  it("foods.custom.update sends only the keys that were passed", async () => {
    const { client, sent } = clientRecording(FOOD);
    const food = await client.foods.custom.update("tc_food_1", { name: "Protein bar" });
    expect(sent.method).toBe("PATCH");
    expect(sent.url).toContain("/v1/foods/custom/tc_food_1");
    expect(JSON.parse(sent.body)).toEqual({ name: "Protein bar" });
    expect(food.name).toBe("Protein bar");
  });

  it("foods.custom.update sends null to remove a brand or a photo", async () => {
    const { client, sent } = clientRecording(FOOD);
    await client.foods.custom.update("tc_food_1", { brand: null, imageUrl: null });
    expect(JSON.parse(sent.body)).toEqual({ brand: null, image_url: null });
  });

  it("foods.custom.update names the serving an edited one replaces", async () => {
    const { client, sent } = clientRecording(FOOD);
    await client.foods.custom.update("tc_food_1", {
      defaultServingId: "tc_srv_1_0",
      servings: [
        { servingId: "tc_srv_1_0", description: "1 bar", baseQuantity: 1, nutrition: { energy: { value: 215, unit: "kcal" } } },
        { description: "half bar", baseQuantity: 1, nutrition: { energy: { value: 107.5, unit: "kcal" } } },
      ],
    });
    const body = JSON.parse(sent.body) as { default_serving_id: string; servings: Record<string, unknown>[] };
    expect(body.default_serving_id).toBe("tc_srv_1_0");
    expect(body.servings[0]?.["serving_id"]).toBe("tc_srv_1_0");
    // A new serving carries no id: the server names it.
    expect("serving_id" in body.servings[1]!).toBe(false);
  });

  it("foods.custom.update refuses an edit of nothing before sending it", async () => {
    const { client, sent } = clientRecording(FOOD);
    await expect(client.foods.custom.update("tc_food_1", {})).rejects.toThrow(/nothing to change/);
    await expect(client.foods.custom.update("", { name: "x" })).rejects.toThrow(/food id/);
    expect(sent.url).toBe("");
  });

  it("foods.custom.create sends the photo link", async () => {
    const { client, sent } = clientRecording(FOOD, 201);
    const food = await client.foods.custom.create({
      name: "Protein bar",
      imageUrl: "https://cdn.example.com/bar.jpg",
      servings: [{ description: "1 bar", baseQuantity: 1, nutrition: { energy: { value: 212.5, unit: "kcal" } } }],
    });
    const body = JSON.parse(sent.body) as Record<string, unknown>;
    expect(body["image_url"]).toBe("https://cdn.example.com/bar.jpg");
    expect(food.image_url).toBe("https://cdn.example.com/bar.jpg");
  });
});

const RECIPE =
  '{"food_id":"tc_food_9","food_type":"recipe","name":"Monday breakfast","brand":null,"image_url":null,' +
  '"servings":[{"serving_id":"tc_srv_9_0","serving_id_version":1,"description":"1 serving","household_unit":null,' +
  '"base_quantity":1,"metric_amount":null,"metric_unit":null,"gram_weight_per_household_unit":null,' +
  '"is_metric_default":false,"is_synthesised":true,"nutrition":{"energy":{"value":239.0,"unit":"kcal"}}}],' +
  '"default_serving_id":"tc_srv_9_0","measurements":[],' +
  '"package_quantity":null,"package_unit":null,"servings_per_container":null,' +
  '"data_quality":"ok",' +
  '"ingredients":[' +
  '{"food_id":"tc_food_1","serving_id":"tc_srv_1_0","quantity":40,"note":null,"name":"Porridge oats"},' +
  '{"food_id":"tc_food_0H0MSKADSH7000000000000000","serving_id":"fs:35718:58449","quantity":0.50,"note":"peeled","name":"Apples"},' +
  '{"food_id":"tc_food_0H0WRKJC1J6RTKE00000000000","serving_id":"fs:1:2","quantity":1,"note":null,"name":null}],' +
  '"directions":null,"recipe_servings":2,' +
  '"energy_reconciliation":null,"tolerance_version":null,' +
  '"provenance":{"source":"computed","upstream_id":null,"upstream_version":null,"fields":{}},' +
  '"updated_at":"2026-12-07T10:00:00Z","etag":"W/\\"r1\\""}';

describe("recipes: ingredients on every read, and a rename in place", () => {
  it("a recipe's ingredients come back typed, quantities as written", async () => {
    const { client } = clientRecording(RECIPE);
    const recipe = await client.foods.get("tc_food_9");
    expect(recipe.food_type).toBe("recipe");
    expect(recipe.ingredients).toHaveLength(3);
    const [oats, apples, unnamed] = recipe.ingredients ?? [];
    expect(oats?.name).toBe("Porridge oats");
    expect(oats?.food_id).toBe("tc_food_1");
    expect(oats?.serving_id).toBe("tc_srv_1_0");
    expect(oats?.quantity).toEqual(new Decimal("40"));
    expect(oats?.note).toBeNull();
    // 0.50 stays 0.50: a quantity is never a JavaScript number.
    expect(apples?.quantity.toString()).toBe("0.50");
    expect(apples?.note).toBe("peeled");
    // A name that could not be learned is null, and the line is still there.
    expect(unnamed?.name).toBeNull();
  });

  it("a food that is not a recipe has null ingredients", async () => {
    const { client } = clientRecording(FOOD);
    expect((await client.foods.get("tc_food_1")).ingredients).toBeNull();
  });

  it("foods.recipes.create returns the ingredients with the recipe", async () => {
    const { client, sent } = clientRecording(RECIPE, 201);
    const recipe = await client.foods.recipes.create({
      name: "Monday breakfast",
      recipeServings: "2",
      ingredients: [{ foodId: "tc_food_1", servingId: "tc_srv_1_0", quantity: "40" }],
    });
    expect(sent.method).toBe("POST");
    expect(recipe.ingredients?.map((line) => line.name)).toEqual(["Porridge oats", "Apples", null]);
  });

  it("foods.recipes.update renames a recipe with one PATCH and keeps its id", async () => {
    const { client, sent } = clientRecording(RECIPE);
    const recipe = await client.foods.recipes.update("tc_food_9", { name: "Monday breakfast" });
    expect(sent.method).toBe("PATCH");
    expect(sent.url).toContain("/v1/foods/custom/tc_food_9");
    expect(JSON.parse(sent.body)).toEqual({ name: "Monday breakfast" });
    expect(recipe.food_id).toBe("tc_food_9");
    expect(recipe.name).toBe("Monday breakfast");
    expect(recipe.ingredients).toHaveLength(3);
  });

  it("foods.recipes.update sends null to remove the brand, and nothing it was not given", async () => {
    const { client, sent } = clientRecording(RECIPE);
    await client.foods.recipes.update("tc_food_9", { brand: null });
    expect(JSON.parse(sent.body)).toEqual({ brand: null });
    await client.foods.recipes.update("tc_food_9", { name: "A", brand: "Home" });
    expect(JSON.parse(sent.body)).toEqual({ name: "A", brand: "Home" });
  });

  it("foods.recipes.update refuses an edit of nothing, and a missing id, before sending", async () => {
    const { client, sent } = clientRecording(RECIPE);
    await expect(client.foods.recipes.update("tc_food_9", {})).rejects.toBeInstanceOf(ValidationError);
    await expect(client.foods.recipes.update("", { name: "x" })).rejects.toBeInstanceOf(ValidationError);
    expect(sent.url).toBe("");
  });

  it("a refused field on a recipe is a RequestError that names the field", async () => {
    const refusal =
      '{"error":{"code":"invalid_request","reason":"recipe_not_editable","parameter":"servings",' +
      '"message":"A recipe\'s name and brand can be changed and nothing else: its servings are computed from its ingredients, and it carries no photo.",' +
      '"request_id":"req_test","docs_url":"https://docs.trackcore.dev/errors/invalid_request"}}';
    const { client } = clientRecording(refusal, 400);
    const failure = await client.foods.custom
      .update("tc_food_9", { name: "x", defaultServingId: "tc_srv_9_0" })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RequestError);
    expect(isErrorOfReason(failure, "recipe_not_editable")).toBe(true);
  });
});

describe("own foods and favourites are typed", () => {
  it("searchOwnFoods decodes OwnFoodSearchResults", async () => {
    const { client, seen } = clientAnswering(
      '{"external_id":"user_1","query":"lasagne","results":[{"food_id":"tc_food_1","food_type":"recipe","name":"Mum\u2019s lasagne","brand":null,"default_serving_id":"tc_srv_1","updated_at":"2026-11-14T09:30:00Z"}],"environment":"test"}',
    );
    client.setUser("user_1");
    const found = await client.diary.searchOwnFoods({ q: "lasagne" });
    expect(seen()).toContain("/v1/diary/foods/search?q=lasagne");
    expect(found.query).toBe("lasagne");
    expect(found.results[0]?.food_type).toBe("recipe");
    expect(found.results[0]?.default_serving_id).toBe("tc_srv_1");
  });

  it("addFavourite decodes the card", async () => {
    const { client } = clientAnswering(
      '{"food_id":"tc_food_1","name":"Apples","brand":null,"default_serving_id":"fs:1:1","serving_description":"medium","nutrition":{"energy":{"value":72,"unit":"kcal"}},"favourited_at":"2026-11-14T09:30:00Z","card_refreshed_at":"2026-11-14T09:30:00Z"}',
      201,
    );
    client.setUser("user_1");
    const card = await client.diary.addFavourite("tc_food_1");
    expect(card.name).toBe("Apples");
    expect(card.favourited_at).toBe("2026-11-14T09:30:00Z");
    expect(card.nutrition?.["energy"]?.value?.toString()).toBe("72");
  });
});
