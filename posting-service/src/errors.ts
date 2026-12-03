export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export interface ErrorBody {
  error: {
    code: string;
    message: string;
    requestId?: string;
  };
}

export function errorBody(
  code: string,
  message: string,
  requestId?: string,
): ErrorBody {
  return { error: { code, message, requestId } };
}
