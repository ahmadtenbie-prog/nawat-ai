import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSupabaseUrl } from "../src/lib/supabase";

const good = "https://sjejfnuzdimnxwcznsau.supabase.co";
test("normalizeSupabaseUrl cleans messy values", () => {
  assert.equal(normalizeSupabaseUrl(good), good);
  assert.equal(normalizeSupabaseUrl(good + "/"), good);
  assert.equal(normalizeSupabaseUrl(good + "/rest/v1/"), good);
  assert.equal(normalizeSupabaseUrl("https://supabase.com/dashboard/project/sjejfnuzdimnxwcznsau"), good);
  assert.equal(normalizeSupabaseUrl("sjejfnuzdimnxwcznsau"), good);
  assert.equal(normalizeSupabaseUrl("sjejfnuzdimnxwcznsau.supabase.co"), good);
});
