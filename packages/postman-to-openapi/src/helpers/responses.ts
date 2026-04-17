import type { OpenAPIV3_1 } from '@scalar/openapi-types'

import type { HeaderList, Item, Response } from '@/types'

import { parseMediaType, readHeader } from './header-utils'
import { inferSchemaFromExample } from './schemas'
import { extractStatusCodesFromTests } from './status-codes'

/**
 * Extracts and converts Postman response objects to OpenAPI response objects.
 * Processes response status codes, descriptions, headers, and body content,
 * inferring schemas from example responses when possible.
 *
 * Media-type selection precedence for each response:
 *   1. The saved response's own `Content-Type` header.
 *   2. The request's `Accept` header (passed as `acceptMediaType`, already
 *      narrowed via `pickAcceptMediaType`).
 *   3. `application/json` fallback.
 */
export function extractResponses(
  responses: Response[],
  item?: Item,
  acceptMediaType?: string,
): OpenAPIV3_1.ResponsesObject | undefined {
  // Extract status codes from tests
  const statusCodes = item ? extractStatusCodesFromTests(item) : []

  // Create a map of status codes to descriptions from responses
  const responseMap = responses.reduce((acc, response) => {
    const statusCode = response.code?.toString() || 'default'
    const savedContentType = parseMediaType(readHeader(response.header, 'Content-Type'))
    const mediaType = savedContentType ?? acceptMediaType ?? 'application/json'
    acc[statusCode] = {
      description: response.status || 'Successful response',
      headers: extractHeaders(response.header),
      content: {
        [mediaType]: {
          schema: inferSchemaFromExample(response.body || ''),
          examples: {
            default: tryParseJson(response.body || ''),
          },
        },
      },
    }
    return acc
  }, {} as OpenAPIV3_1.ResponsesObject)

  // Add status codes from tests if not already present
  const fallbackMediaType = acceptMediaType ?? 'application/json'
  statusCodes.forEach((code) => {
    const codeStr = code.toString()
    if (!responseMap[codeStr]) {
      responseMap[codeStr] = {
        description: 'Successful response',
        content: {
          [fallbackMediaType]: {},
        },
      }
    }
  })

  if (Object.keys(responseMap).length === 0) {
    return undefined
  }

  return responseMap
}

function extractHeaders(
  headers: HeaderList | string | null | undefined,
): { [key: string]: OpenAPIV3_1.HeaderObject } | undefined {
  if (!headers || typeof headers === 'string') {
    return undefined
  }
  const openapiHeaders: { [key: string]: OpenAPIV3_1.HeaderObject } = {}
  if (Array.isArray(headers)) {
    headers.forEach((header) => {
      openapiHeaders[header.key] = {
        schema: {
          type: 'string',
          examples: [header.value],
        },
      }
    })
  }
  return openapiHeaders
}

function tryParseJson(jsonString: string): Record<string, unknown> {
  try {
    return JSON.parse(jsonString) as Record<string, unknown>
  } catch (_e) {
    return { rawContent: jsonString }
  }
}
