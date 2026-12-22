/**
 * Response schema untuk structured output Gemini.
 *
 * Sengaja TANPA enum di schema: validasi enum dilakukan lokal di
 * gemini-response-validator.ts (TDD §6.7 langkah 5). Schema yang hanya
 * string/number lebih aman diterima API dan tidak memaksa model membuat
 * kategori baru.
 */

import { Type, type Schema } from "@google/genai";
import {
  GEMINI_FIELD_KEYS,
  GEMINI_NUMBER_FIELDS,
  GEMINI_SCHEMA_VERSION,
} from "./gemini-types.ts";

function fieldObjectSchema(valueType: Type): Schema {
  return {
    type: Type.OBJECT,
    properties: {
      value:     { type: valueType, nullable: true },
      evidence:  { type: Type.STRING, nullable: true },
      source:    { type: Type.STRING, nullable: true },
      confidence:{ type: Type.STRING, nullable: true },
    },
    required: ["value", "evidence", "source", "confidence"],
    propertyOrdering: ["value", "evidence", "source", "confidence"],
  };
}

export function buildResponseSchema(): Schema {
  const fieldProperties: Record<string, Schema> = {};

  for (const key of GEMINI_FIELD_KEYS) {
    const valueType = GEMINI_NUMBER_FIELDS.includes(key) ? Type.NUMBER : Type.STRING;
    fieldProperties[key] = fieldObjectSchema(valueType);
  }

  return {
    type: Type.OBJECT,
    properties: {
      schema_version:   { type: Type.STRING },
      extraction_status:{ type: Type.STRING },
      fields: {
        type: Type.OBJECT,
        properties: fieldProperties,
        required: [...GEMINI_FIELD_KEYS],
        propertyOrdering: [...GEMINI_FIELD_KEYS],
      },
      conflicts: { type: Type.ARRAY, items: { type: Type.STRING } },
      warnings:  { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ["schema_version", "extraction_status", "fields", "conflicts", "warnings"],
    propertyOrdering: ["schema_version", "extraction_status", "fields", "conflicts", "warnings"],
  };
}

/** Schema yang dikirim ke model — konstan, dibangun sekali. */
export const GEMINI_RESPONSE_SCHEMA = buildResponseSchema();

export { GEMINI_SCHEMA_VERSION };
