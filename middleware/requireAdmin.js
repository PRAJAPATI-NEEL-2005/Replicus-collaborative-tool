const User = require('../models/User');

// Use after fetchUser. Checks the role in the database, not the one in the token,
// so removing someone's admin role takes effect immediately.
module.exports = async function (req, res, next) {
  try {
    const user = await User.findById(req.user.id).select('role');

    if (user?.role !== 'admin') {
      return res.status(403).json({ error: "Admin access required" });
    }

    next();
  } catch {
    res.status(500).json({ error: "Server error" });
  }
};
