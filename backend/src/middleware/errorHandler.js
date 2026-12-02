/**
 * Global Express error handler
 */
const errorHandler = (err, req, res, next) => {
  console.error('Unhandled error:', err);

  const statusCode = err.statusCode || err.status || 500;
  const message    = err.message || err?.error?.description || 'Internal server error';

  const isLocalDev = process.env.NODE_ENV === 'development' && process.env.RENDER !== 'true';

  res.status(statusCode).json({
    success: false,
    message,
    ...(isLocalDev && { stack: err.stack }),
  });
};

module.exports = { errorHandler };
