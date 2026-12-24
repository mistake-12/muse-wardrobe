export class AppError extends Error {
  constructor(status, code, message, details, retryable = false) {
    super(message);
    Object.assign(this, { status, code, details, retryable });
  }
}
export const fail = (status, code, message, details) => {
  throw new AppError(status, code, message, details);
};
export const uuid = (value) =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
export const requireUUID = (value) => {
  if (!uuid(value)) fail(400, 'invalid_id', '记录标识无效');
  return value;
};
export const iso = (value) =>
  value instanceof Date ? value.toISOString() : value;
