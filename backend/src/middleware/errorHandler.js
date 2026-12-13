export function errorHandler(err, req, res, next) {
  console.error('[DesignRank API Error]', err);
  const message = err.message || 'Internal Server Error';
  const isNetworkFailure =
    message.includes('fetch failed') ||
    message.includes('ENOTFOUND') ||
    message.includes('ETIMEDOUT') ||
    message.includes('ECONNRESET');
  const status = err.statusCode || (isNetworkFailure ? 503 : 500);
  res.status(status).json({
    error: isNetworkFailure
      ? `Upstream Supabase network error (please check internet connectivity and retry): ${message}`
      : message,
  });
}

