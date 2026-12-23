import { ApiResponseOptions } from '@nestjs/swagger';

export function apiErrorExample(
  statusCode: number,
  error: string,
  message: string | string[],
  description: string,
): ApiResponseOptions {
  return {
    status: statusCode,
    description,
    schema: {
      example: {
        statusCode,
        message,
        error,
      },
    },
  };
}
