/**
 * Standardized API response envelope
 */
function success(res, data = null, statusCode = 200) {
  const response = { success: true };
  if (data !== null) {
    response.data = data;
  }
  return res.status(statusCode).json(response);
}

function created(res, data = null) {
  return success(res, data, 201);
}

function paginated(res, data, total, page, perPage) {
  return res.status(200).json({
    success: true,
    data,
    meta: {
      total,
      page,
      per_page: perPage,
      total_pages: Math.ceil(total / perPage),
    },
  });
}

function error(res, message, statusCode = 400) {
  return res.status(statusCode).json({
    success: false,
    error: message,
  });
}

module.exports = { success, created, paginated, error };
