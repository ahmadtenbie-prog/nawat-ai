import test from "node:test";
import assert from "node:assert/strict";
import {
  extractDomain,
  isValidHttpUrl,
  packReferencePayload,
  SavedReference,
  unpackReferenceRows,
} from "../src/lib/references";

test("reference URL helpers validate and extract domain", () => {
  assert.equal(isValidHttpUrl("https://www.archdaily.com/123"), true);
  assert.equal(isValidHttpUrl("javascript:alert(1)"), false);
  assert.equal(extractDomain("https://www.archdaily.com/123"), "archdaily.com");
});

test("packReferencePayload and unpackReferenceRows roundtrip", () => {
  const sample: SavedReference = {
    id: "ref-item-abc",
    title: "Architecture: Form, Space, and Order",
    url: "https://example.com/book",
    category: "books",
    language: "English",
    country: "عالمي",
    source: "example.com",
    note: "كتاب أساسي للمبتدئين",
    favorite: true,
    createdBy: "owner",
    updatedAt: 1764000000000,
  };

  const packed = packReferencePayload(sample);
  const unpacked = unpackReferenceRows([
    { ...packed, updated_at: new Date(1764000000000).toISOString() },
    { id: "task-1", title: "Regular Trello task", notes: [] },
  ]);

  assert.equal(unpacked.length, 1);
  assert.equal(unpacked[0].id, "ref-item-abc");
  assert.equal(unpacked[0].url, "https://example.com/book");
  assert.equal(unpacked[0].category, "books");
  assert.equal(unpacked[0].favorite, true);
  assert.equal(unpacked[0].language, "English");
});
