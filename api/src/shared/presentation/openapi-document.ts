import { OpenAPIObject } from '@nestjs/swagger';

/**
 * AI-3: the OpenAPI document built at startup (see swagger.ts), kept so the
 * admin assistant can offer every admin endpoint as an action without a copy
 * of the spec drifting out of date.
 */
let current: OpenAPIObject | null = null;

export function setOpenApiDocument(doc: OpenAPIObject): void {
  current = doc;
}

export function getOpenApiDocument(): OpenAPIObject | null {
  return current;
}
