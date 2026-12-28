const express = require('express');
const router = express.Router();
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fetchUser = require('../middleware/fetchUser');
const sendMail = require('../utils/sendMail');
const otpGenerator = require("otp-generator");
const JWT_SECRET = process.env.JWT_SECRET;
const OTP_LIFETIME = 5 * 60 * 1000; // 5 mins
const MAX_OTP_ATTEMPTS = 5;

const hashPassword = async (password) => bcrypt.hash(password, await bcrypt.genSalt(10));

const issueOtp = (user) => {
  user.otp = otpGenerator.generate(6, {
    upperCaseAlphabets: false,
    specialChars: false
  });
  user.otpExpiry = Date.now() + OTP_LIFETIME;
  user.otpAttempts = 0;
};

const clearOtp = (user) => {
  user.otp = null;
  user.otpExpiry = null;
  user.otpAttempts = 0;
};

// Returns the user only if the OTP is correct, unexpired and not over the attempt limit.
// The attempt is counted in the same query, so parallel guesses can't get around the limit.
const findUserByOtp = async (email, otp) => {
  if (!email || !otp) return null;

  const user = await User.findOneAndUpdate(
    { email, otpExpiry: { $gt: new Date() }, otpAttempts: { $not: { $gte: MAX_OTP_ATTEMPTS } } },
    { $inc: { otpAttempts: 1 } }
  );

  return user && user.otp === otp ? user : null;
};

const handleMailError = (res, err) => {
  console.error("Could not send OTP email:", err.message);
  res.status(503).json({ error: "We couldn't send the email. Please try again later." });
};

// Every field these routes accept is text. Rejecting anything else stops
// MongoDB query objects such as { "$ne": null } being sent as an email.
router.use((req, res, next) => {
  if (Object.values(req.body || {}).some((value) => typeof value !== "string")) {
    return res.status(400).json({ error: "Invalid request" });
  }
  next();
});

// ✅ SIGNUP
router.post("/signup", async (req, res) => {
  const { name, email, password } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({ error: "All fields are required" });
  }

  try {
    let user = await User.findOne({ email });

    // Admins are created by seedAdmin.js without email verification, so check the role too
    if (user && (user.isVerified || user.role === "admin")) {
      return res.status(400).json({ error: "User already exists" });
    }

    if (!user) {
      user = new User({ email });
    }

    // An unverified signup can be redone, so keep the latest details
    user.name = name;
    user.password = await hashPassword(password);
    issueOtp(user);

    await user.save();

    try {
      await sendMail(user.email, user.otp, "signup");
    } catch (err) {
      return handleMailError(res, err);
    }

    res.json({ success: true, message: "OTP sent to email" });

  } catch (err) {
    console.error("Signup failed:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});
// ✅ VERIFY OTP SIGNUP
router.post("/verify-otp", async (req, res) => {
  const { email, otp } = req.body || {};

  const user = await findUserByOtp(email, otp);

  if (!user) {
    return res.status(400).json({ error: "Invalid or expired OTP" });
  }

  user.isVerified = true;
  clearOtp(user);

  await user.save();

  res.json({ success: true, message: "Email verified successfully" });
});
// ✅ FORGOT PASSWORD
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body || {};

  try {
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(400).json({ error: "User not found" });
    }

    issueOtp(user);

    await user.save();

    try {
      await sendMail(user.email, user.otp, "reset");
    } catch (err) {
      return handleMailError(res, err);
    }

    res.json({ success: true, message: "OTP sent to email" });

  } catch (err) {
    console.error("Forgot password failed:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});
// ✅ VERIFY OTP FOR PASSWORD RESET
router.post("/verify-reset-otp", async (req, res) => {
  const { email, otp } = req.body || {};

  const user = await findUserByOtp(email, otp);

  if (!user) {
    return res.status(400).json({ error: "Invalid or expired OTP" });
  }

  // /reset-password checks this OTP again, so give the user time to choose a password
  user.otpExpiry = Date.now() + OTP_LIFETIME;
  user.otpAttempts = 0;

  await user.save();

  res.json({ success: true });
});
// ✅ RESET PASSWORD
router.post("/reset-password", async (req, res) => {
  const { email, otp, newPassword } = req.body || {};

  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters" });
  }

  const user = await findUserByOtp(email, otp);

  if (!user) {
    return res.status(400).json({ error: "Invalid or expired OTP" });
  }

  user.password = await hashPassword(newPassword);
  user.isVerified = true; // the OTP proved they own this email
  clearOtp(user);

  await user.save();

  res.json({ success: true, message: "Password updated successfully" });
});

// ✅ LOGIN
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  try {
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(400).json({ error: "Invalid Credentials" });
    }

    // Accounts created before signup hashed passwords still hold plain text
    const isHashed = /^\$2[aby]\$/.test(user.password);
    const passwordCompare = isHashed
      ? await bcrypt.compare(password, user.password)
      : password === user.password;

    if (!passwordCompare) {
      return res.status(400).json({ error: "Invalid Credentials" });
    }

    if (!user.isVerified && user.role !== "admin") {
      return res.status(403).json({ error: "Please verify your email first. Sign up again to get a new code." });
    }

    if (!isHashed) {
      user.password = await hashPassword(password);
      await user.save();
    }

    const data = {
      user: { id: user.id,role: user.role }
    };

    const token = jwt.sign(data, JWT_SECRET, { expiresIn: "7d" });

    res.json({ token ,user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role // React needs this!
      }});

  } catch (err) {
    console.error("Login failed:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

// ✅ GET USER
router.post('/getuser', fetchUser, async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId).select("-password -otp -otpExpiry -otpAttempts");
    res.send(user);
  } catch {
    res.status(500).send("Server Error");
  }
});

module.exports = router;