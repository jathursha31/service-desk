import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let error = err;

  if (err.type === 'entity.parse.failed') {
    error = new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  } else if (err.type === 'entity.too.large') {
    error = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  } else if (err.code === 'ERR_SQLITE_ERROR' && /UNIQUE constraint failed/.test(err.message)) {
    // Safety net for races; services check uniqueness first and give a friendlier message.
    error = new AppError(409, 'DUPLICATE', 'A record with the same unique value already exists');
  } else if (err.code === 'ERR_SQLITE_ERROR' && /FOREIGN KEY constraint failed/.test(err.message)) {
    error = new AppError(409, 'IN_USE', 'This record is referenced by other records');
  }

  if (!(error instanceof AppError)) {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
    error = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on the server');
  }

  const body = { error: { code: error.code, message: error.message } };
  if (error.details) body.error.details = error.details;
  res.status(error.status).json(body);
}
