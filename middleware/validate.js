const { HttpError } = require("../services/errors");

// Checks the request body against a zod schema and keeps only the fields it names
module.exports = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message);
  }
  req.body = result.data;
  next();
};
